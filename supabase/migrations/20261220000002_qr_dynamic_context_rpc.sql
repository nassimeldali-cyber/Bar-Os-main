-- ============================================================================
-- MIGRATION: 20261220000002_qr_dynamic_context_rpc.sql
-- DESCRIPTION: Adds get_qr_dynamic_context(p_qr_token) — a lightweight RPC that
--   returns ONLY the volatile part of the QR table context (active session +
--   its orders/items). The static part (restaurant, table, categories,
--   products) is served from the Upstash cache by the qr-context Edge
--   Function, so hot menu reads do not hit PostgreSQL on every request.
--   SECURITY DEFINER + token validation identical to get_qr_table_context.
--   Read-only; grants to anon (QR guests) and authenticated.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_qr_dynamic_context(p_qr_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_table RECORD;
    v_session RECORD;
    v_orders JSONB;
BEGIN
    SELECT * INTO v_table
    FROM public.tables
    WHERE qr_token = p_qr_token
      AND is_active = true;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('error', 'Invalid or inactive QR token');
    END IF;

    SELECT * INTO v_session
    FROM public.table_sessions
    WHERE table_id = v_table.id
      AND status IN ('OPEN', 'ADDITION_REQUESTED', 'PAYMENT_PENDING')
    ORDER BY opened_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'table', to_jsonb(v_table),
            'session', NULL,
            'orders', '[]'::jsonb
        );
    END IF;

    SELECT COALESCE(jsonb_agg(order_json ORDER BY order_json->>'created_at'), '[]'::jsonb)
    INTO v_orders
    FROM (
        SELECT jsonb_build_object(
            'id', o.id,
            'restaurant_id', o.restaurant_id,
            'session_id', o.session_id,
            'table_id', o.table_id,
            'order_number', o.order_number,
            'status', o.status,
            'subtotal', o.subtotal,
            'total', o.total,
            'notes', o.notes,
            'pos_status', o.pos_status,
            'pos_transmitted_at', o.pos_transmitted_at,
            'pos_transmitted_by', o.pos_transmitted_by,
            'created_at', o.created_at,
            'updated_at', o.updated_at,
            'items', COALESCE((
                SELECT jsonb_agg(to_jsonb(oi))
                FROM public.order_items oi
                WHERE oi.order_id = o.id
            ), '[]'::jsonb)
        ) AS order_json
        FROM public.orders o
        WHERE o.session_id = v_session.id
        ORDER BY o.created_at ASC
    ) sub;

    RETURN jsonb_build_object(
        'table', to_jsonb(v_table),
        'session', to_jsonb(v_session),
        'orders', v_orders
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_qr_dynamic_context(UUID) TO anon, authenticated;
