/**
 * Vercel Routing Middleware: per-domain and per-referral-link previews.
 *
 * intrvue.ai and mmipractice.co.uk are the same Vite SPA, served from one static index.html whose
 * title and preview (og/twitter) tags describe intrvue.ai (11+). Link scrapers (WhatsApp, iMessage,
 * Slack, LinkedIn, X) fetch the raw HTML and never run JavaScript, so the client-side hostname swap
 * at the bottom of index.html (which real browsers do run) never reaches them — every shared link,
 * on either domain, previewed as "intrvue.ai — practise the 11+ interview out loud".
 *
 * This rewrites the tags at the edge, before they leave Vercel, for:
 *   - any request to mmipractice.co.uk (so it previews as MMI Practice, not intrvue.ai), and
 *   - any /r/:code referral link on EITHER domain (so a shared link previews as an invitation,
 *     correctly branded for whichever product that domain is — referralUrl() in
 *     src/lib/creatorProgramme.ts already sends medicine codes to mmipractice.co.uk and 11+ codes
 *     to intrvue.ai, so the host alone tells us which).
 *
 * An earlier attempt at this (infra/cloudflare/link-previews.js) needs the domain's DNS to be
 * proxied through Cloudflare, which these domains are not (they point straight at Vercel) — hence
 * it was never actually wired up. This does the same rewrite using Vercel's own edge, so it ships
 * on a normal git push with everything else, no separate dashboard step required.
 */

type Site = {
  siteName: string;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  invite: string;
};

const SITES: Record<"medicine" | "school", Site> = {
  medicine: {
    siteName: "MMI Practice",
    title: "MMI Practice — practise your MMI before it counts",
    description:
      "Live Medicine MMI stations with Clara, an AI interviewer, and written feedback grounded in what you said.",
    image: "https://mmipractice.co.uk/og/mmi-practice.png",
    imageAlt: "MMI Practice: practise your MMI before it counts, with Clara the AI interviewer",
    invite: "You're invited to MMI Practice — first purchase discount inside",
  },
  school: {
    siteName: "intrvue.ai",
    title: "intrvue.ai — practise the 11+ interview out loud",
    description:
      "Spoken mock interviews with Clara, an AI interviewer, and feedback written for parents. For UK independent and grammar school 11+ interviews.",
    image: "https://intrvue.ai/og/intrvue-11plus.png",
    imageAlt: "intrvue.ai: the 11+ interview, rehearsed out loud, with Clara the AI interviewer",
    invite: "You're invited to intrvue.ai — first purchase discount inside",
  },
};

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Replace the content value of the one meta tag matched by `selector`, if present. */
function setMetaContent(html: string, selector: RegExp, content: string): string {
  const found = html.match(selector);
  if (!found) return html;
  const tag = found[0];
  const updated = tag.replace(/content=(["'])[^"']*\1/i, `content="${escapeAttr(content)}"`);
  return html.replace(tag, updated);
}

export const config = {
  // Only the two shapes that ever need their preview tags rewritten: the bare domain root (for
  // mmipractice.co.uk) and a /r/:code referral link (on either domain). Every other route — the
  // dashboard, auth, assets, everything else — never reaches this function at all, so normal app
  // traffic has zero added latency or load from this file.
  matcher: ["/", "/r/:code"],
};

export default async function middleware(request: Request) {
  const url = new URL(request.url);
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const medicine = host === "mmipractice.co.uk" || host === "mmi.localhost";
  const referral = /^\/r\/[a-z0-9-]{3,24}\/?$/i.test(url.pathname);
  const isRoot = url.pathname === "/" || url.pathname === "";
  // Only the domain root and /r/:code need rewriting — every other route resolves to the same SPA
  // shell either way, so touching it too would add an unnecessary extra fetch to every page view
  // for no visible benefit (a deep link like /dashboard is never what gets shared for a preview).
  if (!((medicine && isRoot) || referral)) return; // intrvue.ai's own index.html already describes itself

  const origin = await fetch(new URL("/index.html", url));
  if (!origin.ok) return;
  const site = SITES[medicine ? "medicine" : "school"];
  const title = referral ? site.invite : site.title;

  let html = await origin.text();
  html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeAttr(title)}</title>`);
  html = setMetaContent(html, /<meta[^>]*\bname=["']description["'][^>]*>/i, site.description);
  html = setMetaContent(html, /<meta[^>]*\bproperty=["']og:site_name["'][^>]*>/i, site.siteName);
  html = setMetaContent(html, /<meta[^>]*\bproperty=["']og:title["'][^>]*>/i, title);
  html = setMetaContent(html, /<meta[^>]*\bproperty=["']og:description["'][^>]*>/i, site.description);
  html = setMetaContent(html, /<meta[^>]*\bproperty=["']og:image["'][^>]*>/i, site.image);
  html = setMetaContent(html, /<meta[^>]*\bproperty=["']og:image:alt["'][^>]*>/i, site.imageAlt);
  html = setMetaContent(html, /<meta[^>]*\bname=["']twitter:title["'][^>]*>/i, title);
  html = setMetaContent(html, /<meta[^>]*\bname=["']twitter:description["'][^>]*>/i, site.description);
  html = setMetaContent(html, /<meta[^>]*\bname=["']twitter:image["'][^>]*>/i, site.image);

  return new Response(html, {
    status: origin.status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
