import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import worker from "../src/index.ts";

function adapter(sqlite) {
  return {
    prepare(sql) {
      return {
        bind(...args) { this.args=args; return this; },
        args: [],
        execute() {
          const s=sqlite.prepare(sql);
          return {results:s.all(...this.args)};
        },
        async all(){return this.execute();},
        async first(){return this.execute().results[0]??null;}
      };
    },
    async batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const r=statements.map(x=>x.execute());
        sqlite.exec("COMMIT"); return r;
      } catch(e) { sqlite.exec("ROLLBACK"); throw e; }
    }
  };
}
const schema=readFileSync(new URL("../migrations/0001_initial.sql",import.meta.url),"utf8");
const plan={title:"Study plan",start_date:"2026-12-01",end_date:"2026-12-31",priority:3,success_criteria:"Complete five tasks",estimated_minutes:300};
const todo={title:"Read",due_date:"2000-01-01",priority:2,tag:"study",estimated_minutes:30};
function setup(sqlite) {
  const env={DB:adapter(sqlite),ALLOWED_ORIGINS:"https://ne-mok.github.io"};
  return async (method,path,body,status=200,headers={})=>{
    const req=new Request("https://test.invalid"+path,{method,headers:{...(body===undefined?{}:{"content-type":"application/json"}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const result=await worker.fetch(req,env);
    const data=result.status===204?null:await result.json();
    assert.equal(result.status,status,method+" "+path+" "+JSON.stringify(data));
    return {data,headers:result.headers};
  };
}
test("execution reassignment preserves ID rules, data and counters atomically",async()=>{
  const db=new DatabaseSync(":memory:",{enableForeignKeyConstraints:true});
  try{
    db.exec(schema); const call=setup(db);
    await call("POST","/api/plans",plan,201);
    await call("POST","/api/plans",plan,201);
    for(const plan_id of ["PLN-1","PLN-1","PLN-1","PLN-2"])await call("POST","/api/todos",{...todo,plan_id},201);
    const f={started_at:"2026-12-20T10:00",ended_at:"2026-12-20T10:25",blocked_reason:"Waiting"};
    const old=(await call("POST","/api/executions",{...f,todo_id:"TDO-1.1"},201)).data;
    await call("POST","/api/executions",{...f,blocked_reason:"",todo_id:"TDO-1.2"},201);
    await call("DELETE","/api/todos/TDO-1.3");
    const url="/api/executions/EXE-1.1.1/reassign";
    await call("PATCH",url,{...f,todo_id:"TDO-2.1"},400);
    await call("PATCH",url,{...f,todo_id:"TDO-1.3"},404);
    await call("PATCH",url,{...f,todo_id:"TDO-1.9"},404);
    await call("PATCH",url,{...f,todo_id:"TDO-1.2",ended_at:f.started_at},400);
    assert.equal((await call("GET","/api/todos/TDO-1.2")).data.last_execution_no,1);
    db.exec("CREATE TRIGGER reject_move BEFORE UPDATE ON executions WHEN NEW.todo_id<>OLD.todo_id BEGIN SELECT RAISE(ABORT,'test rollback'); END;");
    await call("PATCH",url,{...f,todo_id:"TDO-1.2"},500);
    assert.equal((await call("GET","/api/todos/TDO-1.2")).data.last_execution_no,1);
    assert.equal((await call("GET","/api/executions/EXE-1.1.1")).data.id,old.id);
    db.exec("DROP TRIGGER reject_move;");
    const moved=(await call("PATCH",url,{...f,todo_id:"TDO-1.2"})).data;
    assert.equal(moved.id,"EXE-1.2.2");assert.equal(moved.created_at,old.created_at);assert.equal(moved.actual_minutes,25);
    await call("PATCH",url,{...f,todo_id:"TDO-1.2"},404);
    assert.equal((await call("GET","/api/todos/TDO-1.1")).data.last_execution_no,1);
    assert.equal((await call("GET","/api/todos/TDO-1.2")).data.last_execution_no,2);
    assert.equal((await call("GET","/api/executions?todo_id=TDO-1.1")).data.length,0);
    const same=(await call("PATCH","/api/executions/EXE-1.2.2",{...f,ended_at:"2026-12-20T10:30"})).data;
    assert.equal(same.id,moved.id);assert.equal(same.actual_minutes,30);
    const summary=(await call("GET","/api/plans/PLN-1/summary")).data;
    assert.equal(summary.minutes.actual,55);assert.deepEqual(summary.evidence.blocked.map(t=>t.id),["TDO-1.2"]);
    assert.equal((await call("POST","/api/executions",{...f,todo_id:"TDO-1.1"},201)).data.id,"EXE-1.1.2");
    const back=(await call("PATCH","/api/executions/EXE-1.2.2/reassign",{...f,todo_id:"TDO-1.1"})).data;
    assert.equal(back.id,"EXE-1.1.3");assert.equal((await call("GET","/api/todos/TDO-1.2")).data.last_execution_no,2);
    const exported=(await call("GET","/api/export")).data;
    assert.equal(exported.executions.length,3);assert.equal(exported.completions.length,0);
  }finally{db.close()}
});
test("schema, CRUD, version history, executions, completion replay, summary, export and persistence",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"morgan-api-")),file=join(dir,"db.sqlite");
  let db=new DatabaseSync(file,{enableForeignKeyConstraints:true});
  try {
    db.exec(schema);
    let call=setup(db);
    assert.equal((await call("GET","/api/health")).data.table_count,7);
    const p=(await call("POST","/api/plans",plan,201)).data;
    assert.equal(p.id,"PLN-1");
    const empty=(await call("GET","/api/plans/PLN-1/summary")).data;
    assert.deepEqual(empty.counts,{planned:0,completed:0,overdue:0,blocked:0});
    assert.deepEqual(empty.minutes,{estimated:0,actual:0,difference:0});
    await call("POST","/api/plans",{...plan,start_date:"2026-02-30"},400);
    await call("PATCH","/api/plans/PLN-1",{...plan,title:"Edited"});
    const versions=(await call("GET","/api/plans/PLN-1/versions")).data;
    assert.deepEqual(versions.map(x=>[x.id,x.title]),[["VER-1.1","Study plan"],["VER-1.2","Edited"]]);
    for(let i=0;i<5;i++){
      const t=(await call("POST","/api/todos",{...todo,plan_id:p.id,title:"Read "+i},201)).data;
      assert.equal(t.id,"TDO-1."+(i+1));
    }
    const literal="<script>alert(1)</script>";
    await call("PATCH","/api/todos/TDO-1.2",{...todo,title:literal,priority:3,estimated_minutes:45});
    assert.equal((await call("GET","/api/todos?plan_id=PLN-1&q=script")).data[0].title,literal);
    assert.equal((await call("GET","/api/todos?plan_id=PLN-1&sort=priority")).data[0].id,"TDO-1.2");
    assert.deepEqual((await call("GET","/api/todos?plan_id=PLN-1&priority=2&sort=due")).data.map(x=>x.id),["TDO-1.1","TDO-1.3","TDO-1.4","TDO-1.5"]);
    const ex={todo_id:"TDO-1.1",started_at:"2026-12-20T10:00",ended_at:"2026-12-20T10:25",blocked_reason:"Waiting"};
    for(let i=1;i<=3;i++){
      const row=(await call("POST","/api/executions",ex,201)).data;
      assert.equal(row.id,"EXE-1.1."+i);assert.equal(row.started_at,"2026-12-20T01:00:00.000Z");
    }
    await call("PATCH","/api/executions/EXE-1.1.3",{...ex,ended_at:"2026-12-20T10:30"});
    await call("POST","/api/executions",{...ex,actual_minutes:999},400);
    await call("POST","/api/executions",{...ex,started_at:"2026-02-30T10:00"},400);
    assert.equal((await call("GET","/api/todos/TDO-1.1")).data.estimated_minutes,30);
    const complete=(k,expected,status)=>call("POST","/api/todos/TDO-1.1/complete",{idempotency_key:k,expected_completion_no:expected},status);
    const first=(await complete("k1",0,201)).data;
    assert.equal(first.completion.id,"CMP-1.1.1");
    assert.equal((await complete("k1",0,200)).data.created,false);
    assert.equal((await complete("k2",0,200)).data.created,false);
    let s=(await call("GET","/api/plans/PLN-1/summary")).data;
    assert.deepEqual(s.counts,{planned:5,completed:1,overdue:4,blocked:1});
    assert.deepEqual(s.minutes,{estimated:165,actual:80,difference:-85});
    assert.equal(s.evidence.actual.length,3);
    assert.equal(s.evidence.blocked.length,1);
    await call("POST","/api/todos/TDO-1.1/reopen",{completion_id:"CMP-1.1.1"});
    assert.equal((await complete("k1",0,200)).data.todo.status,"open");
    await complete("k2",0,409);
    await complete("k3",1,201);
    await call("POST","/api/todos/TDO-1.1/reopen",{completion_id:"CMP-1.1.1"});
    assert.equal((await call("GET","/api/todos/TDO-1.1")).data.status,"done");
    await call("POST","/api/todos/TDO-1.2/complete",{idempotency_key:"k3",expected_completion_no:0},409);
    await call("DELETE","/api/todos/TDO-1.5");
    await call("GET","/api/todos/TDO-1.5",undefined,404);
    assert.equal((await call("POST","/api/todos",{...todo,plan_id:p.id},201)).data.id,"TDO-1.6");
    await call("PUT","/api/reviews",{plan_id:p.id,improvement:"Allow buffer"});
    await call("PUT","/api/reviews",{plan_id:p.id,improvement:"Start earlier"});
    const next=(await call("POST","/api/plans",{...plan,source_review_id:"REV-1"},201)).data;
    assert.equal(next.id,"PLN-2");assert.equal(next.carried_improvement,"Start earlier");
    await call("PUT","/api/reviews",{plan_id:p.id,improvement:"Different later"});
    assert.equal((await call("GET","/api/plans/PLN-2")).data.carried_improvement,"Start earlier");
    const before=(await call("GET","/api/export")).data;
    assert.equal(before.completions.length,2);assert.equal(before.reviews.length,1);
    assert.equal(before.todos.length,6);assert.equal(before.executions.length,3);
    assert.ok(before.todos.find(t=>t.id==="TDO-1.5").deleted_at);
    db.close();db=new DatabaseSync(file,{enableForeignKeyConstraints:true}); call=setup(db);
    const after=(await call("GET","/api/state")).data;
    for(const k of ["plans","plan_versions","todos","executions","completions","reviews"]) assert.deepEqual(after[k],before[k]);
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length,0);
    const cors=await call("OPTIONS","/api/todos",undefined,204,{Origin:"https://ne-mok.github.io"});
    assert.equal(cors.headers.get("Access-Control-Allow-Origin"),"https://ne-mok.github.io");
    await call("GET","/api/state",undefined,403,{Origin:"https://other.invalid"});
    await call("POST","/api/todos",{...todo,plan_id:"PLN-999"},404);
    await call("POST","/api/plans",{...plan,priority:4},400);
  } finally {db.close();rmSync(dir,{recursive:true,force:true});}
});
test("atomic rollback of counter if insertion fails and health missing table",async()=>{
  const db=new DatabaseSync(":memory:",{enableForeignKeyConstraints:true});
  try {
    let call=setup(db);
    await call("GET","/api/health",undefined,503);
    db.exec(schema);
    db.exec("CREATE TRIGGER test_failure BEFORE INSERT ON plans BEGIN SELECT RAISE(ABORT,'test fail'); END;");
    await call("POST","/api/plans",plan,500);
    assert.equal(db.prepare("SELECT last_value FROM id_sequences").get().last_value,0);
    db.exec("DROP TRIGGER test_failure");
    assert.equal((await call("POST","/api/plans",plan,201)).data.id,"PLN-1");
  }finally{db.close();}
});
