import {deleteOwnAccount} from "./account-delete.ts";
import { diaryApi } from "./diary-api.ts";
import step4 from "./step4.ts";
import { createAuth } from "./auth.ts";
import { configuredOrigin } from "./environment.ts";

type Env = Parameters<typeof createAuth>[0] & { ASSETS: { fetch(request: Request): Promise<Response> } };
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" };
const redirect = (path: string) => new Response(null, {status:302,headers:{...headers,Location:path}});
const plain = (status: number, message: string) => new Response(message,{status,headers:{...headers,"Content-Type":"text/plain; charset=utf-8"}});
async function asset(env: Env, path:string) {
  const r = await env.ASSETS.fetch(new Request(configuredOrigin(env) + path));
  if (!r.ok) return plain(503,"Page unavailable");
  const h = new Headers(r.headers);
  for (const [k,v] of Object.entries(headers)) h.set(k,v);
  return new Response(r.body,{status:200,headers:h});
}
async function route(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    let origin:string;
    try { origin = configuredOrigin(env); } catch { return plain(503,"Configuration unavailable"); }
    if (url.origin !== origin) return plain(403,"Origin denied");
    if (env.DEPLOYMENT_MODE === "production" && request.method === "POST" && request.headers.get("Origin") === origin && ["/api/auth/sign-in/email","/api/auth/sign-up/email","/api/account/delete"].includes(url.pathname)) {
      const ip = request.headers.get("CF-Connecting-IP");
      if (!ip) return plain(503,"Authentication unavailable");
      try {
        const result = await env.AUTH_LIMITER!.limit({key:"t07-auth:"+ip});
        if (!result.success) return Response.json({code:"RATE_LIMITED"},{status:429,headers:{...headers,"Retry-After":"60"}});
      } catch { return plain(503,"Authentication unavailable"); }
    }
    if (url.pathname === "/api/health" && request.method === "GET" && !url.search) {
      return Response.json({ok:true,stage:env.DEPLOYMENT_MODE === "production" ? "T07-STEP8-PRODUCTION" : "T07-STEP7-LOCAL"},{headers});
    }
    if (url.pathname === "/api/auth/sign-out" && request.headers.has("X-Morgan-User")) {
      try {
        const session=await createAuth(env).api.getSession({headers:request.headers});
        if (!session?.user?.id || request.headers.get("X-Morgan-User") !== session.user.id)
          return Response.json({code:"SESSION_CHANGED"},{status:409,headers});
      } catch { return Response.json({code:"AUTHENTICATION_UNAVAILABLE"},{status:503,headers}); }
    }
    if (url.pathname === "/api/account/delete") { try { return await deleteOwnAccount(request,env,origin); } catch { return Response.json({code:"ACCOUNT_DELETE_FAILED"},{status:500,headers}); } }
    if (url.pathname.startsWith("/api/auth/") || url.pathname === "/api/health") return step4.fetch(request,env);
    if (url.pathname.startsWith("/api/")) {
      const reply=(status:number,code:string)=>Response.json({code},{status,headers});
      try {
        const session=await createAuth(env).api.getSession({headers:request.headers});
        if(!session?.user?.id) return reply(401,"UNAUTHENTICATED");
        const expectedUser=request.headers.get("X-Morgan-User");
        if(expectedUser!==null && expectedUser!==session.user.id) return reply(409,"SESSION_CHANGED");
        return diaryApi(request,env.DB,session.user.id);
      } catch { return reply(503,"AUTHENTICATION_UNAVAILABLE"); }
    }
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
export default {
  async fetch(request:Request,env:Env):Promise<Response> {
    let r:Response;
    try { r=await route(request,env); } catch { r=plain(500,"Request failed"); }
    if (env.DEPLOYMENT_MODE !== "production") return r;
    const h=new Headers(r.headers);
    for (const [k,v] of Object.entries(headers)) h.set(k,v);
    h.set("Strict-Transport-Security","max-age=31536000");
    h.set("Permissions-Policy","camera=(), microphone=(), geolocation=()");
    return new Response(r.body,{status:r.status,statusText:r.statusText,headers:h});
  }
};


