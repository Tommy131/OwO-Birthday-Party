import type { AppConfig } from "../../../framework/config.js";
import type {
  OidcAuthPort,
  OidcDiscoveryDoc,
  OidcJwk,
  OidcTokenResponse,
  OidcUserInfo,
} from "../domain/types.js";

export class OidcHttpClient implements OidcAuthPort {
  private cachedDiscovery: { doc: OidcDiscoveryDoc; expiresAtMs: number } | null = null;
  private cachedJwks: Map<string, { keys: OidcJwk[]; expiresAtMs: number }> = new Map();

  constructor(private readonly config: AppConfig) {}

  async getDiscovery(): Promise<OidcDiscoveryDoc> {
    const now = Date.now();
    if (this.cachedDiscovery && this.cachedDiscovery.expiresAtMs > now) {
      return this.cachedDiscovery.doc;
    }

    const url = `${this.config.oidcIssuerUrl}/.well-known/openid-configuration`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      throw new Error(`OIDC discovery failed with HTTP ${res.status}`);
    }
    const doc = (await res.json()) as OidcDiscoveryDoc;
    this.cachedDiscovery = { doc, expiresAtMs: now + 5 * 60 * 1000 };
    return doc;
  }

  async getJwks(jwksUri: string): Promise<OidcJwk[]> {
    const now = Date.now();
    const cached = this.cachedJwks.get(jwksUri);
    if (cached && cached.expiresAtMs > now) {
      return cached.keys;
    }

    const res = await fetch(jwksUri, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      throw new Error(`OIDC JWKS fetch failed with HTTP ${res.status}`);
    }
    const body = (await res.json()) as { keys?: OidcJwk[] };
    const keys = Array.isArray(body.keys) ? body.keys : [];
    this.cachedJwks.set(jwksUri, { keys, expiresAtMs: now + 5 * 60 * 1000 });
    return keys;
  }

  async exchangeCode(params: {
    tokenEndpoint: string;
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<OidcTokenResponse> {
    const form = new URLSearchParams({
      grant_type: "authorization_code",
      code: params.code,
      redirect_uri: params.redirectUri,
      code_verifier: params.codeVerifier,
      client_id: this.config.oidcClientId,
    });

    const headers: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    };

    if (
      this.config.oidcClientSecret &&
      !this.config.oidcClientSecret.startsWith("replace_")
    ) {
      const basic = Buffer.from(
        `${this.config.oidcClientId}:${this.config.oidcClientSecret}`,
        "utf8"
      ).toString("base64");
      headers.Authorization = `Basic ${basic}`;
    }

    const res = await fetch(params.tokenEndpoint, {
      method: "POST",
      headers,
      body: form.toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`OIDC token exchange failed with HTTP ${res.status}`);
    }
    return (await res.json()) as OidcTokenResponse;
  }

  async fetchUserInfo(userinfoEndpoint: string, accessToken: string): Promise<OidcUserInfo> {
    const res = await fetch(userinfoEndpoint, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`OIDC userinfo failed with HTTP ${res.status}`);
    }
    return (await res.json()) as OidcUserInfo;
  }
}
