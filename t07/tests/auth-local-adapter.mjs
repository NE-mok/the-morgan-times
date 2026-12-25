import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { runChecks } from "./auth-checks.mjs";
import worker from "../src/step4.ts";
const sqlite = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
try {
  for (const name of ["0001_initial", "0002_auth_schema", "0003_plan_ownership"]) {
    sqlite.exec(readFileSync(new URL("../migrations/" + name + ".sql", import.meta.url), "utf8"));
  }
  const db = {
    async exec(sql){ sqlite.exec(sql); return {count:1,duration:0}; },
    prepare(sql){ return {
      args:[], bind(...args){ this.args=args; return this; },
      async all(){ const results=sqlite.prepare(sql).all(...this.args);
        const meta=sqlite.prepare("SELECT changes() AS changes,last_insert_rowid() AS last_row_id").get();
        return {success:true,results,meta}; },
      async first(){ return (await this.all()).results[0]??null; },
      async run(){ return this.all(); }
    }; },
    async batch(stmts){ sqlite.exec("BEGIN"); try {
      const r=[]; for(const s of stmts) r.push(await s.all());
      sqlite.exec("COMMIT"); return r;
    } catch(e){ sqlite.exec("ROLLBACK"); throw e; } }
  };
  const env={DB:db,AUTH_BASE_URL:"http://127.0.0.1:8787",BETTER_AUTH_SECRET:randomBytes(32).toString("hex")};
  await runChecks(req => worker.fetch(req, env), (a,b) =>
    sqlite.prepare('SELECT a.password FROM account a JOIN user u ON a.userId=u.id WHERE u.email IN (?,?) AND a.providerId=\'credential\'').all(a,b).map(x=>x.password));
} finally { sqlite.close(); }
