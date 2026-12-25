import {createAuth} from "./auth.ts";

type Env = Parameters<typeof createAuth>[0];
const response = (status:number, code:string, extra:HeadersInit={}) => Response.json({code},{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...extra}});
export async function deleteOwnAccount(request:Request, env:Env, origin:string):Promise<Response> {
  if(request.method!=="POST") return response(405,"METHOD_NOT_ALLOWED");
  if(new URL(request.url).search) return response(400,"QUERY_NOT_ALLOWED");
  if(request.headers.get("Origin")!==origin) return response(403,"ORIGIN_DENIED");
  if(!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) return response(415,"JSON_REQUIRED");
  const auth=createAuth(env);
  const session=await auth.api.getSession({headers:request.headers});
  if(!session?.user?.id || !session.session?.id) return response(401,"UNAUTHENTICATED");
  const owner=session.user.id;
  if(request.headers.get("X-Morgan-User")!==owner) return response(409,"SESSION_CHANGED");
  let body:any;try{body=await request.json()}catch{return response(400,"INVALID_JSON")}
  if(!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).some(k=>!["password","confirmation"].includes(k)) || body.confirmation!=="DELETE" || typeof body.password!=="string" || body.password.length<12 || body.password.length>128) return response(400,"INVALID_CONFIRMATION");
  const verified=await auth.api.verifyPassword({headers:request.headers,body:{password:body.password},asResponse:true});
  if(!verified.ok) return response(verified.status===401?401:verified.status===400?403:503,verified.status===401?"UNAUTHENTICATED":verified.status===400?"INVALID_CREDENTIALS":"AUTHENTICATION_UNAVAILABLE");
  const data=await verified.json(); if(data.status!==true) return response(403,"INVALID_CREDENTIALS");
  // The FK-constrained trigger removes the diary graph in this single atomic DELETE.
  // The current session must still exist; never select an account using client input.
  const deleted=await env.DB.prepare('DELETE FROM "user" WHERE id=? AND EXISTS (SELECT 1 FROM "session" WHERE id=? AND userId=?) RETURNING id').bind(owner,session.session.id,owner).first();
  if(!deleted) return response(401,"UNAUTHENTICATED");
  const h=new Headers({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
  const secure=env.DEPLOYMENT_MODE==="production";
  for(const cookie of ["session_token","session_data","dont_remember"]) h.append("Set-Cookie",`${secure?"__Secure-":""}better-auth.${cookie}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secure?"; Secure":""}`);
  return Response.json({success:true},{status:200,headers:h});
}
