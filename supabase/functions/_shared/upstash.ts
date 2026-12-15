/**
 * Shared Upstash Redis + rate-limit helpers for BarLounge Edge Functions.
 *
 * SECURITY: UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN are Edge
 * Function secrets — they never reach the browser. Every helper degrades
 * gracefully: if Redis is not configured or fails, callers fall back to
 * direct Supabase access (cache-aside miss / no rate limit) and log a
 * structured warning. Redis is never authoritative for orders/payments.
 */
import { Redis } from "npm:@upstash/redis@^1.34.0";
import { Ratelimit } from "npm:@upstash/ratelimit@^2.0.0";

export interface CacheResult<T> {
  hit: boolean;
  value: T | null;
  latencyMs: number;
  error?: string;
}

let redis: Redis | null | undefined;

function getRedis(): Redis | null {
  if (redis !== undefined) return redis;
  const url = Deno.env.get("UPSTASH_REDIS_REST_URL");
  const token = Deno.env.get("UPSTASH_REDIS_REST_TOKEN");
  redis = url && token ? new Redis({ url, token }) : null;
  if (!redis) {
    console.warn(JSON.stringify({ level: "warn", msg: "upstash.not_configured", hint: "Set UPSTASH_REDIS_REST_URL/TOKEN secrets to enable caching + rate limiting" }));
  }
  return redis;
}

export function isRedisEnabled(): boolean {
  return getRedis() !== null;
}

/** Cache-aside read. Returns {hit:false} on miss OR on any Redis failure. */
export async function cacheGet<T>(key: string): Promise<CacheResult<T>> {
  const r = getRedis();
  if (!r) return { hit: false, value: null, latencyMs: 0 };
  const t0 = Date.now();
  try {
    const raw = await r.get<unknown>(key);
    const latencyMs = Date.now() - t0;
    if (raw === null || raw === undefined) {
      metrics.inc("cache_miss");
      return { hit: false, value: null, latencyMs };
    }
    metrics.inc("cache_hit");
    return { hit: true, value: raw as T, latencyMs };
  } catch (err) {
    metrics.inc("cache_error");
    console.warn(JSON.stringify({ level: "warn", msg: "cache.get_error", key, error: String(err) }));
    return { hit: false, value: null, latencyMs: Date.now() - t0, error: String(err) };
  }
}

export async function cacheSet<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
  const r = getRedis();
  if (!r) return;
  try {
    await r.set(key, value, { ex: ttlSeconds });
  } catch (err) {
    metrics.inc("cache_error");
    console.warn(JSON.stringify({ level: "warn", msg: "cache.set_error", key, error: String(err) }));
  }
}

/** Explicit-key deletion. Never uses KEYS/SCAN wildcard deletion in prod. */
export async function cacheDelete(key: string): Promise<void> {
  const r = getRedis();
  if (!r) return;
  try {
    await r.del(key);
  } catch (err) {
    metrics.inc("cache_error");
    console.warn(JSON.stringify({ level: "warn", msg: "cache.delete_error", key, error: String(err) }));
  }
}

// ---------------------------------------------------------------------------
// Rate limiting (@upstash/ratelimit, sliding window)
// ---------------------------------------------------------------------------

export interface RateLimitDecision {
  allowed: boolean;
  /** Seconds until the caller may retry. 0 when allowed. */
  retryAfterSeconds: number;
  remaining: number;
  /** True when Redis was unavailable and the check was skipped. */
  degraded: boolean;
}

const limiters = new Map<string, Ratelimit>();

function getLimiter(name: string, requests: number, window: `${number} ${"ms" | "s" | "m" | "h" | "d"}`): Ratelimit | null {
  const r = getRedis();
  if (!r) return null;
  let l = limiters.get(name);
  if (!l) {
    l = new Ratelimit({
      redis: r,
      limiter: Ratelimit.slidingWindow(requests, window),
      prefix: `baros:rl:${name}`,
    });
    limiters.set(name, l);
  }
  return l;
}

export async function checkRateLimit(
  name: string,
  identifier: string,
  requests: number,
  window: `${number} ${"ms" | "s" | "m" | "h" | "d"}`
): Promise<RateLimitDecision> {
  const limiter = getLimiter(name, requests, window);
  if (!limiter) {
    // Redis down => fail-open for availability, but log + metric it.
    metrics.inc("ratelimit_degraded");
    return { allowed: true, retryAfterSeconds: 0, remaining: -1, degraded: true };
  }
  try {
    const res = await limiter.limit(identifier);
    if (res.success) {
      metrics.inc("ratelimit_allowed");
      return { allowed: true, retryAfterSeconds: 0, remaining: res.remaining, degraded: false };
    }
    metrics.inc("ratelimit_blocked");
    const retryAfterSeconds = Math.max(1, Math.ceil((res.reset - Date.now()) / 1000));
    return { allowed: false, retryAfterSeconds, remaining: 0, degraded: false };
  } catch (err) {
    metrics.inc("ratelimit_error");
    console.warn(JSON.stringify({ level: "warn", msg: "ratelimit.error", name, error: String(err) }));
    return { allowed: true, retryAfterSeconds: 0, remaining: -1, degraded: true };
  }
}

// ---------------------------------------------------------------------------
// Minimal in-memory metrics (per-isolate; surfaced in response headers/logs)
// ---------------------------------------------------------------------------

const counters = new Map<string, number>();
export const metrics = {
  inc(name: string, by = 1) {
    counters.set(name, (counters.get(name) ?? 0) + by);
  },
  snapshot() {
    return Object.fromEntries(counters);
  },
};
