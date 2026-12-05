-- Allow authenticated restaurant staff (Manager/Server) to record client-initiated audit logs
-- while ensuring they cannot forge another user's user_id or log outside their restaurant.

DROP POLICY IF EXISTS "Staff can insert audit logs" ON public.audit_logs;
CREATE POLICY "Staff can insert audit logs"
    ON public.audit_logs FOR INSERT
    TO authenticated
    WITH CHECK (
        private.has_restaurant_role(restaurant_id, ARRAY['MANAGER'::user_role, 'SERVER'::user_role])
        AND (user_id IS NULL OR user_id = auth.uid())
    );
