-- Drop the overly permissive service role policy
DROP POLICY IF EXISTS "Service role can update orders" ON public.orders;

-- Add a more restrictive policy for payment processing
-- Only allows updating status from 'pending' to 'paid' and updating the updated_at timestamp.
-- OLD/NEW (as used in a trigger) are not valid inside an RLS USING/WITH CHECK expression — this
-- originally failed to apply with "missing FROM-clause entry for table OLD" (SQLSTATE 42P01) and
-- so never actually existed on the live database; service_role's real update path has always gone
-- through settle_checkout_payment (see 20260917000001_backend_payment_integrity.sql), which already
-- re-checks amount/currency/user/credits/session before writing. USING constrains the row being
-- targeted (so only a 'pending' row for this role); WITH CHECK constrains the written row (must
-- land on 'paid'). Immutability of the other columns can't be expressed in RLS without OLD — that's
-- what settle_checkout_payment's explicit comparison already covers.
CREATE POLICY "Payment processing can update order status"
ON public.orders
FOR UPDATE
USING (
  auth.role() = 'service_role' AND status = 'pending'
)
WITH CHECK (
  auth.role() = 'service_role' AND status = 'paid'
);