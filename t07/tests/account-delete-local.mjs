import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../src/step7.ts';
import {accountDeleteChecks} from './account-delete-checks.mjs';
const sqlite=new DatabaseSync(':memory:',{enableForeignKeyConstraints:true});
try{
 for(const n of ['0001_initial','0002_auth_schema','0003_plan_ownership','0004_owner_guard','0005_account_delete'])sqlite.exec(readFileSync(new URL('../migrations/'+n+'.sql',import.meta.url),'utf8'));
 const db={async exec(sql){sqlite.exec(sql);return {count:1,duration:0};},prepare(sql){return {args:[],bind(...args){this.args=args;return this;},async all(){const results=sqlite.prepare(sql).all(...this.args);return {success:true,results,meta:sqlite.prepare('SELECT changes() AS changes,last_insert_rowid() AS last_row_id').get()};},async first(){return (await this.all()).results[0]??null;},async run(){return this.all();}}},async batch(stmts){sqlite.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.all());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const base='https://the-morgan-times-t07.test-subdomain.workers.dev';const env={DB:db,AUTH_BASE_URL:base,DEPLOYMENT_MODE:'production',BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_LIMITER:{async limit(){return {success:true}}},ASSETS:{async fetch(req){return new Response(readFileSync(new URL('../assets'+new URL(req.url).pathname,import.meta.url)))}}};
 const send=req=>{const h=new Headers(req.headers);h.set('CF-Connecting-IP','192.0.2.1');return worker.fetch(new Request(req,{headers:h}),env)};
 await accountDeleteChecks(send,base,{forceFailure:async enable=>sqlite.exec(enable?'CREATE TRIGGER injected_delete_failure AFTER DELETE ON plans BEGIN SELECT RAISE(ABORT,\'injected\'); END;':'DROP TRIGGER injected_delete_failure;'),inspect:async(A,B,deleted)=>{
  for(const table of ['user','session','account']){const field=table==='user'?'id':'userId';assert.equal(sqlite.prepare(`SELECT count(*) n FROM "${table}" WHERE "${field}"=?`).get(A.owner).n,0);assert.ok(sqlite.prepare(`SELECT count(*) n FROM "${table}" WHERE "${field}"=?`).get(B.owner).n>0);}
  for(const table of ['plans','plan_versions','todos','executions','completions','reviews'])for(const row of deleted[table])assert.equal(sqlite.prepare(`SELECT count(*) n FROM ${table} WHERE id=?`).get(row.id).n,0);
  assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);console.log('Physical rows, credentials, all sessions, FK integrity: PASS');
 }});
 assert.equal(sqlite.prepare('SELECT count(*) n FROM "user"').get().n,0);
}finally{sqlite.close()}
