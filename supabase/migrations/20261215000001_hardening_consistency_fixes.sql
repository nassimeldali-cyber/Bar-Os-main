-- ============================================================================
-- MIGRATION: 20261215000001_hardening_consistency_fixes.sql
-- DESCRIPTION:
--   1. Fixes broken audit_logs INSERT policy (undefined private.has_restaurant_role)
--      and replaces the legacy permissive policy (forgeable user_id).
--   2. Adds missing SELECT policy on restaurants for authorized SERVER staff
--      (previously only MANAGERs could read the restaurants row via FOR ALL).
--   3. Tightens overly permissive "FOR ALL" staff policies: servers must not
--      arbitrarily modify/delete orders, order_items, payments, service_requests,
--      notifications, sessions or tables outside the dedicated RPC flows.
--   4. Prevents privilege escalation: column-level UPDATE grant on profiles so
--      managers cannot rewrite profiles.role via the staff-update policy.
--   5. Adds orders.idempotency_key + order_number_seq, and hardens RPCs:
--      server-generated order numbers, idempotent order placement, order status
--      transition validation, POS transmission guard, payment session guard.
--   Safe to apply on top of the existing migration chain. Non-destructive.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Schema additions: idempotency + order number sequence
-- ---------------------------------------------------------------------------
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS idempotency_key UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key
    ON public.orders(restaurant_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START WITH 1;

-- ---------------------------------------------------------------------------
-- 2. Restaurants: staff SELECT (servers previously could not read the row)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Staff read own restaurants" ON public.restaurants;
CREATE POLICY "Staff read own restaurants"
    ON public.restaurants FOR SELECT
    TO authenticated
    USING (id IN (SELECT get_user_restaurant_ids()));

-- ---------------------------------------------------------------------------
-- 3. Audit logs: drop broken + legacy permissive INSERT policies, recreate hardened
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Staff can insert audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Staff insert audit logs" ON public.audit_logs;

CREATE POLICY "Staff can insert audit logs"
    ON public.audit_logs FOR INSERT
    TO authenticated
    WITH CHECK (
        restaurant_id IN (SELECT get_user_restaurant_ids())
        AND (user_id IS NULL OR user_id = auth.uid())
    );

-- ---------------------------------------------------------------------------
-- 4. Tighten staff write policies (reads stay restaurant-scoped for all staff)
-- ---------------------------------------------------------------------------

-- Orders: read-only for staff. ALL mutations flow through SECURITY DEFINER RPCs
-- (place_qr_order, staff_transmit_order_to_pos, staff_update_order_status) so that
-- transition validation, idempotency and audit logging cannot be bypassed.
DROP POLICY IF EXISTS "Staff manage restaurant orders" ON public.orders;
DROP POLICY IF EXISTS "Managers manage orders" ON public.orders;
CREATE POLICY "Staff read restaurant orders"
    ON public.orders FOR SELECT
    TO authenticated
    USING (restaurant_id IN (SELECT get_user_restaurant_ids()));

-- Order items: members read their restaurant's items; managers write
DROP POLICY IF EXISTS "Staff manage order items" ON public.order_items;
CREATE POLICY "Staff read restaurant order items"
    ON public.order_items FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = order_items.order_id
              AND o.restaurant_id IN (SELECT get_user_restaurant_ids())
        )
    );

-- Order items: read-only for staff (written exclusively by place_qr_order RPC)
DROP POLICY IF EXISTS "Staff manage order items" ON public.order_items;
DROP POLICY IF EXISTS "Managers manage order items" ON public.order_items;
CREATE POLICY "Staff read restaurant order items"
    ON public.order_items FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = order_items.order_id
              AND o.restaurant_id IN (SELECT get_user_restaurant_ids())
        )
    );

-- Payments: read-only for staff. Payments are ONLY created by the
-- staff_confirm_payment SECURITY DEFINER RPC — no direct writes, so payments
-- cannot be forged, duplicated or deleted via the Data API.
DROP POLICY IF EXISTS "Only staff can manage payments" ON public.payments;
DROP POLICY IF EXISTS "Managers manage payments" ON public.payments;
CREATE POLICY "Staff read restaurant payments"
    ON public.payments FOR SELECT
    TO authenticated
    USING (restaurant_id IN (SELECT get_user_restaurant_ids()));

-- Service requests: read-only for staff (QR insert + staff_resolve RPCs are
-- SECURITY DEFINER and cannot be bypassed through direct table writes).
DROP POLICY IF EXISTS "Staff manage service requests" ON public.service_requests;
DROP POLICY IF EXISTS "Managers manage service requests" ON public.service_requests;
CREATE POLICY "Staff read restaurant service requests"
    ON public.service_requests FOR SELECT
    TO authenticated
    USING (restaurant_id IN (SELECT get_user_restaurant_ids()));

-- Notifications: split the FOR ALL policy into granular ones
DROP POLICY IF EXISTS "Users view relevant notifications" ON public.notifications;

CREATE POLICY "Users view relevant notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (
        (target_user_id IS NULL AND restaurant_id IN (SELECT get_user_restaurant_ids()))
        OR target_user_id = auth.uid()
    );

CREATE POLICY "Users update own notifications"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (
        (target_user_id IS NULL AND restaurant_id IN (SELECT get_user_restaurant_ids()))
        OR target_user_id = auth.uid()
    );

CREATE POLICY "Managers manage notifications"
    ON public.notifications FOR ALL
    TO authenticated
    USING (
        restaurant_id IN (SELECT get_user_restaurant_ids())
        AND get_current_user_role() = 'MANAGER'
    )
    WITH CHECK (
        restaurant_id IN (SELECT get_user_restaurant_ids())
        AND get_current_user_role() = 'MANAGER'
    );

-- Table sessions: read-only for staff. ALL session mutations flow through
-- SECURITY DEFINER RPCs (open_qr_table_session, request_qr_bill,
-- staff_confirm_payment) or DB triggers, so sessions cannot be closed or
-- reopened directly through the Data API.
DROP POLICY IF EXISTS "Servers manage assigned table sessions" ON public.table_sessions;
DROP POLICY IF EXISTS "Managers control sessions" ON public.table_sessions;
CREATE POLICY "Staff read restaurant sessions"
    ON public.table_sessions FOR SELECT
    TO authenticated
    USING (restaurant_id IN (SELECT get_user_restaurant_ids()));

-- Tables: drop direct server UPDATE (it allowed rewriting qr_token/status on
-- assigned tables). Table mutations are manager-only or via SECURITY DEFINER RPCs.
DROP POLICY IF EXISTS "Servers update assigned tables" ON public.tables;

-- ---------------------------------------------------------------------------
-- 5. Profiles: column-level UPDATE so staff policies cannot rewrite role/email/id
-- ---------------------------------------------------------------------------
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, avatar_url, username, is_active, updated_at)
    ON public.profiles TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. RPC hardening
-- ---------------------------------------------------------------------------

-- 6a. place_qr_order: idempotent, server-generated order number, staff notification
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

    -- Idempotency: a retried submission with the same client-generated order id
    -- returns the already-created order instead of duplicating it.
    v_order_id := COALESCE(p_order_id, gen_random_uuid());
    SELECT * INTO v_order FROM public.orders WHERE id = v_order_id;
    IF FOUND THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(oi)), '[]'::jsonb)
        INTO v_items_out
        FROM public.order_items oi
        WHERE oi.order_id = v_order_id;
        RETURN to_jsonb(v_order) || jsonb_build_object('items', v_items_out, 'idempotent_replay', true);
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

    -- Order number is generated server-side; p_order_number is accepted for
    -- signature compatibility but intentionally ignored.
    v_order_number := lpad(nextval('public.order_number_seq')::text, 3, '0');

    INSERT INTO public.orders (
        id, restaurant_id, session_id, table_id, order_number, status,
        subtotal, total, notes, pos_status, idempotency_key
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
        'PENDING',
        v_order_id
    )
    RETURNING * INTO v_order;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := (v_item->>'quantity')::INT;
        SELECT * INTO v_prod
        FROM public.products
        WHERE id = (v_item->>'product_id')::UUID
          AND restaurant_id = v_table.restaurant_id;

        INSERT INTO public.order_items (
            order_id, product_id, product_name, unit_price, quantity, total_price, notes
        )
        VALUES (
            v_order_id,
            v_prod.id,
            v_prod.name,
            v_prod.price,
            v_qty,
            ROUND((v_prod.price * v_qty)::NUMERIC, 3),
            v_item->>'notes'
        );
    END LOOP;

    -- NOTE: the trg_notify_on_new_order trigger already inserts the staff
    -- ORDER_NEW notification; do not duplicate it here.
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

-- 6b. staff_transmit_order_to_pos: only NEW/ACCEPTED orders may be transmitted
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

    IF v_order.status NOT IN ('NEW', 'ACCEPTED') THEN
        RAISE EXCEPTION 'Transition invalide : seule une commande NOUVELLE ou ACCEPTÉE peut être transmise à la caisse.';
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

-- 6c. staff_update_order_status: enforce order status transition map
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
    v_allowed TEXT[];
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

    v_allowed := CASE v_order.status::text
        WHEN 'NEW' THEN ARRAY['ACCEPTED', 'TRANSMITTED_TO_POS', 'PREPARING', 'CANCELLED']
        WHEN 'ACCEPTED' THEN ARRAY['TRANSMITTED_TO_POS', 'PREPARING', 'READY', 'CANCELLED']
        WHEN 'TRANSMITTED_TO_POS' THEN ARRAY['PREPARING', 'READY', 'CANCELLED']
        WHEN 'PREPARING' THEN ARRAY['READY', 'SERVED', 'CANCELLED']
        WHEN 'READY' THEN ARRAY['SERVED', 'CANCELLED']
        ELSE ARRAY[]::TEXT[]
    END;

    IF NOT (p_status::text = ANY(v_allowed)) THEN
        RAISE EXCEPTION 'Transition de statut invalide : % → %', v_order.status, p_status;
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

-- 6d. staff_confirm_payment: require an explicit bill request before closing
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

    -- A session may only be settled after the customer requested the bill
    -- (or a payment is already pending). Prevents closing OPEN sessions.
    IF v_session.status NOT IN ('ADDITION_REQUESTED', 'PAYMENT_PENDING') THEN
        RAISE EXCEPTION 'La session doit faire l''objet d''une demande d''addition avant encaissement.';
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
