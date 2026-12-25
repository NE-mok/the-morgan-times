import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
export async function pageSecurity(send,base){
 const secret=randomBytes(24).toString('hex');
 const email='step8-page-'+randomBytes(8).toString('hex')+'@example.invalid';
 async function call(path,status,{method='GET',cookie,body,origin=base,location,marker}={}){
  const headers={Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})};
  const r=await send(new Request(base+path,{method,headers,...(body!==undefined?{body:JSON.stringify(body)}:{})}));
  assert.equal(r.status,status,method+' '+path);assert.equal(r.headers.get('Cache-Control'),'no-store');
  assert.equal(r.headers.get('X-Frame-Options'),'DENY');assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff');
  assert.match(r.headers.get('Strict-Transport-Security')??'',/max-age=31536000/);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'),null);
  if(location)assert.equal(r.headers.get('Location'),location);
  if(marker)assert.ok((await r.text()).includes(marker));
  console.log(method+' '+path+' -> '+status);return r;
 }
 await call('/api/health',200);await call('/',200,{marker:'id="authForm"'});
 for(const path of ['/diary','/diary.html','/diary-preview.html','/diary/'])await call(path,302,{location:'/'});
 await call('/assets/diary-preview.html',404);await call('/api/state',401);await call('/api/export',401);
 await call('/api/auth/sign-up/email',403,{method:'POST',origin:'https://example.invalid',body:{name:'Denied',email,password:secret}});
 const result=await call('/api/auth/sign-up/email',200,{method:'POST',body:{name:'STEP8 Security Test',email,password:secret}});
 const c=result.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token='));assert.ok(c);assert.match(c,/;\s*Secure(?:;|$)/i);assert.match(c,/;\s*HttpOnly/i);assert.match(c,/;\s*SameSite=Lax/i);assert.doesNotMatch(c,/;\s*Domain=/i);
 const cookie=c.split(';')[0];await call('/diary',200,{cookie,marker:'id="auth-toolbar"'});await call('/',302,{cookie,location:'/diary'});await call('/api/state',200,{cookie});
 await call('/api/auth/sign-out',403,{method:'POST',origin:'https://example.invalid',body:{},cookie});await call('/api/auth/get-session',200,{cookie});
 await call('/api/auth/sign-out',200,{method:'POST',body:{},cookie});await call('/diary',302,{cookie,location:'/'});await call('/api/state',401,{cookie});
 console.log('HTTPS page access, no-store, security headers, Secure/HttpOnly/SameSite cookie, origin and session invalidation: PASS');
}
