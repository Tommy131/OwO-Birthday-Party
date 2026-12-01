export type SupportedLocale = "de" | "en" | "zh-CN" | "id";
export type UserRole = "host" | "guest";

export interface AuthUser {
  id: string;
  ssoSub: string;
  username: string;
  displayName: string;
  email: string | null;
  /** Profile picture from the SSO provider; `null` when it sent none. */
  avatarUrl: string | null;
  role: UserRole;
  preferredLocale: SupportedLocale;
  createdAt: string;
  updatedAt: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  expiresAt: string;
  createdAt: string;
}

export interface OidcStateRecord {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  inviteCode: string | null;
  locale: SupportedLocale;
  expiresAt: string;
}

export interface OidcDiscoveryDoc {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string | undefined;
  jwks_uri: string;
  end_session_endpoint?: string | undefined;
}

export interface OidcJwk {
  kty: string;
  kid?: string | undefined;
  use?: string | undefined;
  alg?: string | undefined;
  n?: string | undefined;
  e?: string | undefined;
  crv?: string | undefined;
  x?: string | undefined;
  y?: string | undefined;
}

export interface OidcTokenResponse {
  access_token: string;
  id_token?: string | undefined;
  token_type?: string | undefined;
  expires_in?: number | undefined;
}

export interface OidcUserInfo {
  sub: string;
  preferred_username?: string | undefined;
  name?: string | undefined;
  email?: string | undefined;
  picture?: string | undefined;
}

export interface OidcAuthPort {
  getDiscovery(): Promise<OidcDiscoveryDoc>;
  getJwks(jwksUri: string): Promise<OidcJwk[]>;
  exchangeCode(params: {
    tokenEndpoint: string;
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<OidcTokenResponse>;
  fetchUserInfo(userinfoEndpoint: string, accessToken: string): Promise<OidcUserInfo>;
}
