# BarLounge Backend — NestJS API

Production API layer for the BarLounge SaaS. Supabase PostgreSQL remains the
source of truth; PostgreSQL RLS is preserved by running every query under the
**caller's JWT** (never the service-role key except staff provisioning).

## Run

```bash
cd backend
cp .env.example .env   # fill SUPABASE_URL / SUPABASE_ANON_KEY
npm install
npm run start:dev      # http://localhost:3001/api/v1  (Swagger: /api/docs)
```

## Architecture

```
src/
  config/            env configuration
  common/            guards (JWT, roles), filters, interceptors, helpers
  database/          SupabaseService — user-scoped + admin clients
  cache/             CacheService — Upstash Redis (optional, fail-open)
  modules/           one module per domain (thin controllers -> services -> Supabase)
```

## Caching

The backend uses Upstash Redis to cache frequently accessed data:

- **Dashboard**: 15s TTL (real-time KPIs)
- **Categories**: 5m TTL (menu structure)
- **Products**: 5m TTL (menu items)
- **Tables**: 2m TTL (table status)
- **Restaurants**: 10m TTL (restaurant details)

See [CACHING_STRATEGY.md](CACHING_STRATEGY.md) for detailed documentation.

Controllers are thin: validate input, enforce auth/roles, call Supabase
(user-JWT client → RLS applies), return data. Atomic business operations
(order status, POS transmission, payment confirmation, service-request
resolution, QR session open) go through the existing `SECURITY DEFINER` RPCs.

## Modules & endpoints (prefix `/api/v1`)

| Module | Endpoints |
|---|---|
| health | `GET /health` (public) |
| auth | `GET /auth/me` |
| restaurants | `GET /restaurants/mine`, `GET /restaurants/:id`, `PATCH /restaurants/:restaurantId` (MANAGER) |
| tables | `GET/POST /restaurants/:restaurantId/tables`, `PATCH/DELETE .../tables/:tableId`, `POST .../rotate-qr` (MANAGER) |
| categories | CRUD `/restaurants/:restaurantId/categories` (writes MANAGER) |
| products | CRUD + `PATCH .../availability` (writes MANAGER) |
| table-sessions | `GET /restaurants/:restaurantId/sessions`, `GET /tables/:tableId/session` |
| orders | `GET /restaurants/:restaurantId/orders`, `GET /orders/:id`, `PATCH /orders/:id/status`, `POST /orders/:id/transmit` |
| payments | `POST /table-sessions/:sessionId/payments`, `GET /restaurants/:restaurantId/payments` |
| service-requests | `GET /restaurants/:restaurantId/service-requests`, `PATCH /service-requests/:id/resolve` |
| notifications | `GET /restaurants/:restaurantId/notifications`, `PATCH /notifications/:id/read`, `POST .../read-all` |
| dashboard | `GET /restaurants/:restaurantId/dashboard` (15s Redis cache) |
| staff | `POST /restaurants/:restaurantId/staff`, `PATCH .../staff/:userId/status` (MANAGER) |
| audit-logs | `GET /restaurants/:restaurantId/audit-logs` |

## Security

- `JwtAuthGuard` (global): verifies Supabase JWT on every non-`@Public()` route.
- `RolesGuard`: checks `restaurant_users.role` for the `:restaurantId` param.
- `ThrottlerGuard`: 300 req/min baseline per IP.
- Helmet, strict CORS (FRONTEND_URL), ValidationPipe, standardized error envelope.
- Service-role key used ONLY in `StaffController.create` → `auth.admin.createUser`.
- Upstash rate limiting + tenant-scoped cache keys; Redis optional.

## Tests

```bash
npm test          # jest unit tests (guards, helpers, cache)
```
