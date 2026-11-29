-- Drop the overly permissive service role policy
DROP POLICY IF EXISTS "Service role can update orders" ON public.orders;

-- Add a more restrictive policy for payment processing
CREATE POLICY "Payment processing can update order status" 
ON public.orders 
FOR UPDATE 
TO service_role
USING (
  auth.role() = 'service_role'
)
WITH CHECK (
  auth.role() = 'service_role' AND status = 'paid'
);