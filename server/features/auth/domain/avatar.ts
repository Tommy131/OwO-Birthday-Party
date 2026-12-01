/**
 * SSO profile pictures. The provider's `picture` claim points at `/assets/avatars/<id>` on its
 * public host, but that path answers with the provider's web app, and the working image URL
 * (`/bff/assets/avatars/<id>`) forbids being embedded by other sites. So pictures that live on the
 * SSO host are fetched by this server and served from our own origin; any other https picture is
 * used as it is.
 */
const SSO_ASSET_PATH =
  /^\/(?:bff\/)?assets\/avatars\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** The URL this server fetches for an avatar stored on the SSO host, or `null` for any other URL. */
export function upstreamAvatarUrl(raw: string | null, issuerOrigin: string | null): string | null {
  if (!raw || !issuerOrigin) return null;
  try {
    const url = new URL(raw);
    const match = SSO_ASSET_PATH.exec(url.pathname);
    if (url.origin !== issuerOrigin || !match) return null;
    return `${issuerOrigin}/bff/assets/avatars/${match[1]!.toLowerCase()}`;
  } catch {
    return null;
  }
}

/** What the browser should load for a member: our proxy, the picture's own address, or nothing. */
export function publicAvatarUrl(
  userId: string,
  raw: string | null,
  version: string,
  issuerOrigin: string | null
): string | null {
  if (!raw) return null;
  if (upstreamAvatarUrl(raw, issuerOrigin)) {
    return `/api/avatars/${encodeURIComponent(userId)}?v=${encodeURIComponent(version)}`;
  }
  return raw;
}

export function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
