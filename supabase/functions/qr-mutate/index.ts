/**
 * qr-mutate — rate-limited gateway for QR customer mutations.
 *
 * POST { action: 'order' | 'service' | 'bill', qr_token, ... }
 *
 * All business rules stay in the existing SECURITY DEFINER RPCs
 * (place_qr_order, create_qr_service_request, request_qr_bill) — this
 * function adds ONLY transport-level rate limiting and request validation.
 * Redis unavailable => fail-open (RPCs still enforce their own rules, e.g.
 * the 60s service-request window inside create_qr_service_request).
 */
import { createClient } from "npm:@supabase/supabase-js@^2.45.0";
import { checkRateLimit } from "../_shared/upstash.ts";
import { clientIp, json, log, options, requestId } from "../_shared/http.ts";
import { isValidUuid } from "../_shared/keys.ts";


// Per-action limits: anonymous QR clients, keyed by IP + token prefix.
const LIMITS: Record<string, { requests: number; window: `${number} ${"m"}` }> = {
  order: { requests: 12, window: "1 m" },     // ~1 order / 5s sustained
  service: { requests: 12, window: "1 m" },   // DB also enforces 60s/table
  bill: { requests: 12, window: "1 m" },
};

Deno.serve(async (req) => {
  const rid = requestId(req);
  const t0 = Date.now();
  if (req.method === "OPTIONS") return options();
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const action = body?.action as string | undefined;
  const qrToken = body?.qr_token as string | undefined;
  if (!action || !LIMITS[action]) return json({ error: "Unknown action" }, 400);
  if (!isValidUuid(qrToken)) return json({ error: "Valid qr_token UUID is required" }, 400);

  const ip = clientIp(req);
  // Two limiters: per IP+token AND per IP alone — otherwise rotating fake
  // qr_tokens would give each attempt a fresh bucket (rate-limit bypass).
  const ipRl = await checkRateLimit(`qr-mutate-ip:${action}`, `ip:${ip}`, LIMITS[action].requests * 3, LIMITS[action].window);
  if (!ipRl.allowed) {
    log("warn", "ratelimit.blocked", { rid, fn: "qr-mutate", action, ip, scope: "ip" });
    return json({ error: "Too many requests", retry_after_seconds: ipRl.retryAfterSeconds }, 429, { "Retry-After": String(ipRl.retryAfterSeconds) });
  }
  const rl = await checkRateLimit(`qr-mutate:${action}`, `ip:${ip}:tok:${qrToken.slice(0, 8)}`, LIMITS[action].requests, LIMITS[action].window);
  if (!rl.allowed) {
    log("warn", "ratelimit.blocked", { rid, fn: "qr-mutate", action, ip });
    return json({ error: "Too many requests", retry_after_seconds: rl.retryAfterSeconds }, 429, { "Retry-After": String(rl.retryAfterSeconds) });
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
  });

  try {
    let rpcName: string;
    let params: Record<string, unknown>;

    if (action === "order") {
      if (!Array.isArray(body.items) || body.items.length === 0) {
        return json({ error: "items must be a non-empty array" }, 400);
      }
      rpcName = "place_qr_order";
      params = {
        p_qr_token: qrToken,
        p_items: body.items,
        p_notes: body.notes ?? null,
        p_order_id: body.order_id ?? null,
      };
    } else if (action === "service") {
      rpcName = "create_qr_service_request";
      params = { p_qr_token: qrToken, p_type: body.type };
    } else {
      rpcName = "request_qr_bill";
      params = { p_qr_token: qrToken };
    }

    const { data, error } = await sb.rpc(rpcName, params);
    if (error) {
      log("warn", "qr-mutate.rpc_error", { rid, action, rpc: rpcName, error: error.message });
      return json({ error: error.message }, 400, { "x-request-id": rid });
    }

    log("info", "qr-mutate.ok", { rid, action, duration_ms: Date.now() - t0 });
    return json({ data }, 200, { "x-request-id": rid, "x-rl-remaining": String(rl.remaining) });
  } catch (err) {
    log("error", "qr-mutate.failed", { rid, action, error: String(err) });
    return json({ error: "Mutation failed" }, 502, { "x-request-id": rid });
  }
});
