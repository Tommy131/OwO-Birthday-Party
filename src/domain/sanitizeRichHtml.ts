const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "ul",
  "ol",
  "li",
  "blockquote",
  "h3",
  "h4",
]);

const STRIP_BLOCK_RE =
  /<\s*(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const STRIP_SELF_CLOSING_DANGEROUS_RE =
  /<\s*(script|style|iframe|object|embed|svg|img|video|audio|link|meta|base|form|input|button)\b[^>]*\/?>/gi;
const TAG_RE = /<\/?\s*([a-zA-Z0-9-]+)(?:\s[^>]*)?\s*\/?>/g;

export function sanitizeRichHtml(rawHtml: string, maxLength = 4000): string {
  if (!rawHtml || typeof rawHtml !== "string") {
    return "";
  }

  let cleaned = rawHtml
    .split("\0")
    .join("")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(STRIP_BLOCK_RE, "")
    .replace(STRIP_SELF_CLOSING_DANGEROUS_RE, "");

  cleaned = cleaned.replace(TAG_RE, (fullMatch, rawTag: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      return "";
    }
    const isClosing = fullMatch.startsWith("</");
    if (tag === "br") {
      return isClosing ? "" : "<br />";
    }
    // Strip ALL attributes (style, onclick, onerror, href, etc.)
    return isClosing ? `</${tag}>` : `<${tag}>`;
  });

  cleaned = cleaned.trim();
  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength);
  }
  return cleaned;
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|blockquote|h3|h4)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .trim();
}
