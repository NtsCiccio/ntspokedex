import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, username } from "better-auth/plugins";
import type { ServerConfig } from "./config.js";
import type { AppDb } from "./db/client.js";
import { schema } from "./db/schema.js";

export function createAuth(db: AppDb, config: ServerConfig) {
  const secure = config.publicUrl.startsWith("https://");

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
    },
    // The database holds plain session tokens: requiring the signature makes those read from a
    // backup useless without the server secret.
    plugins: [
      username({ minUsernameLength: 3, maxUsernameLength: 30 }),
      bearer({ requireSignature: true }),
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
