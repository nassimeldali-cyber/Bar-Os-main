/**
 * qr-context — cached QR table context for BarLounge customers.
 *
 * GET/POST { qr_token }
 *
 * Cache-aside strategy:
 *   - STATIC payload (restaurant, categories, products) is cached in
 *     Upstash Redis for MENU_TTL_SECONDS, keyed per restaurant.
 *   - DYNAMIC payload (active session + orders) is ALWAYS fetched fresh via
 *     the get_qr_dynamic_context SECURITY DEFINER RPC — orders/sessions are
 *     never served stale.
 *   - On cache miss the full get_qr_table_context RPC is called once and its
 *     static part is stored for subsequent hits.
 *
 * Rate limited per client IP. Redis failure => direct RPC fallback.
 */
import { createClient } from "npm:@supabase/supabase-js@^2.45.0";
import { cacheGet, cacheSet, checkRateLimit, metrics } from "../_shared/upstash.ts";
import { clientIp, json, log, options, requestId } from "../_shared/http.ts";
import { isValidUuid, qrMenuKey, qrTokenMapKey } from "../_shared/keys.ts";

const MENU_TTL_SECONDS = 120;
const TOKEN_MAP_TTL_SECONDS = 600;

function supabaseAnon(req: Request) {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  return createClient(url, anon, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false },
  });
}

// SECURITY: `table` is deliberately EXCLUDED — it is per-QR-token, not
// per-restaurant. Caching it under the restaurant key would leak one table's
// row (including its qr_token) to every other table of the restaurant.
interface StaticContext {
  restaurant: unknown;
  categories: unknown[];
  products: unknown[];
}

Deno.serve(async (req) => {
  const rid = requestId(req);
  const t0 = Date.now();
  if (req.method === "OPTIONS") return options();
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let qrToken: string | undefined;
  if (req.method === "GET") {
    qrToken = new URL(req.url).searchParams.get("qr_token") ?? undefined;
  } else {
    try {
      const body = await req.json();
      qrToken = body?.qr_token;
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }
  }
  if (!isValidUuid(qrToken)) {
    return json({ error: "Valid qr_token UUID is required" }, 400);
  }

  // --- Rate limit: generous for menu browsing, per IP ---
  const rl = await checkRateLimit("qr-context", `ip:${clientIp(req)}`, 240, "1 m");
  if (!rl.allowed) {
    log("warn", "ratelimit.blocked", { rid, fn: "qr-context", ip: clientIp(req) });
    return json({ error: "Too many requests" }, 429, { "Retry-After": String(rl.retryAfterSeconds) });
  }

  const sb = supabaseAnon(req);
  const tokenKey = qrTokenMapKey(qrToken);

  try {
    // 1) Resolve token -> restaurant (small cached mapping)
    let restMap = await cacheGet<{ restaurant_id: string }>(tokenKey);
    let restaurantId = restMap.hit ? restMap.value?.restaurant_id : undefined;

    // 2) Static menu cache per restaurant
    let staticPayload: StaticContext | null = null;
    let cacheStatus: "hit" | "miss" | "bypass" = "bypass";
    if (restaurantId) {
      const menu = await cacheGet<StaticContext>(qrMenuKey(restaurantId));
      if (menu.hit && menu.value) {
        staticPayload = menu.value;
        cacheStatus = "hit";
      }
    }

    if (staticPayload) {
      // Cache hit: fetch ONLY the volatile session/orders slice.
      // Fallback to the full RPC if the dynamic-context function is not yet
      // deployed (migration 20261220000002 pending) or errors.
      let dyn: any = null;
      const { data: dynData, error: dynErr } = await sb.rpc("get_qr_dynamic_context", { p_qr_token: qrToken });
      if (!dynErr && dynData) {
        dyn = dynData;
      } else {
        const { data: full, error: fullErr } = await sb.rpc("get_qr_table_context", { p_qr_token: qrToken });
        if (fullErr) throw fullErr;
        if (!full?.restaurant?.id) return json({ error: full?.error ?? "Table not found" }, 404, { "x-request-id": rid });
        dyn = { table: full.table, session: full.session, orders: full.orders };
      }
      const payload = {
        ...staticPayload,
        table: dyn?.table ?? null,
        session: dyn?.session ?? null,
        orders: dyn?.orders ?? [],
      };
      return json(payload, 200, {
        "x-cache": "hit",
        "x-request-id": rid,
        "x-rl-remaining": String(rl.remaining),
      });
    }

    // 3) Cache miss: one authoritative full RPC, then populate caches.
    cacheStatus = "miss";
    const { data: full, error: fullErr } = await sb.rpc("get_qr_table_context", { p_qr_token: qrToken });
    if (fullErr) throw fullErr;
    if (!full?.restaurant?.id) {
      return json({ error: full?.error ?? "Table not found" }, 404, { "x-request-id": rid });
    }

    restaurantId = full.restaurant.id as string;
    const staticPart: StaticContext = {
      restaurant: full.restaurant,
      categories: full.categories ?? [],
      products: full.products ?? [],
    };
    await Promise.all([
      cacheSet(tokenKey, { restaurant_id: restaurantId }, TOKEN_MAP_TTL_SECONDS),
      cacheSet(qrMenuKey(restaurantId), staticPart, MENU_TTL_SECONDS),
    ]);

    log("info", "qr-context.served", {
      rid, cache: cacheStatus, restaurant_id: restaurantId,
      duration_ms: Date.now() - t0, metrics: metrics.snapshot(),
    });
    return json(full, 200, {
      "x-cache": cacheStatus,
      "x-request-id": rid,
      "x-rl-remaining": String(rl.remaining),
    });
  } catch (err) {
    log("error", "qr-context.failed", { rid, error: String(err), duration_ms: Date.now() - t0 });
    return json({ error: "Unable to load table context" }, 502, { "x-request-id": rid });
  }
});
