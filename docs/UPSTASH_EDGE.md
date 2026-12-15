# Upstash Redis + Edge Functions — architecture & setup

## Why Edge Functions (not Vercel `api/` or browser Redis)

The app is a static SPA (Render). There is no always-on backend, and Redis
tokens must never reach the browser. Supabase Edge Functions are the trusted
server-side layer: they share the Supabase project, hold secrets via
`supabase secrets`, and are callable from the SPA with `supabase.functions.invoke`.

```
Browser (anon key + user JWT)
   │  supabase.functions.invoke()
   ▼
Edge Functions (Deno)
   ├── qr-context      cache-aside menu (Upstash) + fresh session/orders RPC
   ├── qr-mutate       rate-limited order/service/bill → existing RPCs
   └── menu-invalidate staff-only (MANAGER JWT) menu cache busting
   │
   ▼
PostgreSQL (Supabase) — ALWAYS authoritative for orders/payments/sessions
```

Redis is **never** authoritative: orders, payments and sessions are decided
only by PostgreSQL RPCs. If Redis is down, every path falls back to direct
Supabase calls (fail-open for reads; RPCs still enforce their own rules).

## Cache policy implemented

| Key | Content | TTL | Invalidated by |
|---|---|---|---|
| `baros:qr:tok2rest:{qrToken}` | token → restaurant_id | 600s | TTL only |
| `baros:qr:menu:{restaurantId}` | restaurant, table, categories, products | 120s | `menu-invalidate` + TTL |

Session/orders are **never cached** — `get_qr_dynamic_context` RPC is called
on every request.

## Rate limits (sliding window, per IP + token prefix)

| Endpoint | Action | Limit |
|---|---|---|
| `qr-context` | menu/context read | 240/min/IP |
| `qr-mutate` | order | 12/min |
| `qr-mutate` | service | 12/min (+ 60s/table rule inside RPC) |
| `qr-mutate` | bill | 12/min |
| `menu-invalidate` | cache bust | 30/min/IP (MANAGER only) |

429 responses include `Retry-After`. Redis outage ⇒ fail-open + `ratelimit_degraded` metric.

## Setup

```bash
# 1. Apply migrations (indexes + get_qr_dynamic_context RPC)
#    supabase/migrations/20261220000001_performance_indexes.sql
#    supabase/migrations/20261220000002_qr_dynamic_context_rpc.sql

# 2. Upstash: create a Redis DB (REST API), then set secrets
supabase secrets set UPSTASH_REDIS_REST_URL="https://xxx.upstash.io"
supabase secrets set UPSTASH_REDIS_REST_TOKEN="AXXX..."

# 3. Deploy functions
supabase functions deploy qr-context qr-mutate menu-invalidate

# 4. Frontend needs nothing extra — dbEngine auto-detects the functions
#    and falls back to direct RPCs when they are absent.
```

## Files

- `supabase/functions/_shared/upstash.ts` — Redis client, cache-aside, ratelimit, metrics
- `supabase/functions/_shared/keys.ts` — tenant-scoped cache keys (pure, unit-tested)
- `supabase/functions/_shared/http.ts` — CORS, JSON, client IP, request ids, JSON logs
- `frontend/src/lib/api/edgeFunctions.ts` — typed client + graceful fallback
- `frontend/src/lib/domain/orderStatus.ts` — order state machine (mirrors SQL RPC)
- `frontend/src/lib/observability/logger.ts` — structured logs + metrics (`remote.*` ops)
- `frontend/src/lib/repositories/interfaces.ts` — repository contracts (DIP)
