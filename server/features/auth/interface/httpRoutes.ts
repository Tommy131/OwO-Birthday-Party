import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../../../framework/config.js";
import { parseCookieHeader, serializeCookie } from "../../../framework/httpCookies.js";
import type { OidcService } from "../application/oidcService.js";
import type { AuthUser } from "../domain/types.js";

declare module "fastify" {
  interface FastifyRequest {
    authUser?: AuthUser | null;
  }
}

export interface AuthMiddleware {
  requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void>;
  requireHost(request: FastifyRequest, reply: FastifyReply): Promise<void>;
  resolveUserFromCookieHeader(cookieHeader: string | undefined): AuthUser | null;
}

const localeSchema = z.object({
  locale: z.enum(["de", "en", "zh-CN", "id"]),
});

export function createAuthMiddleware(config: AppConfig, oidcService: OidcService): AuthMiddleware {
  const resolveUserFromCookieHeader = (cookieHeader: string | undefined): AuthUser | null => {
    const cookies = parseCookieHeader(cookieHeader);
    return oidcService.getSessionUser(cookies[config.sessionCookieName]);
  };

  const requireAuth = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const user = resolveUserFromCookieHeader(request.headers.cookie);
    if (!user) {
      await reply.code(401).send({
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          messageKey: "auth.unauthorized",
          message: "Authentication required via OwO SSO",
        },
      });
      return;
    }
    request.authUser = user;
  };

  const requireHost = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    await requireAuth(request, reply);
    if (reply.sent) {
      return;
    }
    if (request.authUser?.role !== "host") {
      await reply.code(403).send({
        ok: false,
        error: {
          code: "FORBIDDEN",
          messageKey: "auth.hostRequired",
          message: "Host permission required",
        },
      });
    }
  };

  return { requireAuth, requireHost, resolveUserFromCookieHeader };
}

export function registerAuthRoutes(
  app: FastifyInstance,
  config: AppConfig,
  oidcService: OidcService,
  auth: AuthMiddleware,
  onSignedOut: (userId: string) => void = () => undefined
): void {
  const isSecureCookie =
    config.nodeEnv === "production" || config.appBaseUrl.startsWith("https://");

  app.get("/api/auth/login", async (request, reply) => {
    const query = request.query as {
      returnTo?: string;
      invite?: string;
      lang?: string;
    };
    const result = await oidcService.startLogin({
      returnTo: query.returnTo,
      inviteCode: query.invite,
      locale: query.lang,
    });
    if (!result.ok) {
      return reply.code(result.error.statusCode).send({ ok: false, error: result.error });
    }
    return reply.redirect(result.data.authorizationUrl);
  });

  const callbackHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as {
      code?: string;
      state?: string;
      error?: string;
      error_description?: string;
    };
    const result = await oidcService.handleCallback({
      code: query.code,
      state: query.state,
      error: query.error,
      errorDescription: query.error_description,
    });
    if (!result.ok) {
      // A person arriving from the SSO redirect gets the app with a notice, not raw JSON.
      if (request.headers.accept?.includes("text/html")) {
        return reply.redirect(
          `${config.appBaseUrl}/?authError=${encodeURIComponent(result.error.messageKey)}`
        );
      }
      return reply.code(result.error.statusCode).send({ ok: false, error: result.error });
    }
    reply.header(
      "Set-Cookie",
      serializeCookie(config.sessionCookieName, result.data.signedSessionCookie, {
        maxAgeSeconds: config.sessionTtlSeconds,
        httpOnly: true,
        sameSite: "Lax",
        secure: isSecureCookie,
        path: "/",
      })
    );
    const target = `${config.appBaseUrl}${result.data.redirectTo}`;
    return reply.redirect(target);
  };

  // Match registered sso.owoserver.com Redirect URI (/oidc/callback) and standard alias
  app.get("/oidc/callback", callbackHandler);
  app.get("/api/auth/callback", callbackHandler);

  app.get("/api/auth/me", async (request, reply) => {
    const user = auth.resolveUserFromCookieHeader(request.headers.cookie);
    if (!user) {
      return reply.code(200).send({ ok: true, data: { authenticated: false, user: null } });
    }
    return reply.code(200).send({ ok: true, data: { authenticated: true, user } });
  });

  app.patch(
    "/api/auth/me/locale",
    { preHandler: auth.requireAuth },
    async (request, reply) => {
      const parsed = localeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            messageKey: "auth.unsupportedLocale",
            message: "Invalid locale",
          },
        });
      }
      const res = oidcService.updateLocale(request.authUser!.id, parsed.data.locale);
      if (!res.ok) {
        return reply.code(res.error.statusCode).send({ ok: false, error: res.error });
      }
      return reply.code(200).send({ ok: true, data: { user: res.data } });
    }
  );

  app.post("/api/auth/logout", async (request, reply) => {
    const cookies = parseCookieHeader(request.headers.cookie);
    const signedOut = auth.resolveUserFromCookieHeader(request.headers.cookie);
    const { postLogoutUrl } = await oidcService.logout(cookies[config.sessionCookieName]);
    // Open tabs of this user must not keep counting as present in a game.
    if (signedOut) onSignedOut(signedOut.id);
    reply.header(
      "Set-Cookie",
      serializeCookie(config.sessionCookieName, "", {
        maxAgeSeconds: 0,
        httpOnly: true,
        sameSite: "Lax",
        secure: isSecureCookie,
        path: "/",
      })
    );
    return reply.code(200).send({ ok: true, data: { postLogoutUrl } });
  });

  app.get("/signed-out", async (_request, reply) => {
    return reply.redirect(`${config.appBaseUrl}/`);
  });
}
