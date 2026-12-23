/** The Morgan Times API v1. All writes use bound SQL; D1 batches are atomic. */
type Value = string | number | null;
type Row = Record<string, any>;
interface Statement {
  bind(...values: Value[]): Statement;
  all(): Promise<{results: Row[]}>;
  first(): Promise<Row | null>;
}
interface Database {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<{results: Row[]}[]>;
}
interface Env { DB: Database; ALLOWED_ORIGINS?: string }
class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message); this.status = status; this.code = code;
  }
}
const bad = (message: string): never => { throw new ApiError(400, "INVALID_INPUT", message); };
const missing = (): never => { throw new ApiError(404, "NOT_FOUND", "Record not found."); };
const conflict = (message: string): never => { throw new ApiError(409, "CONFLICT", message); };
const now = () => new Date().toISOString();
const todaySeoul = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const stmt = (db: Database, sql: string, ...v: Value[]) => db.prepare(sql).bind(...v);
const rows = async (db: Database, sql: string, ...v: Value[]) => (await stmt(db,sql,...v).all()).results;
const one = async (db: Database, sql: string, ...v: Value[]) => stmt(db,sql,...v).first();
const required = async (db: Database, sql: string, ...v: Value[]) => (await one(db,sql,...v)) ?? missing();
const batch = (db: Database, ...s: Statement[]) => db.batch(s);
const str = (v: unknown, field: string, max: number, empty = false) => {
  if (typeof v !== "string") return bad(field + " must be a string.");
  const t = v.trim();
  if ((!empty && !t) || [...t].length > max || t.includes("\u0000")) return bad(field + " has invalid length.");
  return t;
};
const integer = (v: unknown, field: string, min = 0, max = 10000000) => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) return bad(field + " must be an integer in range.");
  return v;
};
const date = (v: unknown, field: string) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return bad(field + " must be YYYY-MM-DD.");
  const d = new Date(v + "T00:00:00.000Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10) !== v) return bad(field + " is not a valid date.");
  return v;
};
const minute = (v: unknown, field: string) => {
  if (typeof v !== "string") return bad(field + " is required.");
  const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v);
  if (!local && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/.test(v)) return bad(field + " must be a Seoul local minute or UTC ISO minute.");
  const d = new Date(local ? v + ":00+09:00" : v);
  if (!Number.isFinite(d.getTime())) return bad(field + " is invalid.");
  const iso = d.toISOString();
  if ((local ? new Date(+d + 9*3600000).toISOString().slice(0,16) : iso) !== v) return bad(field + " is invalid.");
  return iso;
};
const id = (v: unknown, pattern: RegExp, field: string) => {
  if (typeof v !== "string" || !pattern.test(v) || v.length > 80) return bad(field + " is invalid.");
  return v;
};
const PLN = /^PLN-[1-9]\d*$/;
const TDO = /^TDO-[1-9]\d*\.[1-9]\d*$/;
const EXE = /^EXE-[1-9]\d*\.[1-9]\d*\.[1-9]\d*$/;
const CMP = /^CMP-[1-9]\d*\.[1-9]\d*\.[1-9]\d*$/;
const REV = /^REV-[1-9]\d*$/;
async function body(req: Request): Promise<Row> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ApiError(415,"CONTENT_TYPE","Use application/json.");
  const raw = await req.text();
  if (raw.length > 16384) throw new ApiError(413,"TOO_LARGE","Request body too large.");
  let b: unknown;
  try { b = JSON.parse(raw); } catch { return bad("Invalid JSON."); }
  if (!b || Array.isArray(b) || typeof b !== "object") return bad("Expected a JSON object.");
  return b as Row;
}
function planFields(b: Row) {
  const title = str(b.title,"title",60);
  const start = date(b.start_date,"start_date"), end = date(b.end_date,"end_date");
  if (end < start) return bad("end_date must be on or after start_date.");
  return [title,start,end,integer(b.priority,"priority",1,3),str(b.success_criteria,"success_criteria",160),integer(b.estimated_minutes,"estimated_minutes")];
}
function todoFields(b: Row) {
  return [str(b.title,"title",80), b.due_date == null || b.due_date === "" ? null : date(b.due_date,"due_date"), integer(b.priority,"priority",1,3), str(b.tag ?? "","tag",20,true),integer(b.estimated_minutes,"estimated_minutes")];
}
function executionFields(b: Row) {
  const start = minute(b.started_at,"started_at"), end = minute(b.ended_at,"ended_at");
  const actual = (+new Date(end) - +new Date(start))/60000;
  if (!Number.isSafeInteger(actual) || actual <= 0 || actual > 10000000) return bad("ended_at must be later than started_at.");
  if (b.actual_minutes !== undefined && b.actual_minutes !== actual) return bad("actual_minutes must match start/end.");
  return [start,end,actual,str(b.blocked_reason ?? "","blocked_reason",120,true)];
}
const snapshotSql = `INSERT INTO plan_versions(id,plan_id,version,title,start_date,end_date,priority,success_criteria,estimated_minutes,carried_improvement,source_review_id,saved_at)
 SELECT 'VER-'||plan_no||'.'||current_version,id,current_version,title,start_date,end_date,priority,success_criteria,estimated_minutes,carried_improvement,source_review_id,updated_at FROM plans WHERE id=?`;
const activeTodo = (db: Database, todo: string) => required(db,"SELECT * FROM todos WHERE id=? AND deleted_at IS NULL",todo);
const tableQueries = [
  ["plans","SELECT * FROM plans ORDER BY plan_no"],
  ["plan_versions","SELECT * FROM plan_versions ORDER BY plan_id,version"],
  ["todos","SELECT * FROM todos ORDER BY plan_id,todo_no"],
  ["executions","SELECT * FROM executions ORDER BY todo_id,execution_no"],
  ["completions","SELECT * FROM completions ORDER BY todo_id,completion_no"],
  ["reviews","SELECT * FROM reviews ORDER BY plan_id"]
] as const;
async function state(db: Database) {
  const result = await db.batch(tableQueries.map(([,sql])=>stmt(db,sql)));
  return Object.fromEntries(tableQueries.map(([key],i)=>[key,result[i].results]));
}
async function summary(db: Database, plan: string) {
  const q = await batch(db,
    stmt(db,"SELECT * FROM plans WHERE id=?",plan),
    stmt(db,"SELECT * FROM todos WHERE plan_id=? AND deleted_at IS NULL ORDER BY todo_no",plan),
    stmt(db,"SELECT e.* FROM executions e JOIN todos t ON t.id=e.todo_id WHERE t.plan_id=? AND t.deleted_at IS NULL ORDER BY t.todo_no,e.execution_no",plan),
    stmt(db,"SELECT * FROM reviews WHERE plan_id=?",plan));
  const p = q[0].results[0] ?? missing(), todos = q[1].results, executions = q[2].results;
  const today = todaySeoul(), blockedSet = new Set(executions.filter(e=>e.blocked_reason.trim()).map(e=>e.todo_id));
  const completed = todos.filter(t=>t.status==="done"), overdue = todos.filter(t=>t.status==="open" && t.due_date && t.due_date<today), blocked = todos.filter(t=>blockedSet.has(t.id));
  const estimated = todos.reduce((n,t)=>n+t.estimated_minutes,0), actual = executions.reduce((n,e)=>n+e.actual_minutes,0);
  return {plan:p, today, review:q[3].results[0]??null, counts:{planned:todos.length,completed:completed.length,overdue:overdue.length,blocked:blocked.length}, minutes:{estimated,actual,difference:actual-estimated}, evidence:{planned:todos,completed,overdue,blocked,estimated:todos,actual:executions,difference:{todos,executions},blocked_executions:executions.filter(e=>e.blocked_reason.trim())}};
}
const json = (data: unknown,status=200, extra: Record<string,string>={}) => Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...extra}});
async function route(req: Request, db: Database): Promise<Response> {
  const url = new URL(req.url), path = url.pathname.replace(/\/$/,""), parts = path.split("/"), method = req.method;
  const resource = parts[2], key = parts[3], action = parts[4];
  if (parts[1]!=="api" || parts.length>5) return missing();
  if (method==="GET" && path==="/api/health") {
    const names = (await rows(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('id_sequences','plans','plan_versions','todos','executions','completions','reviews') ORDER BY name")).map(r=>r.name);
    const sequence = names.includes("id_sequences") ? await one(db,"SELECT last_value FROM id_sequences WHERE name='plan'") : null;
    const ok = names.length===7 && !!sequence;
    return json({ok,database:ok?"connected":"schema_incomplete",schema_version:2,table_count:names.length,tables:names},ok?200:503);
  }
  if (method==="GET" && (path==="/api/state" || path==="/api/export")) {
    const data={schema_version:2,exported_at:now(),...(await state(db))};
    return json(data,200,path.endsWith("/export")?{"Content-Disposition":"attachment; filename=the-morgan-times.json"}:{});
  }
  if (resource==="plans") {
    if (!key && method==="GET") return json(await rows(db,"SELECT * FROM plans ORDER BY plan_no"));
    if (!key && method==="POST") {
      const b=await body(req), fields=planFields(b), ts=now();
      const source=b.source_review_id==null?null:id(b.source_review_id,REV,"source_review_id");
      const review=source?await required(db,"SELECT * FROM reviews WHERE id=?",source):null;
      const r=await batch(db,
        stmt(db,"UPDATE id_sequences SET last_value=last_value+1 WHERE name='plan'"),
        stmt(db,`INSERT INTO plans(id,plan_no,title,start_date,end_date,priority,success_criteria,estimated_minutes,carried_improvement,source_review_id,created_at,updated_at)
          SELECT 'PLN-'||last_value,last_value,?,?,?,?,?,?,?,?,?,? FROM id_sequences WHERE name='plan' RETURNING *`,...fields,review?.improvement??null,source,ts,ts),
        stmt(db,snapshotSql.replace("WHERE id=?","WHERE plan_no=(SELECT last_value FROM id_sequences WHERE name='plan')")));
      return json(r[1].results[0]??missing(),201);
    }
    if(key) {
      const pid=id(key,PLN,"plan id");
      if(method==="GET" && action==="summary") return json(await summary(db,pid));
      if(method==="GET" && action==="versions") { await required(db,"SELECT id FROM plans WHERE id=?",pid); return json(await rows(db,"SELECT * FROM plan_versions WHERE plan_id=? ORDER BY version",pid)); }
      if(method==="GET" && !action) return json(await required(db,"SELECT * FROM plans WHERE id=?",pid));
      if(method==="PATCH" && !action) {
        const fields=planFields(await body(req));
        const r=await batch(db,stmt(db,`UPDATE plans SET title=?,start_date=?,end_date=?,priority=?,success_criteria=?,estimated_minutes=?,current_version=current_version+1,updated_at=max(updated_at,?) WHERE id=? RETURNING *`,...fields,now(),pid),stmt(db,snapshotSql,pid));
        return json(r[0].results[0]??missing());
      }
    }
  }
  if(resource==="todos") {
    if(!key && method==="GET") {
      const plan=id(url.searchParams.get("plan_id"),PLN,"plan_id");
      const search=(url.searchParams.get("q")??"").trim().toLowerCase(), status=url.searchParams.get("status")??"all", priority=url.searchParams.get("priority")??"all", tag=url.searchParams.get("tag")??"";
      const order=url.searchParams.get("sort")??"due";
      if(!["all","open","done","overdue","blocked"].includes(status)||!["all","1","2","3"].includes(priority)||!["due","priority","created","estimated"].includes(order)) return bad("Invalid filter or sort.");
      const data=await rows(db,`SELECT t.*,EXISTS(SELECT 1 FROM executions e WHERE e.todo_id=t.id AND trim(e.blocked_reason)<>'') AS blocked FROM todos t WHERE t.plan_id=? AND t.deleted_at IS NULL ORDER BY t.todo_no`,plan);
      const list=data.filter(t=>(!search || (t.title+" "+t.tag).toLowerCase().includes(search)) && (priority==="all"||t.priority===Number(priority)) && (!tag||t.tag===tag) && (status==="all"||status===t.status||(status==="overdue"&&t.status==="open"&&t.due_date&&t.due_date<todaySeoul())||(status==="blocked"&&t.blocked===1)));
      const due=(a:Row,b:Row)=>(a.due_date??"9999-99-99").localeCompare(b.due_date??"9999-99-99");
      list.sort((a,b)=>(order==="priority"?b.priority-a.priority:order==="estimated"?b.estimated_minutes-a.estimated_minutes:order==="created"?b.todo_no-a.todo_no:due(a,b)) || a.todo_no-b.todo_no);
      return json(list);
    }
    if(!key && method==="POST") {
      const b=await body(req), plan=id(b.plan_id,PLN,"plan_id"), fields=todoFields(b),ts=now();
      const r=await batch(db,stmt(db,"UPDATE plans SET last_todo_no=last_todo_no+1 WHERE id=?",plan),
        stmt(db,`INSERT INTO todos(id,plan_id,todo_no,title,due_date,priority,tag,estimated_minutes,created_at,updated_at)
          SELECT 'TDO-'||plan_no||'.'||last_todo_no,id,last_todo_no,?,?,?,?,?,?,? FROM plans WHERE id=? RETURNING *`,...fields,ts,ts,plan));
      return json(r[1].results[0]??missing(),201);
    }
    if(key) {
      const tid=id(key,TDO,"todo id");
      if(method==="GET"&&!action) return json(await activeTodo(db,tid));
      if(method==="PATCH"&&!action) {
        const fields=todoFields(await body(req));
        return json(await one(db,"UPDATE todos SET title=?,due_date=?,priority=?,tag=?,estimated_minutes=?,updated_at=max(updated_at,?) WHERE id=? AND deleted_at IS NULL RETURNING *",...fields,now(),tid)??missing());
      }
      if(method==="DELETE"&&!action) {
        const ts=now();
        const r=await batch(db,
          stmt(db,"UPDATE completions SET canceled_at=max(completed_at,?) WHERE todo_id=? AND canceled_at IS NULL AND EXISTS(SELECT 1 FROM todos WHERE id=? AND deleted_at IS NULL)",ts,tid,tid),
          stmt(db,"UPDATE todos SET deleted_at=max(created_at,?),updated_at=max(updated_at,?),status='open' WHERE id=? AND deleted_at IS NULL RETURNING *",ts,ts,tid));
        return json(r[1].results[0]??missing());
      }
      if(method==="POST"&&action==="complete") {
        const b=await body(req), k=str(b.idempotency_key??req.headers.get("Idempotency-Key"),"idempotency_key",128), expected=integer(b.expected_completion_no,"expected_completion_no",0,Number.MAX_SAFE_INTEGER-1),ts=now();
        const r=await batch(db,
          stmt(db,`INSERT INTO completions(id,todo_id,completion_no,idempotency_key,completed_at)
            SELECT 'CMP-'||substr(id,5)||'.'||(last_completion_no+1),id,last_completion_no+1,?,?
            FROM todos WHERE id=? AND deleted_at IS NULL AND status='open' AND last_completion_no=?
            AND NOT EXISTS(SELECT 1 FROM completions WHERE idempotency_key=?)
            AND NOT EXISTS(SELECT 1 FROM completions WHERE todo_id=? AND canceled_at IS NULL) RETURNING *`,k,ts,tid,expected,k,tid),
          stmt(db,`UPDATE todos SET status='done',last_completion_no=(SELECT completion_no FROM completions WHERE idempotency_key=?),updated_at=max(updated_at,?)
            WHERE id=? AND deleted_at IS NULL AND status='open' AND EXISTS(SELECT 1 FROM completions WHERE idempotency_key=? AND todo_id=? AND canceled_at IS NULL)`,k,ts,tid,k,tid),
          stmt(db,"SELECT * FROM completions WHERE idempotency_key=?",k),
          stmt(db,"SELECT * FROM todos WHERE id=? AND deleted_at IS NULL",tid),
          stmt(db,"SELECT * FROM completions WHERE todo_id=? AND canceled_at IS NULL",tid));
        const todo=r[3].results[0]??missing(), replay=r[2].results[0], active=r[4].results[0];
        if(replay && replay.todo_id!==tid) return conflict("Idempotency key belongs to another todo.");
        if(replay) return json({todo,completion:replay,created:!!r[0].results.length},r[0].results.length?201:200);
        if(active && active.completion_no===expected+1) return json({todo,completion:active,created:false});
        return conflict("Completion state changed. Refresh before trying again.");
      }
      if(method==="POST"&&action==="reopen") {
        const b=await body(req), cid=id(b.completion_id,CMP,"completion_id"),ts=now();
        const r=await batch(db,
          stmt(db,"UPDATE completions SET canceled_at=max(completed_at,?) WHERE id=? AND todo_id=? AND canceled_at IS NULL AND EXISTS(SELECT 1 FROM todos WHERE id=? AND deleted_at IS NULL) RETURNING *",ts,cid,tid,tid),
          stmt(db,`UPDATE todos SET status='open',updated_at=max(updated_at,?) WHERE id=? AND deleted_at IS NULL AND status='done'
            AND EXISTS(SELECT 1 FROM completions WHERE id=? AND todo_id=? AND canceled_at IS NOT NULL AND completion_no=todos.last_completion_no)
            AND NOT EXISTS(SELECT 1 FROM completions WHERE todo_id=? AND canceled_at IS NULL)`,ts,tid,cid,tid,tid),
          stmt(db,"SELECT * FROM todos WHERE id=? AND deleted_at IS NULL",tid),
          stmt(db,"SELECT * FROM completions WHERE id=? AND todo_id=?",cid,tid));
        const todo=r[2].results[0]??missing(), completion=r[3].results[0]??missing();
        if(completion.canceled_at===null) return conflict("Completion state changed.");
        return json({todo,completion,changed:!!r[0].results.length});
      }
    }
  }
  if(resource==="executions") {
    if(key&&action==="reassign"&&method==="PATCH") {
      const eid=id(key,EXE,"execution id"), b=await body(req), tid=id(b.todo_id,TDO,"todo_id"), f=executionFields(b), ts=now();
      const source=await required(db,"SELECT e.*,t.plan_id FROM executions e JOIN todos t ON t.id=e.todo_id WHERE e.id=? AND t.deleted_at IS NULL",eid);
      const target=await activeTodo(db,tid);
      if(source.plan_id!==target.plan_id) return bad("Cannot move an execution to another plan.");
      if(source.todo_id===tid) return json(await one(db,`UPDATE executions SET started_at=?,ended_at=?,actual_minutes=?,blocked_reason=?,updated_at=max(updated_at,?) WHERE id=? AND EXISTS(SELECT 1 FROM todos WHERE id=executions.todo_id AND deleted_at IS NULL) RETURNING *`,...f,ts,eid)??missing());
      // Both statements use the same eligibility conditions. A D1 batch is atomic;
      // retain the source's high-water counter so that retired IDs are never reused.
      const r=await batch(db,
        stmt(db,`UPDATE todos SET last_execution_no=last_execution_no+1 WHERE id=? AND deleted_at IS NULL AND EXISTS(
          SELECT 1 FROM executions e JOIN todos s ON s.id=e.todo_id WHERE e.id=? AND s.deleted_at IS NULL AND s.plan_id=todos.plan_id AND s.id<>todos.id) RETURNING id`,tid,eid),
        stmt(db,`UPDATE executions SET id=(SELECT 'EXE-'||substr(id,5)||'.'||last_execution_no FROM todos WHERE id=?),
          todo_id=?,execution_no=(SELECT last_execution_no FROM todos WHERE id=?),started_at=?,ended_at=?,actual_minutes=?,blocked_reason=?,updated_at=max(updated_at,?)
          WHERE id=? AND EXISTS(SELECT 1 FROM todos s JOIN todos d ON d.plan_id=s.plan_id WHERE s.id=executions.todo_id AND d.id=? AND s.id<>d.id AND s.deleted_at IS NULL AND d.deleted_at IS NULL) RETURNING *`,tid,tid,tid,...f,ts,eid,tid));
      return json(r[1].results[0]??missing());
    }
    if(!key&&method==="GET") {
      const tid=id(url.searchParams.get("todo_id"),TDO,"todo_id"); await activeTodo(db,tid);
      return json(await rows(db,"SELECT * FROM executions WHERE todo_id=? ORDER BY execution_no",tid));
    }
    if(!key&&method==="POST") {
      const b=await body(req),tid=id(b.todo_id,TDO,"todo_id"),f=executionFields(b),ts=now();
      const r=await batch(db,stmt(db,"UPDATE todos SET last_execution_no=last_execution_no+1 WHERE id=? AND deleted_at IS NULL",tid),
        stmt(db,`INSERT INTO executions(id,todo_id,execution_no,started_at,ended_at,actual_minutes,blocked_reason,created_at,updated_at)
          SELECT 'EXE-'||substr(id,5)||'.'||last_execution_no,id,last_execution_no,?,?,?,?,?,? FROM todos WHERE id=? AND deleted_at IS NULL RETURNING *`,...f,ts,ts,tid));
      return json(r[1].results[0]??missing(),201);
    }
    if(key&&!action) {
      const eid=id(key,EXE,"execution id");
      if(method==="GET") return json(await required(db,"SELECT e.* FROM executions e JOIN todos t ON t.id=e.todo_id WHERE e.id=? AND t.deleted_at IS NULL",eid));
      if(method==="PATCH") {
        const f=executionFields(await body(req));
        return json(await one(db,`UPDATE executions SET started_at=?,ended_at=?,actual_minutes=?,blocked_reason=?,updated_at=max(updated_at,?) WHERE id=? AND EXISTS(SELECT 1 FROM todos WHERE id=executions.todo_id AND deleted_at IS NULL) RETURNING *`,...f,now(),eid)??missing());
      }
    }
  }
  if(resource==="reviews") {
    if(!key&&method==="GET") {
      const pid=id(url.searchParams.get("plan_id"),PLN,"plan_id");
      return json(await one(db,"SELECT * FROM reviews WHERE plan_id=?",pid));
    }
    if(!key&&method==="PUT") {
      const b=await body(req),pid=id(b.plan_id,PLN,"plan_id"),improvement=str(b.improvement,"improvement",80),ts=now();
      return json(await one(db,`INSERT INTO reviews(id,plan_id,improvement,created_at,updated_at)
        SELECT 'REV-'||plan_no,id,?,?,? FROM plans WHERE id=?
        ON CONFLICT(plan_id) DO UPDATE SET improvement=excluded.improvement,updated_at=max(reviews.updated_at,excluded.updated_at) RETURNING *`,improvement,ts,ts,pid)??missing());
    }
    if(key&&!action&&method==="GET") return json(await required(db,"SELECT * FROM reviews WHERE id=?",id(key,REV,"review id")));
  }
  return missing();
}
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin=req.headers.get("Origin"), allowed=(env.ALLOWED_ORIGINS??"").split(",").map(x=>x.trim()).filter(Boolean);
    const cors:Record<string,string>={Vary:"Origin"};
    if(origin && !allowed.includes(origin)) return json({error:{code:"ORIGIN_NOT_ALLOWED",message:"Origin not allowed."}},403,cors);
    if(origin) cors["Access-Control-Allow-Origin"]=origin;
    cors["Access-Control-Allow-Methods"]="GET, POST, PATCH, PUT, DELETE, OPTIONS";
    cors["Access-Control-Allow-Headers"]="Content-Type, Idempotency-Key";
    cors["Access-Control-Expose-Headers"]="Content-Disposition";
    let result:Response;
    try { result=req.method==="OPTIONS"?new Response(null,{status:204}):await route(req,env.DB); }
    catch(e) {
      if(e instanceof ApiError) result=json({error:{code:e.code,message:e.message}},e.status);
      else result=json({error:{code:"SERVER_ERROR",message:"Database or server operation failed."}},500);
    }
    const headers=new Headers(result.headers);
    for(const [k,v] of Object.entries(cors)) headers.set(k,v);
    return new Response(result.body,{status:result.status,headers});
  }
};
