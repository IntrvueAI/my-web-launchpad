import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { Resend } from "npm:resend@2.0.0";
import type Stripe from "npm:stripe@16.12.0";
import { createStripe, settleCheckout } from "../_shared/payments.ts";
import { json, readText, HttpError } from "../_shared/http.ts";
import { logAppEvent } from "./_shared/appLogger.ts";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

// Deno edge functions can't import src/config/company.ts (Vite-only module resolution), so this
// mirrors it directly. Keep in sync with COMPANY in src/config/company.ts.
const COMPANY_FOOTER_LINE =
  "Intrvue is a trading name of IKYK Limited, registered in England and Wales, company number " +
  "16214136. Registered office: Office 86-90, Paul Street, 3rd Floor, London, United Kingdom, " +
  "EC2A 4NE. ICO registration: C2113037.";

async function sendOrderConfirmationEmail(
  service: ReturnType<typeof createClient>,
  session: Stripe.Checkout.Session,
  creditsAdded: number,
) {
  const userId = session.client_reference_id;
  if (!userId) return;
  const { data: profile } = await service
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();
  const email = profile?.email;
  if (!email) return;

  const amount = ((session.amount_total ?? 0) / 100).toFixed(2);
  const platform = session.metadata?.platform === "medicine" ? "Medicine" : "11+";

  const html = `
    <div style="max-width:600px;margin:0 auto;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.6;color:#333;">
      <h2>Thanks for your order</h2>
      <p>You bought ${creditsAdded} ${platform} credit${creditsAdded === 1 ? "" : "s"} for £${amount} GBP.</p>
      <p>
        You can cancel within 14 days of this purchase for a full refund on any credits you
        have not used — that right ends for a credit once you start an interview with it. See our
        <a href="https://intrvue.ai/terms#cancel-and-refunds">cancellation terms</a> for the full
        details.
      </p>
      <hr style="border:none;border-top:1px solid #eee;margin:24px 0;" />
      <p style="font-size:13px;color:#666;">${COMPANY_FOOTER_LINE}</p>
      <p style="font-size:13px;color:#666;">
        <a href="https://intrvue.ai/privacy">Privacy Policy</a> &middot;
        <a href="https://intrvue.ai/terms">Terms of Service</a> &middot;
        <a href="mailto:founders@intrvue.ai">founders@intrvue.ai</a>
      </p>
    </div>
  `;

  await resend.emails.send({
    from: Deno.env.get("EMAIL_FROM") || "Intrvue AI <noreply@intrvue.ai>",
    to: [email],
    subject: "Your Intrvue order confirmation",
    html,
  });
}

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const signature = req.headers.get("stripe-signature");
  if (!signature)
    return json({ error: "Missing stripe-signature header" }, 400);
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return json({ error: "Webhook not configured" }, 503);
  const stripe = createStripe();
  let event: Stripe.Event;
  try {
    // Verify the original bytes, before JSON parsing.
    event = await stripe.webhooks.constructEventAsync(
      await readText(req, 1_048_576),
      signature,
      secret,
    );
  } catch (error) {
    return json(
      { error: "Invalid webhook request" },
      error instanceof HttpError ? error.status : 400,
    );
  }
  try {
    const service = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status === "paid") {
        const result = await settleCheckout(service, session);
        if (!result.alreadyProcessed) {
          await sendOrderConfirmationEmail(service, session, result.credits_added).catch(
            (err) =>
              logAppEvent("edge:stripe-webhook", {
                level: "error",
                eventType: "order_confirmation_email_failed",
                message: err instanceof Error ? err.message : String(err),
                metadata: { stripeEventId: event.id },
              }).catch(() => {}),
          );
        }
      }
    } else if (event.type === "payment_intent.payment_failed") {
      const intent = event.data.object as Stripe.PaymentIntent;
      const sessions = await stripe.checkout.sessions.list({
        payment_intent: intent.id,
        limit: 1,
      });
      if (sessions.data[0]) {
        const { error } = await service
          .from("orders")
          .update({ status: "failed" })
          .eq("stripe_session_id", sessions.data[0].id)
          .eq("status", "pending");
        if (error) throw error;
      }
    }
    return json({ received: true });
  } catch (error) {
    logAppEvent("edge:stripe-webhook", {
      level: "error",
      eventType: "webhook_processing_failed",
      message:
        error instanceof Error ? error.message : "Webhook processing failed",
      metadata: { stripeEventId: event.id, stripeEventType: event.type },
    }).catch(() => {});
    // Failed writes trigger redelivery; settlement is atomic and replay-safe.
    return json({ error: "Webhook handler failed" }, 500);
  }
});
