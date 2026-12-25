import { createAuth } from "./auth.ts";
import { configuredOrigin } from "./environment.ts";
type Env = Parameters<typeof createAuth>[0];

const routes = new Map([
  ["/api/auth/sign-up/email", "POST"],
  ["/api/auth/sign-in/email", "POST"],
  ["/api/auth/sign-out", "POST"],
  ["/api/auth/get-session", "GET"],
]);
function response(status: number, body: unknown, upstream?: Response) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  const source: any = upstream?.headers;
  const cookies = source ? (typeof source.getSetCookie === "function" ? source.getSetCookie() : source.getAll("Set-Cookie")) : [];
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
}
function publicUser(user: any) {
  return { id: user.id, name: user.name, email: user.email };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try { if (url.origin !== configuredOrigin(env)) return response(403, { code: "ORIGIN_DENIED" }); } catch { return response(503, { code: "AUTHENTICATION_UNAVAILABLE" }); }
    if (url.search) return response(400, { code: "QUERY_NOT_ALLOWED" });
    if (url.pathname === "/api/health" && request.method === "GET")
      return response(200, { ok: true, stage: "T07-STEP4-LOCAL" });
    try {
      const auth = createAuth(env);
      const method = routes.get(url.pathname);
      if (method) {
        if (request.method !== method) return response(405, { code: "METHOD_NOT_ALLOWED" });
        if (method === "POST") {
          if (request.headers.get("Origin") !== url.origin)
            return response(403, { code: "ORIGIN_DENIED" });
          if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))
            return response(415, { code: "JSON_REQUIRED" });
          // Only pass whitelisted fields; no callback URLs, extra account IDs or bearer tokens.
          let input: any;
          try { input = await request.json(); } catch { return response(400, { code: "INVALID_JSON" }); }
          if (!input || typeof input !== "object" || Array.isArray(input))
            return response(400, { code: "INVALID_JSON" });
          const body = url.pathname.endsWith("sign-out") ? {} :
            url.pathname.endsWith("sign-up/email") ? { name: input.name, email: input.email, password: input.password } :
            { email: input.email, password: input.password, rememberMe: true };
          if (!url.pathname.endsWith("sign-out") &&
            (typeof input.email !== "string" || typeof input.password !== "string" ||
              input.password.length > 128 || input.email.length > 254))
            return response(400, { code: "INVALID_INPUT" });
          const headers = new Headers(request.headers);
          headers.delete("content-length");
          request = new Request(request.url, { method: "POST", headers, body: JSON.stringify(body) });
        }
        const result = await auth.handler(request);
        if (!result.ok) {
          if (result.status >= 500) return response(500, { code: "AUTH_INTERNAL_ERROR" });
          if (url.pathname.endsWith("sign-in/email") && result.status === 401)
            return response(401, { code: "INVALID_CREDENTIALS", message: "Invalid email or password." });
          if (url.pathname.endsWith("sign-up/email") && result.status === 422)
            return response(422, { code: "SIGN_UP_REJECTED", message: "Unable to create account." });
          return response(result.status, { code: "AUTH_REQUEST_REJECTED" });
        }
        const data: any = await result.json();
        if (url.pathname.endsWith("get-session")) {
          if (!data?.user || !data?.session) return response(401, { code: "UNAUTHENTICATED" }, result);
          return response(200, { user: publicUser(data.user), session: { expiresAt: data.session.expiresAt } }, result);
        }
        if (url.pathname.endsWith("sign-out"))
          return response(200, { success: true }, result);
        if (!data?.user) return response(500, { code: "AUTH_INTERNAL_ERROR" });
        return response(200, { user: publicUser(data.user) }, result);
      }
      if (url.pathname.startsWith("/api/auth/"))
        return response(404, { code: "NOT_FOUND" });
      if (url.pathname.startsWith("/api/")) {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return response(401, { code: "UNAUTHENTICATED" });
        return response(503, { code: "DIARY_LOCKED_UNTIL_AUTHORIZATION" });
      }
      return response(404, { code: "NOT_FOUND" });
    } catch {
      return response(500, { code: "AUTH_INTERNAL_ERROR" });
    }
  },
};

