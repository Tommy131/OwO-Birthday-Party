/**
 * The few lines a link preview (WhatsApp, Telegram, iMessage, Slack…) shows for an invitation.
 * Crawlers do not run scripts, so the server writes these into the page head. Only what an
 * anonymous visitor may see goes in: title, the host's note, date and city — never the address.
 */
import type { SupportedLocale } from "../../auth/domain/types.js";
import { pickLocalizedText, type PublicInvitationView } from "./invitation.js";

/** The hosts live in Germany; the preview shows the date there (no clock time, to stay safe). */
const PARTY_TIME_ZONE = "Europe/Berlin";

const OG_LOCALE: Record<SupportedLocale, string> = {
  en: "en_US",
  de: "de_DE",
  "zh-CN": "zh_CN",
  id: "id_ID",
};

const escapeAttr = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

/** The text of the host's (already sanitized) rich note, on one line. */
export function plainText(html: string): string {
  return html
    .replace(/<\/(p|li|h[1-6]|blockquote|div)>|<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function describeInvitation(
  view: PublicInvitationView,
  locale: SupportedLocale
): { title: string; description: string } {
  const title = pickLocalizedText(view.eventTitle, locale);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "full",
    timeZone: PARTY_TIME_ZONE,
  }).format(new Date(view.eventTimeUtc));
  const facts = [`🗓 ${date}`, view.locationCity ? `📍 ${view.locationCity}` : ""]
    .filter(Boolean)
    .join(" · ");
  const note = truncate(plainText(view.customNoteHtml), 110);
  return { title: truncate(title, 90), description: `${facts}\n${note}`.trim() };
}

export function renderShareHead(
  view: PublicInvitationView,
  locale: SupportedLocale,
  baseUrl: string
): string {
  const { title, description } = describeInvitation(view, locale);
  const origin = baseUrl.replace(/\/+$/, "");
  const url = `${origin}/invite/${view.code}`;
  const image = `${origin}/og-invite.jpg`;
  const tags: Array<[string, string, string]> = [
    ["property", "og:type", "website"],
    ["property", "og:site_name", "OwO Birthday Party"],
    ["property", "og:title", title],
    ["property", "og:description", description],
    ["property", "og:url", locale === "en" ? url : `${url}?lang=${locale}`],
    ["property", "og:locale", OG_LOCALE[locale]],
    ["property", "og:image", image],
    ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"],
    ["property", "og:image:alt", title],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", title],
    ["name", "twitter:description", description],
    ["name", "twitter:image", image],
    ["name", "description", description],
  ];
  return [
    `<title>${escapeAttr(title)}</title>`,
    ...tags.map(([kind, key, value]) => `<meta ${kind}="${key}" content="${escapeAttr(value)}" />`),
  ].join("\n    ");
}

/** Replaces the generic title and adds the preview tags; leaves the page alone if it has no head. */
export function injectShareHead(html: string, head: string): string {
  if (!html.includes("</head>")) return html;
  return html.replace(/<title>[^<]*<\/title>\s*/i, "").replace("</head>", `    ${head}\n  </head>`);
}

/** Preview language: an explicit `?lang=`, else the crawler's Accept-Language, else English. */
export function previewLocale(
  lang: string | undefined,
  acceptLanguage: string | undefined
): SupportedLocale {
  const known: SupportedLocale[] = ["en", "de", "zh-CN", "id"];
  if (lang && (known as string[]).includes(lang)) return lang as SupportedLocale;
  for (const part of (acceptLanguage ?? "").split(",")) {
    const tag = part.split(";")[0]?.trim().toLowerCase() ?? "";
    if (tag.startsWith("de")) return "de";
    if (tag.startsWith("zh")) return "zh-CN";
    if (tag === "id" || tag.startsWith("id-")) return "id";
    if (tag.startsWith("en")) return "en";
  }
  return "en";
}
