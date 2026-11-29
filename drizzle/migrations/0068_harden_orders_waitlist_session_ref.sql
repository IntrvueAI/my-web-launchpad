ALTER FUNCTION public.generate_session_reference() SET search_path = '';

DROP POLICY IF EXISTS "service_role_limited_order_updates" ON public.orders;
DROP POLICY IF EXISTS "service_role_payment_status_updates" ON public.orders;

DROP POLICY IF EXISTS "Anyone can join the marketing waitlist" ON public.marketing_waitlist;
CREATE POLICY "Anyone can join the marketing waitlist"
ON public.marketing_waitlist FOR INSERT TO anon, authenticated
WITH CHECK (
  email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  AND length(email) <= 254
  AND length(source) BETWEEN 1 AND 64
);