import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "npm:resend@2.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
const ALERT_TO = "founders@intrvue.ai";
const SITES = ["https://intrvue.ai/", "https://mmipractice.co.uk/"];

async function checkSite(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return `${url} returned HTTP ${res.status}`;
    return null;
  } catch (err) {
    return `${url} failed: ${err instanceof Error ? err.message : String(err)}`;
  }
}

serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== Deno.env.get("UPTIME_CRON_SECRET")) {
    return new Response("Unauthorized", { status: 401 });
  }

  const failures = (await Promise.all(SITES.map(checkSite))).filter(
    (f): f is string => f !== null,
  );

  if (failures.length > 0) {
    await resend.emails.send({
      from: "Intrvue Uptime <onboarding@resend.dev>",
      to: ALERT_TO,
      subject: `Site down: ${failures.length} issue(s) detected`,
      html: `<p>Daily uptime check found the following problem(s):</p><ul>${failures
        .map((f) => `<li>${f}</li>`)
        .join("")}</ul><p>Checked at ${new Date().toISOString()}</p>`,
    });
  }

  return new Response(JSON.stringify({ checked: SITES, failures }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
