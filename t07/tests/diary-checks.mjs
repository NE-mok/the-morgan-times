import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import vm from "node:vm";
import assert from "node:assert/strict";
export async function diaryChecks(send,base="http://127.0.0.1:8787"){
 const password=randomBytes(24).toString("hex");
 const tag=randomBytes(8).toString("hex");
 async function signup(name){
  const r=await send(new Request(base+"/api/auth/sign-up/email",{method:"POST",headers:{Origin:base,"Content-Type":"application/json"},body:JSON.stringify({name,email:"step7-"+tag+"-"+name+"@example.invalid",password})}));
  assert.equal(r.status,200);const d=await r.json();
  const cookie=r.headers.getSetCookie().find(x=>x.startsWith((base.startsWith("https:")?"__Secure-":"")+"better-auth.session_token=")).split(";")[0];
  return {id:d.user.id,cookie};
 }
 const A=await signup("A"), B=await signup("B");
 let cookie=A.cookie, owner=A.id, invalid=false;
 const stub={style:{},classList:{add(){},remove(){},toggle(){}},addEventListener(){},querySelector(){return this},querySelectorAll(){return []},append(){},focus(){},dataset:{},textContent:""};
 const html=readFileSync(new URL("../assets/diary-preview.html",import.meta.url),"utf8").replace(/\r\n/g,"\n");
 // Exercise the real page shell with DOM stubs, including initial loading and a changed identity.
 const shell=html.slice(html.indexOf("<script>\n(()=>{\n const name=document.getElementById")+8,html.indexOf("</script>",html.indexOf("id=\"auth-toolbar\""))).replace(/\r\n/g,"\n");
 assert.ok(shell.includes("window.morganDataReady"));
 let hidden=true, redirected=0, session=A.id;
 const events={}, docEvents={};
 const parts={};
 const shellCtx={document:{visibilityState:"visible",documentElement:{classList:{add(){hidden=true},remove(){hidden=false}}},getElementById(id){return parts[id]??=( {textContent:"",disabled:true,addEventListener(){}} )},addEventListener(ev,fn){docEvents[ev]=fn}},location:{replace(){redirected++}},addEventListener(ev,fn){events[ev]=fn},setInterval(){},fetch:async()=>Response.json({user:{id:session,name:"Test"}})};
 shellCtx.window=shellCtx;vm.runInNewContext(shell,shellCtx);
 assert.equal(await shellCtx.morganAuthReady,true);assert.equal(hidden,true);
 shellCtx.morganDataReady();assert.equal(hidden,false);
 session=B.id;await events.focus();assert.equal(hidden,true);assert.equal(redirected,1);assert.equal(shellCtx.morganAuthUser(),null);
 console.log("Page shell waits for data and hides stale identity on focus: PASS");
 const source=html.slice(html.lastIndexOf("<script>(()=>")+8,html.lastIndexOf("</script>")).replace(/\r\n/g,"\n").replace("tp();\n})();","globalThis.test={pdsSync,Pv,Sr,Dv,Xl,jl,pdsApi,pdsWrite,dn,ui,Hi,ln,un,ps,cn,gp,_p,ec,bp,Tp,Sp,pdsRow,Ne,di,get state(){return gt},set metric(v){Ne.metric=v}};})();");
 assert.ok(source.includes("globalThis.test="));
 function boot(){
  invalid=false;
  const context={console,URL,URLSearchParams,Date,Intl,Math,JSON,Map,Set,Array,Object,Promise,Error,AbortController,crypto,TextEncoder,TextDecoder,Blob,performance,structuredClone,document:{body:stub,querySelector:()=>stub,addEventListener(){},createElement:()=>stub},matchMedia:()=>({matches:true}),addEventListener(){},setTimeout:(cb,ms)=>ms===0?0:setTimeout(cb,ms),clearTimeout,morganAuthUser:()=>invalid?null:owner,morganAuthInvalid:()=>{invalid=true},fetch:(url,init)=>{const headers=new Headers(init.headers);headers.set("Origin",base);headers.set("Cookie",cookie);return send(new Request(new URL(url,base),{...init,headers}))}};
  context.window=context;context.self=context;
  const ctx=vm.createContext(context);vm.runInContext(source,ctx,{timeout:10000});return ctx.test;
 }
 let a=boot();await a.pdsSync();assert.equal(a.state.plans.length,0);
 a.Pv.date("2026-12-21");assert.match(a.gp(),/name="startDate" required value="2026-12-21"/);
 const plan={title:"Step7 A "+tag,startDate:"2026-12-01",endDate:"2026-12-31",priority:"3",estimatedMinutes:"60",successCriteria:"Criterion"};
 await a.Dv.newPlan(plan);const id=a.ui().id;
 assert.equal(a.ui().title,plan.title);assert.equal(a.ui().startDate,plan.startDate);
 await a.Dv.editPlan({...plan,title:"Updated "+tag});assert.equal(a.cn(id).length,2);
 const literal="<script>window.__injected=1</script>";
 await a.Dv.todo({title:literal,dueDate:"2026-12-20",priority:"2",tag:"#study",estimatedMinutes:"30"});
 const t=a.Hi()[0].id;assert.ok(a.ec().includes("&lt;script&gt;"));assert.ok(!a.ec().includes(literal));
 await a.Xl(t);assert.equal(a.un().done.length,1);
 await a.jl(t);assert.equal(a.un().done.length,0);
 await a.Xl(t);assert.equal(a.state.completions.length,2);
 await a.Dv.exec({todoId:t,startedAt:"2026-12-21T10:00",endedAt:"2026-12-21T10:25",blockedReason:"Waiting"});
 const e=a.ln()[0].id;assert.equal(a.un().act,25);
 await a.Dv.todo({title:"Destination",dueDate:"2026-12-20",priority:"2",tag:"study",estimatedMinutes:"30"});
 const t2=a.Hi().find(x=>x.title==="Destination").id;
 a.Ne.editExec=e;
 assert.ok(a.Sp().includes('<option value="'+t+'" selected>'));
 await a.Dv.exec({todoId:t2,startedAt:"2026-12-21T10:00",endedAt:"2026-12-21T10:30",blockedReason:"Waiting"});
 assert.equal(a.ln().length,1);assert.equal(a.ln()[0].todoId,t2);assert.equal(a.un().act,30);
 await a.Dv.review({improvement:"Start earlier"});assert.equal(a.ps().improvement,"Start earlier");
 await a.Dv.nextPlan({...plan,title:"Next "+tag});const next=a.ui().id;assert.equal(a.ui().carriedImprovement,"Start earlier");
 const exported=JSON.parse(await a.dn());assert.equal(exported.plans.length,2);assert.equal(exported.executions[0].started_at,"2026-12-21T01:00:00.000Z");
 a=boot();await a.pdsSync();assert.equal(a.ui().id,next);assert.equal(a.state.plans.length,2);assert.equal(a.state.todos[0].title,literal);
 await a.pdsWrite("/todos/"+t,"DELETE");assert.ok(a.state.todos[0].deletedAt);
 console.log("Diary frontend handlers, calendar, versions, todos, completion/reopen, execution/reassign, review, next plan, export, reload: PASS");
 // A tab with stale A identity but B session must not read or write as B.
 cookie=B.cookie;
 await assert.rejects(a.pdsApi("/state"),{status:401});assert.equal(invalid,true);
 invalid=false;
 await assert.rejects(a.pdsApi("/plans","POST",{title:"Stale write",start_date:"2026-12-01",end_date:"2026-12-31",priority:1,success_criteria:"x",estimated_minutes:30}),{status:401});
 assert.equal(invalid,true);
 owner=B.id;let b=boot();await b.pdsSync();assert.equal(b.state.plans.length,0);
 await b.Dv.newPlan({...plan,title:"B "+tag});assert.equal(b.state.plans.length,1);
 assert.equal(JSON.parse(await b.dn()).plans[0].title,"B "+tag);
 cookie=A.cookie;owner=A.id;a=boot();await a.pdsSync();assert.equal(a.state.plans.length,2);
 assert.ok(!a.state.plans.some(p=>p.title==="B "+tag));
 const r=await send(new Request(base+"/api/auth/sign-out",{method:"POST",headers:{Origin:base,Cookie:B.cookie,"Content-Type":"application/json","X-Morgan-User":A.id},body:"{}"}));assert.equal(r.status,409);
 const good=await send(new Request(base+"/api/auth/get-session",{headers:{Cookie:B.cookie}}));assert.equal(good.status,200);
 await send(new Request(base+"/api/auth/sign-out",{method:"POST",headers:{Origin:base,Cookie:A.cookie,"Content-Type":"application/json","X-Morgan-User":A.id},body:"{}"}));
 await assert.rejects(a.pdsApi("/state"),{status:401});assert.equal(invalid,true);
 console.log("Account switch, stale-tab read/write/logout rejection, independent export, sign-out: PASS");
 console.log("STEP 7 diary integration checks: PASS (credentials and cookies masked)");
}
