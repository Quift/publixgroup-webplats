// Sends first-time visitors of "/" to their language root (/sv/, /da/, /no/, /fi/, /de/).
//
// Replaces the old netlify.toml `Language` redirects, which never fired: without
// `force = true` Netlify skips a redirect when a file exists at the path (/ → index.html),
// Norwegian browsers send nb/nn rather than no, and the condition ignores q-ordering.
//
// Rules:
//  - An explicit choice wins: the language switcher (site/js/lang.js) sets the nf_lang cookie.
//  - Otherwise the visitor's first supported Accept-Language entry, by q-value, decides.
//    English (or nothing supported) → stay on the English root.
//  - Navigation from within the site (logo, menu) is never redirected: someone reading the
//    English pages must be able to reach the English homepage.
//  - No Accept-Language header (Googlebot and most crawlers) → English, so x-default stays crawlable.
import type { Config, Context } from "https://edge.netlify.com";

const MAP: Record<string, string> = {
  sv: "sv", da: "da", no: "no", nb: "no", nn: "no", fi: "fi", de: "de", en: "en",
};

export function pickLang(acceptLanguage: string): string | null {
  const entries = acceptLanguage
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map(p => p.trim()).find(p => p.startsWith("q="));
      return { base: tag.trim().toLowerCase().split("-")[0], q: q ? parseFloat(q.slice(2)) : 1, i };
    })
    .filter(e => e.base && e.q > 0 && !Number.isNaN(e.q))
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const e of entries) if (MAP[e.base]) return MAP[e.base];
  return null;
}

export function cookieLang(cookieHeader: string): string | null {
  const m = /(?:^|;\s*)nf_lang=([^;]+)/.exec(cookieHeader);
  return m ? MAP[decodeURIComponent(m[1]).toLowerCase()] ?? null : null;
}

export default (request: Request, context: Context) => {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  if (/\btext\/markdown\b/i.test(request.headers.get("accept") ?? "")) return; // AI agents → markdown.ts

  const referer = request.headers.get("referer") ?? "";
  if (referer.startsWith(new URL(request.url).origin + "/")) return; // internal navigation

  const lang =
    cookieLang(request.headers.get("cookie") ?? "") ??
    pickLang(request.headers.get("accept-language") ?? "");
  if (!lang || lang === "en") return; // fall through to the English page

  const url = new URL(request.url);
  return new Response(null, {
    status: 302,
    headers: {
      location: `/${lang}/${url.search}`,
      "cache-control": "private, no-store",
      vary: "Accept-Language, Cookie",
    },
  });
};

// onError bypass: if this function fails, show the English page instead of an error
export const config: Config = { path: "/", onError: "bypass" };
