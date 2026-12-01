import type { AppConfig } from "../../../framework/config.js";
import { signSessionId, verifySignedSessionId } from "../../../framework/httpCookies.js";
import type { Logger } from "../../../framework/logger.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import { sanitizeAvatarUrl, verifySignedIdToken } from "../domain/idToken.js";
import {
  computeS256CodeChallenge,
  generateCodeVerifier,
  generateRandomToken,
} from "../domain/pkce.js";
import type { AuthUser, OidcAuthPort, SupportedLocale, UserRole } from "../domain/types.js";
import type { SqliteAuthStore } from "../infrastructure/sqliteAuthStore.js";
import type { SqliteSettingsStore } from "../../setup/infrastructure/sqliteSettingsStore.js";

const SUPPORTED_LOCALES: ReadonlySet<string> = new Set(["de", "en", "zh-CN", "id"]);

export function normalizeLocale(input: string | undefined): SupportedLocale {
  if (input && SUPPORTED_LOCALES.has(input)) {
    return input as SupportedLocale;
  }
  return "en";
}

export function sanitizeReturnTo(raw: string | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/";
  }
  return raw;
}

export class OidcService {
  constructor(
    private readonly config: AppConfig,
    private readonly authStore: SqliteAuthStore,
    private readonly oidcPort: OidcAuthPort,
    private readonly logger: Logger,
    private readonly settingsStore?: SqliteSettingsStore
  ) {}

  async startLogin(input: {
    returnTo?: string | undefined;
    inviteCode?: string | undefined;
    locale?: string | undefined;
  }): Promise<Result<{ authorizationUrl: string }>> {
    try {
      const discovery = await this.oidcPort.getDiscovery();
      const state = generateRandomToken(24);
      const nonce = generateRandomToken(24);
      const codeVerifier = generateCodeVerifier();
      const codeChallenge = computeS256CodeChallenge(codeVerifier);
      const safeReturnTo = sanitizeReturnTo(input.returnTo);
      const locale = normalizeLocale(input.locale);

      this.authStore.saveOidcState({
        state,
        nonce,
        codeVerifier,
        returnTo: safeReturnTo,
        inviteCode: input.inviteCode ?? null,
        locale,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });

      const authUrl = new URL(discovery.authorization_endpoint);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("client_id", this.config.oidcClientId);
      authUrl.searchParams.set("redirect_uri", this.config.oidcRedirectUri);
      authUrl.searchParams.set("scope", this.config.oidcScopes);
      authUrl.searchParams.set("state", state);
      authUrl.searchParams.set("nonce", nonce);
      authUrl.searchParams.set("code_challenge", codeChallenge);
      authUrl.searchParams.set("code_challenge_method", "S256");

      return ok({ authorizationUrl: authUrl.toString() });
    } catch (error) {
      this.logger.error("Failed to initiate OIDC login", {
        reason: error instanceof Error ? error.message : String(error),
      });
      return err(appError("OIDC_ERROR", "auth.oidcUnavailable", "Failed to reach OwO SSO", 502));
    }
  }

  async handleCallback(input: {
    code?: string | undefined;
    state?: string | undefined;
    error?: string | undefined;
    errorDescription?: string | undefined;
  }): Promise<Result<{ signedSessionCookie: string; user: AuthUser; redirectTo: string }>> {
    if (input.error) {
      return err(
        appError(
          "OIDC_ERROR",
          "auth.ssoDenied",
          input.errorDescription ?? input.error,
          401
        )
      );
    }

    if (!input.code || !input.state) {
      return err(appError("BAD_REQUEST", "auth.missingCallbackParams", "Missing code or state", 400));
    }

    const storedState = this.authStore.consumeOidcState(input.state);
    if (!storedState) {
      return err(
        appError("OIDC_ERROR", "auth.invalidOrExpiredState", "Invalid or expired OIDC state", 401)
      );
    }

    try {
      const discovery = await this.oidcPort.getDiscovery();
      const tokens = await this.oidcPort.exchangeCode({
        tokenEndpoint: discovery.token_endpoint,
        code: input.code,
        codeVerifier: storedState.codeVerifier,
        redirectUri: this.config.oidcRedirectUri,
      });

      if (!tokens.id_token) {
        return err(appError("OIDC_ERROR", "auth.missingIdToken", "SSO response missing id_token", 401));
      }

      const jwks = await this.oidcPort.getJwks(discovery.jwks_uri);
      const idTokenRes = verifySignedIdToken({
        idToken: tokens.id_token,
        jwks,
        expectedIssuer: discovery.issuer || this.config.oidcIssuerUrl,
        expectedClientId: this.config.oidcClientId,
        expectedNonce: storedState.nonce,
      });

      if (!idTokenRes.ok) {
        return idTokenRes;
      }

      const claims = idTokenRes.data;
      let username = claims.preferred_username ?? claims.name ?? claims.sub;
      let displayName = claims.name ?? claims.preferred_username ?? username;
      let email = claims.email ?? null;
      let avatarUrl = sanitizeAvatarUrl(claims.picture);

      if (
        (!claims.preferred_username || !claims.name || !claims.picture) &&
        discovery.userinfo_endpoint &&
        tokens.access_token
      ) {
        try {
          const userInfo = await this.oidcPort.fetchUserInfo(
            discovery.userinfo_endpoint,
            tokens.access_token
          );
          username = userInfo.preferred_username ?? username;
          displayName = userInfo.name ?? userInfo.preferred_username ?? displayName;
          email = userInfo.email ?? email;
          avatarUrl = avatarUrl ?? sanitizeAvatarUrl(userInfo.picture);
        } catch (userInfoErr) {
          this.logger.warn("Optional userinfo enrichment failed, using ID token claims", {
            reason: userInfoErr instanceof Error ? userInfoErr.message : String(userInfoErr),
          });
        }
      }

      this.logger.info("SSO login profile picture", {
        provided: avatarUrl !== null,
        claimPresent: Boolean(claims.picture),
      });

      const settings = this.settingsStore?.getSettings();
      const firstUserOnlyAdmin = settings?.firstUserOnlyAdmin ?? true;
      const normalizedUsername = username.trim().toLowerCase();
      const isWhitelistedHost =
        !firstUserOnlyAdmin && this.config.hostSsoUsernames.includes(normalizedUsername);
      const isFirstUser = this.authStore.countUsers() === 0;
      const roleIfNew: UserRole = isFirstUser || isWhitelistedHost ? "host" : "guest";

      const user = this.authStore.upsertUserFromSso({
        ssoSub: claims.sub,
        username,
        displayName,
        email,
        avatarUrl,
        roleIfNewOrWhitelisted: roleIfNew,
        isWhitelistedHost,
        preferredLocale: storedState.locale,
      });

      const session = this.authStore.createSession(user.id, this.config.sessionTtlSeconds);
      const signedSessionCookie = signSessionId(session.id, this.config.sessionSecret);

      let redirectTo = storedState.returnTo;
      if (storedState.inviteCode && redirectTo === "/") {
        redirectTo = `/invite/${encodeURIComponent(storedState.inviteCode)}`;
      }

      return ok({ signedSessionCookie, user, redirectTo });
    } catch (error) {
      this.logger.error("OIDC callback failed", {
        reason: error instanceof Error ? error.message : String(error),
      });
      return err(
        appError("OIDC_ERROR", "auth.callbackFailed", "OIDC token exchange or verification failed", 401)
      );
    }
  }

  getSessionUser(signedCookieValue: string | undefined): AuthUser | null {
    const sessionId = verifySignedSessionId(signedCookieValue, this.config.sessionSecret);
    if (!sessionId) {
      return null;
    }
    return this.authStore.findValidSessionUser(sessionId);
  }

  updateLocale(userId: string, localeInput: string): Result<AuthUser> {
    if (!SUPPORTED_LOCALES.has(localeInput)) {
      return err(
        appError("VALIDATION_ERROR", "auth.unsupportedLocale", "Unsupported locale", 400)
      );
    }
    const updated = this.authStore.updatePreferredLocale(userId, localeInput as SupportedLocale);
    if (!updated) {
      return err(appError("NOT_FOUND", "auth.userNotFound", "User not found", 404));
    }
    return ok(updated);
  }

  async logout(signedCookieValue: string | undefined): Promise<{ postLogoutUrl: string }> {
    const sessionId = verifySignedSessionId(signedCookieValue, this.config.sessionSecret);
    if (sessionId) {
      this.authStore.deleteSession(sessionId);
    }
    try {
      const discovery = await this.oidcPort.getDiscovery();
      if (discovery.end_session_endpoint) {
        const url = new URL(discovery.end_session_endpoint);
        url.searchParams.set("client_id", this.config.oidcClientId);
        url.searchParams.set("post_logout_redirect_uri", this.config.oidcPostLogoutRedirectUri);
        return { postLogoutUrl: url.toString() };
      }
    } catch {
      // fall back to local app base url
    }
    return { postLogoutUrl: this.config.appBaseUrl };
  }
}
