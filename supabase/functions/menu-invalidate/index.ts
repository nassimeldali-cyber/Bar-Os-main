/**
 * menu-invalidate — staff-only cache invalidation for the QR menu cache.
 *
 * POST { restaurant_id }
 * Authorization: Bearer <staff JWT>
 *
 * Called (best-effort) by the frontend after successful menu writes so the
 * qr-context Edge Function stops serving stale categories/products/prices.
 * The 120s TTL is the safety backstop if this call is missed.
 * Deletes explicit keys only — never wildcard scans.
 */
import { createClient } from "npm:@supabase/supabase-js@^2.45.0";
import { cacheDelete, checkRateLimit } from "../_shared/upstash.ts";
import { clientIp, json, log, options, requestId } from "../_shared/http.ts";
import { isValidUuid, qrMenuKey } from "../_shared/keys.ts";


Deno.serve(async (req) => {
  const rid = requestId(req);
  if (req.method === "OPTIONS") return options();
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }
  const restaurantId = body?.restaurant_id as string | undefined;
  if (!isValidUuid(restaurantId)) {
    return json({ error: "Valid restaurant_id UUID is required" }, 400);
  }

  const rl = await checkRateLimit("menu-invalidate", `ip:${clientIp(req)}`, 30, "1 m");
  if (!rl.allowed) {
    return json({ error: "Too many requests" }, 429, { "Retry-After": String(rl.retryAfterSeconds) });
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  const uid = userData?.user?.id;
  if (userErr || !uid) return json({ error: "Invalid session" }, 401);

  // Only MANAGERs of that restaurant may invalidate its menu cache.
  const { data: membership } = await userClient
    .from("restaurant_users")
    .select("role")
    .eq("restaurant_id", restaurantId)
    .eq("user_id", uid)
    .maybeSingle();
  if (membership?.role !== "MANAGER") {
    log("warn", "menu-invalidate.forbidden", { rid, restaurant_id: restaurantId });
    return json({ error: "Manager access required" }, 403);
  }

  await cacheDelete(qrMenuKey(restaurantId));
  log("info", "menu-invalidate.ok", { rid, restaurant_id: restaurantId });
  return json({ invalidated: true, restaurant_id: restaurantId }, 200, { "x-request-id": rid });
});
