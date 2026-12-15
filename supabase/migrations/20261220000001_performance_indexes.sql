-- ============================================================================
-- MIGRATION: 20261220000001_performance_indexes.sql
-- DESCRIPTION: Adds indexes justified by actual query patterns.
--   RLS policies filter nearly every table by restaurant_id; the original
--   schema only indexed a subset of FK columns. These indexes cover:
--     - tenant scoping (restaurant_id) on menu, orders, notifications,
--       service_requests
--     - staff login/membership lookups (restaurant_users.user_id)
--     - dashboard queries (orders by restaurant + recency)
--     - QR token -> table resolution is already covered by idx_tables_qr_token.
--   All statements are idempotent (IF NOT EXISTS) and non-destructive.
-- ============================================================================

-- Menu: every client/staff menu query filters by restaurant_id
CREATE INDEX IF NOT EXISTS idx_categories_restaurant ON public.categories(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_products_restaurant ON public.products(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_available ON public.products(restaurant_id, available);

-- Orders: RLS + dashboard + session history filter by restaurant_id;
-- dashboard sorts by recency
CREATE INDEX IF NOT EXISTS idx_orders_restaurant_created
    ON public.orders(restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_table ON public.orders(table_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(restaurant_id, status);

-- Sessions: active-session lookups per table/restaurant
CREATE INDEX IF NOT EXISTS idx_table_sessions_restaurant_status
    ON public.table_sessions(restaurant_id, status);

-- Staff: membership resolution on login (user_id -> restaurants)
CREATE INDEX IF NOT EXISTS idx_restaurant_users_user ON public.restaurant_users(user_id);
CREATE INDEX IF NOT EXISTS idx_server_assignments_server
    ON public.server_table_assignments(server_id);

-- Notifications: staff badge counts filter restaurant + unread
CREATE INDEX IF NOT EXISTS idx_notifications_restaurant_read
    ON public.notifications(restaurant_id, is_read);

-- Service requests: server dashboard polls pending requests per restaurant
CREATE INDEX IF NOT EXISTS idx_service_requests_restaurant_status
    ON public.service_requests(restaurant_id, status);
CREATE INDEX IF NOT EXISTS idx_service_requests_table ON public.service_requests(table_id);

-- Payments: session close + financial reports filter by restaurant
CREATE INDEX IF NOT EXISTS idx_payments_restaurant ON public.payments(restaurant_id);
