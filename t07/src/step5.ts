import step4 from "./step4.ts";
import { createAuth } from "./auth.ts";

type Env = Parameters<typeof createAuth>[0] & { ASSETS: { fetch(request: Request): Promise<Response> } };
const local = "http://127.0.0.1:8787";
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" };
const redirect = (path: string) => new Response(null, {status:302,headers:{...headers,Location:path}});
const plain = (status: number, message: string) => new Response(message,{status,headers:{...headers,"Content-Type":"text/plain; charset=utf-8"}});
async function asset(env: Env, path:string) {
  const r = await env.ASSETS.fetch(new Request(local + path));
  if (!r.ok) return plain(503,"Page unavailable");
  const h = new Headers(r.headers);
  for (const [k,v] of Object.entries(headers)) h.set(k,v);
  return new Response(r.body,{status:200,headers:h});
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.origin !== local) return plain(403,"Local only");
    if (url.pathname.startsWith("/api/")) return step4.fetch(request,env);
    if (!["GET","HEAD"].includes(request.method)) return plain(405,"Method not allowed");
    // All pages and asset aliases pass through this allowlist; no public static fallback.
    const publicPage = ["/","/login","/login.html","/index.html"].includes(url.pathname);
    const diaryPage = ["/diary","/diary.html","/diary-preview.html","/diary/"].includes(url.pathname);
    if (!publicPage && !diaryPage) return plain(404,"Not found");
    try {
      const session = await createAuth(env).api.getSession({headers:request.headers});
      if (diaryPage && !session) return redirect("/");
      if (publicPage && session) return redirect("/diary");
      return asset(env,diaryPage?"/diary-preview.html":"/login.html");
    } catch {
      return plain(503,"Authentication unavailable. Try again.");
    }
  }
};
