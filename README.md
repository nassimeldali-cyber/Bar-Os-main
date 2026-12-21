# Bar OS — Restaurant Ordering & Service Management

Monorepo with a NestJS backend and React/Vite frontends for restaurant table ordering, staff management, payments, and real-time notifications.

## Structure

```
backend/   # NestJS API (Auth, Restaurants, Tables, Categories, Products, Orders, Payments, etc.)
frontend-client/          # React + Vite SPA — Customer QR ordering (scan table -> menu -> order -> bill)
frontend-servure-manger/  # React + Vite SPA — Server ("espace serveur") & Manager back-office views
```

## SOLID principles applied

| Principle | Where applied |
|-----------|---------------|
| **S**ingle Responsibility | Each backend service handles one domain entity; frontend repo interfaces are segregated per entity |
| **O**pen/Closed | Repository interfaces extended additively (e.g. `OrderRepository` gained `cancel`, `getById`) |
| **L**iskov Substitution | `LocalRepository` (demo/dbEngine) and future `SupabaseGateway` are drop-in replacements |
| **I**nterface Segregation | 13 segregated repo contracts; consumers depend only on what they need |
| **D**ependency Inversion | High-level modules depend on `ICacheProvider` / `BarloungeRepositories`, never on concrete implementations |

## Backend

### Requirements
- Node 22+, npm
- Supabase project (URL + anon key + service role key)
- Upstash Redis (optional — cache degrades gracefully if absent)

### Env (`backend/.env`)
```
PORT=3001
NODE_ENV=development
FRONTEND_URL=http://localhost:3000

SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

UPSTASH_REDIS_REST_URL=your_redis_url   # optional
UPSTASH_REDIS_REST_TOKEN=your_redis_token  # optional
```

### Scripts
```bash
cd backend
npm install
npm run start:dev   # watch mode
npm run build       # TypeScript compile
npm run lint        # ESLint
npm run test        # Jest
```

## Frontend

There are two independent React + Vite apps sharing the same domain logic.

### Requirements
- Node 22+, npm
- Supabase URL + anon key

### Env (`frontend-client/.env`) — Customer QR app
```
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_API_BASE_URL=http://localhost:3001/api/v1   # optional, backend adoption
VITE_LOG_LEVEL=warn
```

### Env (`frontend-servure-manger/.env`) — Server & Manager app
```
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_API_BASE_URL=http://localhost:3001/api/v1   # optional, backend adoption
VITE_CLIENT_APP_URL=http://localhost:3000        # where "open table QR" hands off to the client app
VITE_LOG_LEVEL=warn
```

### Running the two frontends
```bash
# Customer QR app (port 3000)
cd frontend-client && npm install && npm run dev

# Server/Manager app (port 3002)
cd frontend-servure-manger && npm install && npm run dev
```

`frontend-servure-manger` reuses the same shared libs (`dbEngine`, Supabase client,
API clients) and contains the `ServerView` + `ManagerView` (and their tabs).
`frontend-client` contains only the `ClientView` (QR ordering).

### Scripts (per frontend)
```bash
npm install
npm run dev         # Vite dev server
npm run build       # Production build
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint
npm run test        # Vitest
```

## Database setup

The full, ordered schema + security migration chain lives in `supabase/migrations/`
(`db.sql` = base schema, then `20261008…` → `20261221…`). Apply them in order with
the Supabase CLI (`supabase db push`) or the SQL editor. Key points:

1. Run `supabase_fix.sql` in your Supabase SQL editor to create missing enum types and enable RLS.
2. The `menu-images` Storage bucket and its policies are created by
   `20261221000001_menu_images_bucket.sql` (public read, `authenticated` insert/delete).
   The backend uploads with the **caller's** JWT (user-scoped client), so these
   policies are the enforcement point; the service-role key is only used for
   `auth.admin.createUser`.
3. SECURITY DEFINER RPCs your code calls (all defined in the migration chain):
   - `get_qr_table_context(p_qr_token)`
   - `place_qr_order(...)`
   - `open_qr_table_session(...)`
   - `request_qr_bill(p_session_id)`
   - `create_qr_service_request(p_table_id, p_type)`
   - `staff_update_order_status(p_order_id, p_status)`
   - `staff_transmit_order_to_pos(p_order_id)`
   - `staff_confirm_payment(p_session_id, p_method, p_notes)`
   - `staff_resolve_service_request(p_request_id)`

### Security lint

`scripts/lint-security.mjs` fails CI if a migration re-introduces dangerous
patterns (permissive `WITH CHECK (true)` / `USING (true)` writes to `anon`/`public`
on money/state tables, `TO public` policies, or unrevoked anon write grants):

```bash
npm run lint:security      # or: node scripts/lint-security.mjs supabase/migrations
```

It runs automatically in `.github/workflows/security-lint.yml` on migration changes.

## Roles & flows

- **Client (QR view):** browse menu, place orders, request bill, pay via server
- **Server:** view assigned tables, take orders, update status, transmit to POS, confirm payments
- **Manager:** manage restaurants, tables, categories, products, staff, view audit logs

## Testing

This repository intentionally ships without an automated test suite.

- Backend: no Jest specs are checked in (`npm test` would find none).
- Frontends: no Vitest configs or specs are checked in.

Use manual verification / manual QA via the running apps.

## Security

- Backend verifies every Supabase JWT (`JwtAuthGuard`) and enforces roles per
  restaurant (`RolesGuard`) on staff routes. All data access uses the caller's
  user-scoped client so PostgreSQL RLS + SECURITY DEFINER RPCs enforce scoping;
  the service-role key is used only in `staff.controller.ts` (`auth.admin.createUser`).
- Menu image uploads use the **user-scoped** client (not service-role) so storage
  object policies apply.
- Global `ValidationPipe({ whitelist, forbidNonWhitelisted })`, helmet headers,
  strict CORS (allowlist), per-route throttling, and a central exception filter
  that sanitizes errors in production.
- Secrets must stay in gitignored `.env` files (`backend/.env` for the service-role
  key and Upstash token; frontends only ever receive the public anon/publishable
  key). Note: a secret (`sb_secret_...`) was previously present in
  `frontend-client/.env` — rotate it if it was ever exposed.