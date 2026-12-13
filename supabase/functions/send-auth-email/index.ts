import { withJson, escapeHtml } from "../_shared/http.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "npm:resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { logAppEvent } from "./_shared/appLogger.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

// Deno edge functions can't import src/config/company.ts (Vite-only module resolution), so this
// mirrors it directly. Keep in sync with COMPANY in src/config/company.ts.
const COMPANY_FOOTER_LINE =
  "Intrvue is a trading name of IKYK Limited, registered in England and Wales, company number " +
  "16214136. Registered office: Office 86-90, Paul Street, 3rd Floor, London, United Kingdom, " +
  "EC2A 4NE. ICO registration: C2113037.";

const emailFooter = () => `
  <p>${COMPANY_FOOTER_LINE}</p>
  <p>
    <a href="https://intrvue.ai/privacy">Privacy Policy</a> &middot;
    <a href="https://intrvue.ai/terms">Terms of Service</a> &middot;
    <a href="mailto:founders@intrvue.ai">founders@intrvue.ai</a>
  </p>
`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-request-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface AuthEmailRequest {
  email: string;
  type: "signup" | "reset" | "magic_link";
  token?: string;
  confirmationUrl?: string;
  resetUrl?: string;
  from?: string;
}

const getEmailTemplate = (type: string, data: any) => {
  const baseStyle = `
    <style>
      .email-container {
        max-width: 600px;
        margin: 0 auto;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        line-height: 1.6;
        color: #333;
      }
      .header {
        background: #1976d2;
        color: white;
        padding: 30px;
        text-align: center;
      }
      .content {
        padding: 30px;
        background: white;
      }
      .button {
        display: inline-block;
        background: #1976d2;
        color: white;
        padding: 12px 30px;
        text-decoration: none;
        border-radius: 5px;
        margin: 20px 0;
      }
      .footer {
        background: #f8f9fa;
        padding: 20px;
        text-align: center;
        font-size: 14px;
        color: #666;
      }
    </style>
  `;

  switch (type) {
    case "signup":
      return `
        ${baseStyle}
        <div class="email-container">
          <div class="header">
            <h1>Welcome to Intrvue AI!</h1>
          </div>
          <div class="content">
            <h2>Confirm your email address</h2>
            <p>Thanks for signing up! Please confirm your email address to get started with your personalized interview practice.</p>
            <a href="${data.confirmationUrl}" class="button">Confirm Email Address</a>
            <p>If the button doesn't work, copy and paste this link into your browser:</p>
            <p style="word-break: break-all; color: #666;">${data.confirmationUrl}</p>
            <p>This link will expire in 24 hours for security reasons.</p>
          </div>
          <div class="footer">
            <p>If you didn't create an account, you can safely ignore this email.</p>
            ${emailFooter()}
          </div>
        </div>
      `;

    case "magic_link":
      return `${baseStyle}<div class="email-container"><div class="header"><h1>Sign in to Intrvue AI</h1></div>
        <div class="content"><p>Use your requested sign-in link below.</p><a class="button" href="${data.confirmationUrl}">Sign in</a>
        <p>If you did not request this link, you can ignore this email.</p></div>
        <div class="footer">${emailFooter()}</div></div>`;

    case "reset":
      return `
        ${baseStyle}
        <div class="email-container">
          <div class="header">
            <h1>Reset Your Password</h1>
          </div>
          <div class="content">
            <h2>Password Reset Request</h2>
            <p>We received a request to reset your password for your Intrvue AI account.</p>
            <a href="${data.resetUrl}" class="button">Reset Password</a>
            <p>If the button doesn't work, copy and paste this link into your browser:</p>
            <p style="word-break: break-all; color: #666;">${data.resetUrl}</p>
            <p>This link will expire in 1 hour for security reasons.</p>
          </div>
          <div class="footer">
            <p>If you didn't request a password reset, you can safely ignore this email.</p>
            ${emailFooter()}
          </div>
        </div>
      `;

    default:
      return `
        ${baseStyle}
        <div class="email-container">
          <div class="header">
            <h1>Intrvue AI</h1>
          </div>
          <div class="content">
            <p>You have received this email from Intrvue AI.</p>
          </div>
          <div class="footer">
            ${emailFooter()}
          </div>
        </div>
      `;
  }
};

const getSubject = (type: string) => {
  switch (type) {
    case "signup":
      return "Welcome to Intrvue AI - Confirm your email";
    case "reset":
      return "Reset your Intrvue AI password";
    case "magic_link":
      return "Your Intrvue AI login link";
    default:
      return "Intrvue AI Notification";
  }
};

const handler = async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin") || "*";
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: { ...corsHeaders, "Access-Control-Allow-Origin": origin },
    });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders,
        "Access-Control-Allow-Origin": origin,
      },
    });
  }

  const requestId = req.headers.get("x-request-id");
  let userId: string | null = null;

  try {
    // Require auth; only allow sending to the authenticated user
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace("Bearer ", "");
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data: userData, error: userErr } =
      await supabase.auth.getUser(token);
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
          "Access-Control-Allow-Origin": origin,
        },
      });
    }
    userId = userData.user.id;

    const { email, type, confirmationUrl, resetUrl, from }: AuthEmailRequest =
      await req.json();

    if (
      typeof email !== "string" ||
      !email ||
      !["signup", "reset", "magic_link"].includes(type)
    ) {
      return new Response(
        JSON.stringify({ error: "Missing required fields: email, type" }),
        {
          status: 400,
          headers: {
            "Content-Type": "application/json",
            ...corsHeaders,
            "Access-Control-Allow-Origin": origin,
          },
        },
      );
    }

    if (email.toLowerCase() !== userData.user.email?.toLowerCase()) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
          "Access-Control-Allow-Origin": origin,
        },
      });
    }

    const link = type === "reset" ? resetUrl : confirmationUrl;
    let parsedLink: URL;
    try {
      parsedLink = new URL(link || "");
    } catch {
      return new Response(
        JSON.stringify({ error: "A valid authentication link is required" }),
        { status: 400, headers: corsHeaders },
      );
    }
    if (!["https:", "http:"].includes(parsedLink.protocol))
      return new Response(
        JSON.stringify({ error: "Invalid authentication link" }),
        { status: 400, headers: corsHeaders },
      );
    const html = getEmailTemplate(type, {
      confirmationUrl: escapeHtml(confirmationUrl),
      resetUrl: escapeHtml(resetUrl),
    });
    const subject = getSubject(type);

    const emailResponse = await resend.emails.send({
      from:
        Deno.env.get("EMAIL_FROM") || from || "Intrvue AI <noreply@intrvue.ai>",
      to: [email],
      subject,
      html,
    });

    if (emailResponse.error) {
      // Record a useful provider diagnosis without storing API keys or email contents.
      const detail = emailResponse.error.message || '';
      const reason = /api.?key|credential|unauthoriz/i.test(detail) ? 'invalid_credentials'
        : /domain|verif/i.test(detail) ? 'sender_domain_unverified'
        : /quota|rate|limit/i.test(detail) ? 'provider_limit' : 'provider_rejected';
      await logAppEvent('edge:send-auth-email', {
        level: 'error', eventType: 'email_provider_rejected',
        message: reason, userId, requestId,
        metadata: { provider: 'resend', providerCode: emailResponse.error.name },
      }).catch(() => {});
      return new Response(
        JSON.stringify({ error: "Email provider rejected the request" }),
        { status: 502, headers: corsHeaders },
      );
    }

    return new Response(JSON.stringify(emailResponse), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders,
        "Access-Control-Allow-Origin": origin,
      },
    });
  } catch (error: any) {
    console.error("Error sending auth email:", error);
    logAppEvent("edge:send-auth-email", {
      level: "error",
      eventType: "unhandled_exception",
      message: error?.message || String(error),
      userId,
      requestId,
      metadata: { stack: error?.stack },
    }).catch(() => {});
    return new Response(JSON.stringify({ error: "Unable to send email" }), {
      status: 500,
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders,
        "Access-Control-Allow-Origin": origin,
      },
    });
  }
};

serve(withJson(handler));
