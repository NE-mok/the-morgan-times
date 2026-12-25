import { betterAuth } from "better-auth";
import { configuredOrigin, type RuntimeEnv } from "./environment.ts";

type Env = RuntimeEnv & { DB: any; BETTER_AUTH_SECRET: string };

export function createAuth(env: Env) {
  if (!env.DB || !env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    throw new Error("Authentication configuration missing");
  }
  const base = new URL(configuredOrigin(env));
  const production = env.DEPLOYMENT_MODE === "production";
  return betterAuth({
    database: env.DB,
    baseURL: base.origin,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [base.origin],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      autoSignIn: true,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 24 * 60 * 60,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    // Edge binding limits sign-in/sign-up in production; disable instance-local duplicate limiter.
    rateLimit: { enabled: false },
    advanced: {
      ...(production ? { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } } : {}),
      useSecureCookies: production,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
    },
    logger: { disabled: true },
  });
}
