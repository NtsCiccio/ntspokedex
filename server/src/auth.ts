import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { addOAuthServerContext, createAuthMiddleware } from "better-auth/api";
import { bearer, genericOAuth, username } from "better-auth/plugins";
import type { ServerConfig } from "./config.js";
import type { AppDb } from "./db/client.js";
import { schema } from "./db/schema.js";
import { mapOidcProfile, validateOidcUserInfo } from "./oidc.js";

function oidcFlowContextPlugin(): BetterAuthPlugin {
  return {
    id: "oidc-flow-context",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/sign-in/social",
          handler: createAuthMiddleware(async (ctx) => {
            const headers = ctx.headers ?? ctx.request?.headers;
            const flowId = headers?.get("x-oidc-flow-id");
            if (flowId) await addOAuthServerContext({ oidcFlowId: flowId });
          }),
        },
      ],
    },
  };
}

export function createAuth(db: AppDb, config: ServerConfig) {
  const secure = config.publicUrl.startsWith("https://");
  const oidc = config.oidc;
  const issuer = oidc?.issuer.replace(/\/+$/, "");

  return betterAuth({
    secret: config.secret,
    baseURL: config.publicUrl,
    basePath: "/api/auth",
    trustedOrigins: [...config.allowedOrigins, config.publicUrl],
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    emailAndPassword: { enabled: true },
    user: {
      additionalFields: {
        role: {
          type: ["admin", "member"],
          required: false,
          defaultValue: "member",
          input: false,
        },
        disabled: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
      },
      validateUserInfo: async (data) => {
        if (data.source.method !== "oauth" || data.source.oauth?.providerId !== "oidc") {
          return;
        }
        return validateOidcUserInfo(db, {
          action: data.source.action,
          userId: typeof data.user.id === "string" ? data.user.id : undefined,
        });
      },
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["oidc"],
        requireLocalEmailVerified: true,
      },
    },
    onAPIError: oidc ? { errorURL: `${config.publicUrl}/api/v1/auth/oidc/error` } : undefined,
    plugins: [
      username({ minUsernameLength: 3, maxUsernameLength: 30 }),
      bearer(),
      ...(oidc && issuer
        ? [
            oidcFlowContextPlugin(),
            genericOAuth({
              config: [
                {
                  providerId: "oidc",
                  name: oidc.displayName,
                  discoveryUrl: `${issuer}/.well-known/openid-configuration`,
                  clientId: oidc.clientId,
                  clientSecret: oidc.clientSecret,
                  scopes: ["openid", "profile", "email"],
                  pkce: true,
                  requireIdTokenVerification: true,
                  mapProfileToUser: (profile) =>
                    mapOidcProfile(db, profile as Record<string, unknown>),
                },
              ],
            }),
          ]
        : []),
    ],
    // Account creation and sign-in are handled by /api/v1 routes so invites and disabled users are enforced.
    disabledPaths: ["/sign-up/email", "/sign-in/email", "/sign-in/username", "/sign-in/social"],
    rateLimit: { enabled: false },
    advanced: {
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure, path: "/" },
      ipAddress: { trustedProxies: config.trustedProxies },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
