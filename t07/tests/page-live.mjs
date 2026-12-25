import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const base="http://127.0.0.1:8787";
const email="step5-"+randomBytes(8).toString("hex")+"@example.invalid";
const password=randomBytes(24).toString("hex");
async function request(path, {method="GET",cookie,body,status,location,marker}={}){
  const headers={Origin:base,...(cookie?{Cookie:cookie}:{}),...(body?{"Content-Type":"application/json"}:{})};
  const r=await fetch(base+path,{method,headers,redirect:"manual",...(body?{body:JSON.stringify(body)}:{})});
  assert.equal(r.status,status,method+" "+path);
  assert.equal(r.headers.get("cache-control"),"no-store");
  if(location)assert.equal(r.headers.get("location"),location);
  if(marker)assert.ok((await r.text()).includes(marker),"expected page marker "+path);
  console.log(method+" "+path+" -> "+r.status+(location?" Location: "+location:""));
  return r;
}
function getCookie(r){
  const c=r.headers.getSetCookie().find(x=>x.startsWith("better-auth.session_token="));
  assert.ok(c&&/;\s*HttpOnly/i.test(c));
  return c.split(";")[0];
}
try {
  await request("/",{status:200,marker:'id="authForm"'});
  for(const p of ["/diary","/diary.html","/diary-preview.html","/diary/"])
    await request(p,{status:302,location:"/"});
  await request("/assets/diary-preview.html",{status:404});
  await request("/api/state",{status:401});
  const signup=await request("/api/auth/sign-up/email",{method:"POST",status:200,body:{name:"Step5 Test",email,password}});
  const first=getCookie(signup);
  await request("/diary",{cookie:first,status:200,marker:'id="auth-toolbar"'});
  await request("/api/state",{cookie:first,status:200});
  await request("/api/auth/sign-out",{method:"POST",cookie:first,status:200,body:{}});
  await request("/diary",{cookie:first,status:302,location:"/"});
  const login=await request("/api/auth/sign-in/email",{method:"POST",status:200,body:{email,password}});
  const cookie=getCookie(login);
  await request("/",{cookie,status:302,location:"/diary"});
  await request("/diary",{cookie,status:200,marker:'id="auth-toolbar"'});
  await request("/api/auth/get-session",{cookie,status:200});
  await request("/api/auth/sign-out",{method:"POST",cookie,status:200,body:{}});
  await request("/diary-preview.html",{cookie,status:302,location:"/"});
  await request("/api/auth/get-session",{cookie,status:401});
  console.log("STEP 5 page access checks: PASS (credentials and cookies masked)");
}catch(e){console.error("STEP 5 FAIL:",e.message);process.exitCode=1;}
