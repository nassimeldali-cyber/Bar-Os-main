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

1. Run `supabase_fix.sql` in your Supabase SQL editor to create missing enum types and enable RLS.
2. Create the **`menu-images`** Storage bucket (public read, 5MB max, JPEG/PNG/WebP/GIF) and add a storage policy so the **user-scoped backend** can upload:
   ```sql
   insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
   values ('menu-images','menu-images', true, 5242880,
           array['image/jpeg','image/jpg','image/png','image/webp','image/gif'])
   on conflict (id) do nothing;

   -- authenticated managers may upload; authenticated users may read (public bucket)
   create policy "menu_images_insert" on storage.objects
     for insert to authenticated with check (bucket_id = 'menu-images');
   create policy "menu_images_read" on storage.objects
     for select to authenticated using (bucket_id = 'menu-images');
   ```
   The backend now uploads with the **caller's** JWT (user-scoped client) so these
   policies are enforced; the service-role key is only used for `auth.admin.createUser`.
3. Create the SECURITY DEFINER RPC functions your code calls:
   - `get_qr_table_context(p_qr_token)`
   - `place_qr_order(...)`
   - `open_qr_table_session(...)`
   - `staff_update_order_status(p_order_id, p_status)`
   - `staff_transmit_order_to_pos(p_order_id)`
   - `staff_confirm_payment(p_session_id, p_method, p_notes)`
   - `staff_resolve_service_request(p_request_id)`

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