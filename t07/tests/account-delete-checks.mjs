import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
export async function accountDeleteChecks(send,base,{inspect,forceFailure}={}){
 const tag=randomBytes(8).toString('hex'),password=randomBytes(24).toString('hex');
 let count=0;
 async function call(method,path,expected,{cookie,owner,body,origin=base}={}){
  const h={Origin:origin,...(cookie?{Cookie:cookie}:{}),...(owner?{'X-Morgan-User':owner}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})};
  const r=await send(new Request(base+path,{method,headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})}));
  assert.equal(r.status,expected,method+' '+path);assert.equal(r.headers.get('cache-control'),'no-store');
  const raw=await r.text();assert.ok(!raw.includes(password));count++; console.log(`${method} ${path} -> ${expected}`);return {data:JSON.parse(raw),r};
 }
 const getCookie=r=>r.headers.getSetCookie().find(c=>c.startsWith((base.startsWith('https:')?'__Secure-':'')+'better-auth.session_token=')).split(';')[0];
 const signup=async label=>{const email=`delete-${tag}-${label}@example.invalid`;const {data,r}=await call('POST','/api/auth/sign-up/email',200,{body:{name:'Delete test '+label,email,password}});return {owner:data.user.id,cookie:getCookie(r),email}};
 const A=await signup('a'),B=await signup('b');
 const loginA=await call('POST','/api/auth/sign-in/email',200,{body:{email:A.email,password}}),cookie2=getCookie(loginA.r);
 const plan={title:'Disposable plan',start_date:'2026-12-26',end_date:'2026-12-30',priority:2,success_criteria:'Test only',estimated_minutes:60};
 const data=async(method,path,status,u,body)=>(await call(method,path,status,{...u,body})).data;
 async function seed(u){
  const p=await data('POST','/api/plans',201,u,plan);
  await data('PATCH','/api/plans/'+p.id,200,u,{...plan,title:'Revised test plan'});
  const t=await data('POST','/api/todos',201,u,{plan_id:p.id,title:'Task',priority:2,estimated_minutes:30});
  await data('POST','/api/executions',201,u,{todo_id:t.id,started_at:'2026-12-26T10:00',ended_at:'2026-12-26T10:30',blocked_reason:''});
  const c=await data('POST',`/api/todos/${t.id}/complete`,201,u,{idempotency_key:randomBytes(12).toString('hex'),expected_completion_no:0});
  await data('POST',`/api/todos/${t.id}/reopen`,200,u,{completion_id:c.completion.id});
  await data('DELETE',`/api/todos/${t.id}`,200,u);
  const review=await data('PUT','/api/reviews',200,u,{plan_id:p.id,improvement:'Test improvement'});
  await data('POST','/api/plans',201,u,{...plan,title:'Next plan',source_review_id:review.id});
  return p.id;
 }
 const pa=await seed(A),pb=await seed(B);
 const state=async u=>{const s=await data('GET','/api/state',200,u);delete s.exported_at;return s};
 const beforeA=await state(A),beforeB=await state(B),counts=Object.fromEntries(['plans','plan_versions','todos','executions','completions','reviews'].map(k=>[k,beforeA[k].length]));
 assert.deepEqual(counts,{plans:2,plan_versions:3,todos:1,executions:1,completions:1,reviews:1});
 const deletion={password,confirmation:'DELETE'},path='/api/account/delete';
 await call('POST',path,401,{body:deletion});
 await call('POST',path,403,{...A,origin:'https://example.invalid',body:deletion});
 await call('POST',path,409,{...A,owner:B.owner,body:deletion});
 await call('POST',path,400,{...A,body:{...deletion,user_id:B.owner}});
 await call('POST',path,400,{...A,body:{...deletion,confirmation:'NO'}});
 await call('POST',path,403,{...A,body:{...deletion,password:password+'x'}});
 assert.deepEqual(await state(A),beforeA);assert.deepEqual(await state(B),beforeB);
 if(forceFailure){await forceFailure(true);try{await call('POST',path,500,{...A,body:deletion});assert.deepEqual(await state(A),beforeA);assert.deepEqual(await state(B),beforeB);}finally{await forceFailure(false)}console.log('Injected late FK/trigger failure: full rollback PASS');}
 const removed=await call('POST',path,200,{...A,body:deletion});assert.equal(removed.data.success,true);assert.ok(removed.r.headers.getSetCookie().some(x=>x.includes('Max-Age=0')&&x.includes('session_token=')));
 await call('GET','/api/state',401,A);await call('GET','/api/state',401,{...A,cookie:cookie2});await call('GET','/api/auth/get-session',401,A);await call('GET','/api/export',401,A);
 await call('POST','/api/auth/sign-in/email',401,{body:{email:A.email,password}});
 await call('POST',path,401,{...A,body:deletion});
 assert.deepEqual(await state(B),beforeB);await data('GET','/api/plans/'+pa,404,B);await data('GET','/api/plans/'+pb,200,B);
 if(inspect)await inspect(A,B,beforeA);
 console.log('Deleted disposable A records: '+JSON.stringify(counts));console.log('Old sessions, login, export, cross-account isolation and unchanged B: PASS');
 // B is a test account created by this run, not a pre-existing account.
 await call('POST',path,200,{...B,body:deletion});await call('GET','/api/state',401,B);
 console.log(`STEP 10 account deletion checks: PASS (${count} HTTP assertions; credentials masked; disposable A/B only)`);
}
