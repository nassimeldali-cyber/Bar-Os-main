-- ============================================================================
-- MIGRATION: 20261205000001_secure_qr_rpcs_and_rls.sql
-- DESCRIPTION:
--   1. Adds unguessable qr_token UUID to tables and table_number to service_requests.
--   2. Drops all legacy/permissive anon policies and revokes direct anon table access.
--   3. Adds missing RLS policies on restaurant_users, server_table_assignments, and
--      profiles (blocking self-role escalation), and locks trigger functions.
--   4. Installs atomic SECURITY DEFINER RPCs for QR guests & authenticated staff.
-- ============================================================================

-- 1. Schema alignment
ALTER TABLE public.tables
    ADD COLUMN IF NOT EXISTS qr_token UUID NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS idx_tables_qr_token ON public.tables(qr_token);

ALTER TABLE public.service_requests
    ADD COLUMN IF NOT EXISTS table_number TEXT;

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);

-- 2. Lock down anon grants & drop broad anonymous RLS policies
DROP POLICY IF EXISTS "Public QR clients can read restaurant info" ON public.restaurants;
DROP POLICY IF EXISTS "Public read restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Public read active tables" ON public.tables;
DROP POLICY IF EXISTS "Public select table sessions" ON public.table_sessions;
DROP POLICY IF EXISTS "Public insert new table session" ON public.table_sessions;
DROP POLICY IF EXISTS "Public update session for bill request" ON public.table_sessions;
DROP POLICY IF EXISTS "Public select orders for active session" ON public.orders;
DROP POLICY IF EXISTS "Public create order in open session" ON public.orders;
DROP POLICY IF EXISTS "Public read and insert order items" ON public.order_items;
DROP POLICY IF EXISTS "Public read order items" ON public.order_items;
DROP POLICY IF EXISTS "Public insert order items" ON public.order_items;
DROP POLICY IF EXISTS "Public can insert service requests" ON public.service_requests;

REVOKE ALL ON public.restaurants,
    public.tables,
    public.table_sessions,
    public.orders,
    public.order_items,
    public.service_requests,
    public.server_table_assignments,
    public.audit_logs,
    public.payments,
    public.notifications,
    public.profiles,
    public.restaurant_users
FROM anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE SELECT ON TABLES FROM anon;

-- Keep only public menu catalog readable by anon
GRANT SELECT ON public.categories, public.products TO anon;

DROP POLICY IF EXISTS "Public read active categories" ON public.categories;
CREATE POLICY "Public read active categories"
    ON public.categories FOR SELECT
    TO anon, authenticated
    USING (is_active = true);

DROP POLICY IF EXISTS "Public read available products" ON public.products;
CREATE POLICY "Public read available products"
    ON public.products FOR SELECT
    TO anon, authenticated
    USING (available = true);

-- Grant authenticated staff needed CRUD privileges
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tables TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.server_table_assignments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restaurant_users TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.table_sessions, public.orders, public.order_items, public.service_requests, public.payments, public.notifications, public.audit_logs, public.profiles TO authenticated;
GRANT SELECT, UPDATE ON public.restaurants TO authenticated;

-- 3. Fix missing RLS policies & lock down trigger functions
DROP POLICY IF EXISTS "Users can read own restaurant memberships" ON public.restaurant_users;
CREATE POLICY "Users can read own restaurant memberships"
    ON public.restaurant_users FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR (
            restaurant_id IN (SELECT get_user_restaurant_ids())
            AND get_current_user_role() = 'MANAGER'
        )
    );

DROP POLICY IF EXISTS "Managers manage restaurant memberships" ON public.restaurant_users;
CREATE POLICY "Managers manage restaurant memberships"
    ON public.restaurant_users FOR ALL
    TO authenticated
    USING (
        restaurant_id IN (SELECT get_user_restaurant_ids())
        AND get_current_user_role() = 'MANAGER'
    )
    WITH CHECK (
        restaurant_id IN (SELECT get_user_restaurant_ids())
        AND get_current_user_role() = 'MANAGER'
    );

DROP POLICY IF EXISTS "Staff read restaurant server assignments" ON public.server_table_assignments;
CREATE POLICY "Staff read restaurant server assignments"
    ON public.server_table_assignments FOR SELECT
    TO authenticated
    USING (restaurant_id IN (SELECT get_user_restaurant_ids()));

DROP POLICY IF EXISTS "Managers manage server assignments" ON public.server_table_assignments;
CREATE POLICY "Managers manage server assignments"
    ON public.server_table_assignments FOR ALL
    TO authenticated
    USING (
        restaurant_id IN (SELECT get_user_restaurant_ids())
        AND get_current_user_role() = 'MANAGER'
    )
    WITH CHECK (
        restaurant_id IN (SELECT get_user_restaurant_ids())
        AND get_current_user_role() = 'MANAGER'
    );

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (
        auth.uid() = id
        AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
    );

DROP POLICY IF EXISTS "Managers can update restaurant staff active status" ON public.profiles;
CREATE POLICY "Managers can update restaurant staff active status"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.restaurant_users ru1
            JOIN public.restaurant_users ru2 ON ru1.restaurant_id = ru2.restaurant_id
            WHERE ru1.user_id = auth.uid()
              AND ru1.role = 'MANAGER'
              AND ru2.user_id = profiles.id
        )
    );

-- Ensure trigger functions are not directly callable via PostgREST RPC
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_default_restaurant_on_profile() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_current_user_role() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_restaurant_ids() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_server_assigned_table_ids() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- 4. Drop conflicting legacy overload signatures before recreating unified RPCs
DROP FUNCTION IF EXISTS public.create_qr_service_request(TEXT, public.service_request_type);
DROP FUNCTION IF EXISTS public.place_qr_order(TEXT, JSONB, TEXT, UUID);
DROP FUNCTION IF EXISTS public.request_qr_bill(TEXT, UUID, public.payment_method);
DROP FUNCTION IF EXISTS public.staff_confirm_payment(UUID, public.payment_method, TEXT);
DROP FUNCTION IF EXISTS public.staff_update_order_status(UUID, public.order_status);
DROP FUNCTION IF EXISTS public.staff_resolve_service_request(UUID);

-- 5. Atomic SECURITY DEFINER RPCs for QR Guests
CREATE OR REPLACE FUNCTION public.get_qr_table_context(p_qr_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_table RECORD;
    v_restaurant JSONB;
    v_session RECORD;
    v_orders JSONB;
    v_categories JSONB;
    v_products JSONB;
BEGIN
    SELECT * INTO v_table
    FROM public.tables
    WHERE qr_token = p_qr_token
      AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive QR token';
    END IF;

    SELECT jsonb_build_object(
        'id', r.id,
        'name', r.name,
        'slug', r.slug,
        'tagline', r.tagline,
        'logo_url', r.logo_url,
        'address', r.address,
        'phone', r.phone,
        'currency', r.currency,
        'tax_rate', r.tax_rate,
        'wifi_ssid', r.wifi_ssid,
        'wifi_password', r.wifi_password,
        'created_at', r.created_at,
        'updated_at', r.updated_at
    ) INTO v_restaurant
    FROM public.restaurants r
    WHERE r.id = v_table.restaurant_id;

    SELECT * INTO v_session
    FROM public.table_sessions
    WHERE table_id = v_table.id
      AND status IN ('OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING')
    LIMIT 1;

    IF v_session.id IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(
            to_jsonb(o) || jsonb_build_object(
                'items', COALESCE((
                    SELECT jsonb_agg(to_jsonb(oi))
                    FROM public.order_items oi
                    WHERE oi.order_id = o.id
                ), '[]'::jsonb)
            )
            ORDER BY o.created_at ASC
        ), '[]'::jsonb)
        INTO v_orders
        FROM public.orders o
        WHERE o.session_id = v_session.id;
    ELSE
        v_orders := '[]'::jsonb;
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.display_order ASC), '[]'::jsonb)
    INTO v_categories
    FROM public.categories c
    WHERE c.restaurant_id = v_table.restaurant_id
      AND c.is_active = true;

    SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.display_order ASC), '[]'::jsonb)
    INTO v_products
    FROM public.products p
    WHERE p.restaurant_id = v_table.restaurant_id;

    RETURN jsonb_build_object(
        'restaurant', v_restaurant,
        'table', to_jsonb(v_table),
        'session', CASE WHEN v_session.id IS NOT NULL THEN to_jsonb(v_session) ELSE NULL END,
        'orders', v_orders,
        'categories', v_categories,
        'products', v_products
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.open_qr_table_session(
    p_qr_token UUID,
    p_session_id UUID DEFAULT NULL,
    p_session_code TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_table RECORD;
    v_session RECORD;
    v_code TEXT;
BEGIN
    SELECT * INTO v_table
    FROM public.tables
    WHERE qr_token = p_qr_token
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive QR token';
    END IF;

    SELECT * INTO v_session
    FROM public.table_sessions
    WHERE table_id = v_table.id
      AND status IN ('OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING')
    LIMIT 1;

    IF FOUND THEN
        RETURN to_jsonb(v_session);
    END IF;

    v_code := COALESCE(
        NULLIF(trim(p_session_code), ''),
        'SES-' || to_char(NOW(), 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
    );

    INSERT INTO public.table_sessions (
        id, restaurant_id, table_id, session_code, status, total_amount
    )
    VALUES (
        COALESCE(p_session_id, gen_random_uuid()),
        v_table.restaurant_id,
        v_table.id,
        v_code,
        'OPEN',
        0.000
    )
    RETURNING * INTO v_session;

    INSERT INTO public.audit_logs (
        restaurant_id, user_id, user_name, action, entity_type, entity_id, details
    )
    VALUES (
        v_table.restaurant_id,
        NULL,
        'Client QR',
        'OPEN_SESSION',
        'TABLE_SESSION',
        v_session.id::text,
        jsonb_build_object('sessionCode', v_session.session_code, 'tableNumber', v_table.table_number)
    );

    RETURN to_jsonb(v_session);
END;
$$;

CREATE OR REPLACE FUNCTION public.place_qr_order(
    p_qr_token UUID,
    p_items JSONB,
    p_notes TEXT DEFAULT NULL,
    p_order_id UUID DEFAULT NULL,
    p_order_number TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_table RECORD;
    v_session RECORD;
    v_order_id UUID;
    v_order_number TEXT;
    v_item JSONB;
    v_prod RECORD;
    v_qty INT;
    v_line_total NUMERIC(10, 3);
    v_subtotal NUMERIC(10, 3) := 0.000;
    v_order RECORD;
    v_items_out JSONB;
BEGIN
    IF p_items IS NULL OR jsonb_typeof(p_items) != 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Le panier est vide.';
    END IF;

    SELECT * INTO v_table
    FROM public.tables
    WHERE qr_token = p_qr_token
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive QR token';
    END IF;

    SELECT * INTO v_session
    FROM public.table_sessions
    WHERE table_id = v_table.id
      AND status IN ('OPEN', 'ADDITION_REQUESTED')
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Impossible de commander sur une session fermée ou inexistante.';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := COALESCE((v_item->>'quantity')::INT, 0);
        IF v_qty <= 0 THEN
            RAISE EXCEPTION 'Quantité invalide.';
        END IF;

        SELECT * INTO v_prod
        FROM public.products
        WHERE id = (v_item->>'product_id')::UUID
          AND restaurant_id = v_table.restaurant_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Produit introuvable.';
        END IF;
        IF NOT v_prod.available THEN
            RAISE EXCEPTION 'Le produit "%" est actuellement indisponible.', v_prod.name;
        END IF;

        v_subtotal := v_subtotal + ROUND((v_prod.price * v_qty)::NUMERIC, 3);
    END LOOP;

    v_order_id := COALESCE(p_order_id, gen_random_uuid());
    v_order_number := COALESCE(
        NULLIF(trim(p_order_number), ''),
        lpad(((SELECT COUNT(*) + 1 FROM public.orders WHERE restaurant_id = v_table.restaurant_id))::text, 3, '0')
    );

    INSERT INTO public.orders (
        id, restaurant_id, session_id, table_id, order_number, status, subtotal, total, notes, pos_status
    )
    VALUES (
        v_order_id,
        v_table.restaurant_id,
        v_session.id,
        v_table.id,
        v_order_number,
        'NEW',
        v_subtotal,
        v_subtotal,
        p_notes,
        'PENDING'
    )
    RETURNING * INTO v_order;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := (v_item->>'quantity')::INT;
        SELECT * INTO v_prod
        FROM public.products
        WHERE id = (v_item->>'product_id')::UUID
          AND restaurant_id = v_table.restaurant_id;

        v_line_total := ROUND((v_prod.price * v_qty)::NUMERIC, 3);

        INSERT INTO public.order_items (
            order_id, product_id, product_name, unit_price, quantity, total_price, notes
        )
        VALUES (
            v_order_id,
            v_prod.id,
            v_prod.name,
            v_prod.price,
            v_qty,
            v_line_total,
            v_item->>'notes'
        );
    END LOOP;

    INSERT INTO public.audit_logs (
        restaurant_id, user_id, user_name, action, entity_type, entity_id, details
    )
    VALUES (
        v_table.restaurant_id,
        NULL,
        'Client QR',
        'CREATE_ORDER',
        'ORDER',
        v_order_id::text,
        jsonb_build_object(
            'orderNumber', v_order_number,
            'tableNumber', v_table.table_number,
            'total', v_subtotal,
            'itemCount', jsonb_array_length(p_items)
        )
    );

    SELECT COALESCE(jsonb_agg(to_jsonb(oi)), '[]'::jsonb)
    INTO v_items_out
    FROM public.order_items oi
    WHERE oi.order_id = v_order_id;

    RETURN to_jsonb(v_order) || jsonb_build_object('items', v_items_out);
END;
$$;

CREATE OR REPLACE FUNCTION public.request_qr_bill(p_qr_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_table RECORD;
    v_session RECORD;
BEGIN
    SELECT * INTO v_table
    FROM public.tables
    WHERE qr_token = p_qr_token
      AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive QR token';
    END IF;

    SELECT * INTO v_session
    FROM public.table_sessions
    WHERE table_id = v_table.id
      AND status IN ('OPEN', 'ADDITION_REQUESTED')
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Aucune session ouverte pour cette table.';
    END IF;

    UPDATE public.table_sessions
    SET status = 'ADDITION_REQUESTED', updated_at = NOW()
    WHERE id = v_session.id
    RETURNING * INTO v_session;

    INSERT INTO public.notifications (
        restaurant_id, table_id, title, message, type
    )
    VALUES (
        v_table.restaurant_id,
        v_table.id,
        'Addition demandée',
        'Table ' || v_table.table_number || ' — Addition demandée (' || to_char(v_session.total_amount, 'FM999990.000') || ' TND)',
        'BILL_REQUESTED'
    );

    INSERT INTO public.audit_logs (
        restaurant_id, user_id, user_name, action, entity_type, entity_id, details
    )
    VALUES (
        v_table.restaurant_id,
        NULL,
        'Client QR',
        'REQUEST_BILL',
        'TABLE_SESSION',
        v_session.id::text,
        jsonb_build_object('total', v_session.total_amount, 'tableNumber', v_table.table_number)
    );

    RETURN to_jsonb(v_session);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_qr_service_request(
    p_qr_token UUID,
    p_type TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_table RECORD;
    v_session_id UUID;
    v_recent_count INT;
    v_req RECORD;
    v_title TEXT;
BEGIN
    SELECT * INTO v_table
    FROM public.tables
    WHERE qr_token = p_qr_token
      AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive QR token';
    END IF;

    SELECT COUNT(*) INTO v_recent_count
    FROM public.service_requests
    WHERE table_id = v_table.id
      AND created_at > NOW() - INTERVAL '60 seconds';

    IF v_recent_count > 0 THEN
        RAISE EXCEPTION 'RATE_LIMITED: Veuillez patienter quelques secondes avant un nouvel appel.';
    END IF;

    SELECT id INTO v_session_id
    FROM public.table_sessions
    WHERE table_id = v_table.id
      AND status IN ('OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING')
    LIMIT 1;

    INSERT INTO public.service_requests (
        restaurant_id, table_id, session_id, type, status, table_number
    )
    VALUES (
        v_table.restaurant_id,
        v_table.id,
        v_session_id,
        p_type::public.service_request_type,
        'PENDING',
        v_table.table_number
    )
    RETURNING * INTO v_req;

    v_title := CASE p_type
        WHEN 'CALL_SERVER' THEN 'Client demande un serveur'
        WHEN 'BILL_REQUEST' THEN 'Demande d''addition'
        WHEN 'WATER_REQUEST' THEN 'Demande d''eau / verre'
        WHEN 'ICE_REQUEST' THEN 'Demande de glaçons supplémentaires'
        WHEN 'ASHTRAY_REQUEST' THEN 'Demande de cendrier'
        ELSE 'Appel table'
    END;

    INSERT INTO public.notifications (
        restaurant_id, table_id, title, message, type
    )
    VALUES (
        v_table.restaurant_id,
        v_table.id,
        v_title,
        v_title || ' — Table ' || v_table.table_number,
        'CALL_SERVER'
    );

    INSERT INTO public.audit_logs (
        restaurant_id, user_id, user_name, action, entity_type, entity_id, details
    )
    VALUES (
        v_table.restaurant_id,
        NULL,
        'Client QR',
        'SERVICE_REQUEST',
        'SERVICE_REQUEST',
        v_req.id::text,
        jsonb_build_object('type', p_type, 'tableNumber', v_table.table_number)
    );

    RETURN to_jsonb(v_req);
END;
$$;

-- 6. Atomic SECURITY DEFINER RPCs for Authenticated Staff
CREATE OR REPLACE FUNCTION public.staff_confirm_payment(
    p_session_id UUID,
    p_method public.payment_method,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile RECORD;
    v_session RECORD;
    v_table RECORD;
    v_payment RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid AND is_active = true;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profil personnel inactif ou introuvable.';
    END IF;

    SELECT * INTO v_session
    FROM public.table_sessions
    WHERE id = p_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Session introuvable.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.restaurant_users
        WHERE restaurant_id = v_session.restaurant_id AND user_id = v_uid
    ) THEN
        RAISE EXCEPTION 'Accès refusé à cet établissement.';
    END IF;

    IF v_session.status IN ('PAID', 'CLOSED', 'CANCELLED') THEN
        RAISE EXCEPTION 'Cette session est déjà payée et fermée. Double paiement rejeté.';
    END IF;

    SELECT * INTO v_table FROM public.tables WHERE id = v_session.table_id;

    INSERT INTO public.payments (
        restaurant_id, session_id, table_id, amount, method, status, confirmed_by, confirmed_at, notes
    )
    VALUES (
        v_session.restaurant_id,
        v_session.id,
        v_session.table_id,
        v_session.total_amount,
        p_method,
        'CONFIRMED',
        v_uid,
        NOW(),
        p_notes
    )
    RETURNING * INTO v_payment;

    UPDATE public.table_sessions
    SET status = 'CLOSED', closed_at = NOW(), updated_at = NOW()
    WHERE id = v_session.id;

    INSERT INTO public.notifications (
        restaurant_id, table_id, title, message, type
    )
    VALUES (
        v_session.restaurant_id,
        v_session.table_id,
        'Paiement confirmé & Table libérée',
        'Table ' || COALESCE(v_table.table_number, '?') || ' — Règlement ' || to_char(v_session.total_amount, 'FM999990.000') || ' TND (' || p_method::text || ') validé par ' || v_profile.full_name || '. Table disponible.',
        'PAYMENT_RECEIVED'
    );

    INSERT INTO public.audit_logs (
        restaurant_id, user_id, user_name, action, entity_type, entity_id, details
    )
    VALUES (
        v_session.restaurant_id,
        v_uid,
        v_profile.full_name,
        'PAYMENT_CONFIRMED',
        'PAYMENT',
        v_payment.id::text,
        jsonb_build_object(
            'sessionCode', v_session.session_code,
            'tableNumber', v_table.table_number,
            'amount', v_session.total_amount,
            'method', p_method::text,
            'confirmedBy', v_profile.full_name
        )
    );

    RETURN to_jsonb(v_payment);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_transmit_order_to_pos(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile RECORD;
    v_order RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid AND is_active = true;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profil personnel inactif ou introuvable.';
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Commande introuvable.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.restaurant_users
        WHERE restaurant_id = v_order.restaurant_id AND user_id = v_uid
    ) THEN
        RAISE EXCEPTION 'Accès refusé à cet établissement.';
    END IF;

    UPDATE public.orders
    SET status = 'TRANSMITTED_TO_POS',
        pos_transmitted_at = NOW(),
        pos_transmitted_by = v_uid,
        pos_status = 'TRANSMITTED',
        updated_at = NOW()
    WHERE id = p_order_id
    RETURNING * INTO v_order;

    INSERT INTO public.audit_logs (
        restaurant_id, user_id, user_name, action, entity_type, entity_id, details
    )
    VALUES (
        v_order.restaurant_id,
        v_uid,
        v_profile.full_name,
        'TRANSMIT_TO_POS',
        'ORDER',
        v_order.id::text,
        jsonb_build_object('orderNumber', v_order.order_number, 'serverId', v_uid, 'serverName', v_profile.full_name)
    );

    RETURN to_jsonb(v_order);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_update_order_status(
    p_order_id UUID,
    p_status public.order_status
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile RECORD;
    v_order RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid AND is_active = true;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profil personnel inactif ou introuvable.';
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Commande introuvable.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.restaurant_users
        WHERE restaurant_id = v_order.restaurant_id AND user_id = v_uid
    ) THEN
        RAISE EXCEPTION 'Accès refusé à cet établissement.';
    END IF;

    UPDATE public.orders
    SET status = p_status, updated_at = NOW()
    WHERE id = p_order_id
    RETURNING * INTO v_order;

    INSERT INTO public.audit_logs (
        restaurant_id, user_id, user_name, action, entity_type, entity_id, details
    )
    VALUES (
        v_order.restaurant_id,
        v_uid,
        v_profile.full_name,
        'UPDATE_ORDER_STATUS',
        'ORDER',
        v_order.id::text,
        jsonb_build_object('orderNumber', v_order.order_number, 'status', p_status::text)
    );

    RETURN to_jsonb(v_order);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_resolve_service_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile RECORD;
    v_req RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid AND is_active = true;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profil personnel inactif ou introuvable.';
    END IF;

    SELECT * INTO v_req FROM public.service_requests WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Demande introuvable.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.restaurant_users
        WHERE restaurant_id = v_req.restaurant_id AND user_id = v_uid
    ) THEN
        RAISE EXCEPTION 'Accès refusé à cet établissement.';
    END IF;

    UPDATE public.service_requests
    SET status = 'RESOLVED', resolved_by = v_uid, resolved_at = NOW()
    WHERE id = p_request_id
    RETURNING * INTO v_req;

    INSERT INTO public.audit_logs (
        restaurant_id, user_id, user_name, action, entity_type, entity_id, details
    )
    VALUES (
        v_req.restaurant_id,
        v_uid,
        v_profile.full_name,
        'RESOLVE_SERVICE_REQUEST',
        'SERVICE_REQUEST',
        v_req.id::text,
        '{}'::jsonb
    );

    RETURN to_jsonb(v_req);
END;
$$;

-- Grant RPC execution permissions
REVOKE ALL ON FUNCTION public.get_qr_table_context(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.open_qr_table_session(UUID, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_qr_order(UUID, JSONB, TEXT, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_qr_bill(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_qr_service_request(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_confirm_payment(UUID, public.payment_method, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_transmit_order_to_pos(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_update_order_status(UUID, public.order_status) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_resolve_service_request(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_qr_table_context(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_qr_table_session(UUID, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_qr_order(UUID, JSONB, TEXT, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_qr_bill(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_qr_service_request(UUID, TEXT) TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.staff_confirm_payment(UUID, public.payment_method, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_transmit_order_to_pos(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_update_order_status(UUID, public.order_status) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_resolve_service_request(UUID) TO authenticated;
