import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../src/step7.ts';
import {pageSecurity} from './security-checks.mjs';
import {runChecks} from './auth-checks.mjs';
import {ownershipChecks} from './ownership-checks.mjs';
import {diaryChecks} from './diary-checks.mjs';
const sqlite=new DatabaseSync(':memory:',{enableForeignKeyConstraints:true});
try{
 for(const n of ['0001_initial','0002_auth_schema','0003_plan_ownership','0004_owner_guard'])sqlite.exec(readFileSync(new URL('../migrations/'+n+'.sql',import.meta.url),'utf8'));
 const db={async exec(sql){sqlite.exec(sql);return {count:1,duration:0};},prepare(sql){return {args:[],bind(...args){this.args=args;return this;},async all(){const results=sqlite.prepare(sql).all(...this.args);return {success:true,results,meta:sqlite.prepare('SELECT changes() AS changes,last_insert_rowid() AS last_row_id').get()};},async first(){return (await this.all()).results[0]??null;},async run(){return this.all();}}},async batch(stmts){sqlite.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.all());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const base='https://the-morgan-times-t07.test-subdomain.workers.dev';let limited=false;
 const env={DB:db,AUTH_BASE_URL:base,DEPLOYMENT_MODE:'production',BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),AUTH_LIMITER:{async limit(){return {success:!limited}}},ASSETS:{async fetch(req){const path=new URL(req.url).pathname;return new Response(readFileSync(new URL('../assets'+path,import.meta.url)),{headers:{'Content-Type':'text/html'}})}}};
 const send=req=>{const h=new Headers(req.headers);h.set('CF-Connecting-IP','192.0.2.1');return worker.fetch(new Request(req,{headers:h}),env);};
 assert.equal((await send(new Request('https://wrong.example.invalid/'))).status,403);
 assert.equal((await worker.fetch(new Request(base+'/'),{...env,AUTH_LIMITER:undefined})).status,503);
 assert.equal((await worker.fetch(new Request(base+'/'),{...env,AUTH_BASE_URL:'http://127.0.0.1:8787'})).status,503);
 await pageSecurity(send,base);await runChecks(send,undefined,true,base);await ownershipChecks(send,{origin:base});await diaryChecks(send,base);
 const request=()=>new Request(base+'/api/auth/sign-in/email',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({email:'missing@example.invalid',password:'invalid-test-only'})});
 limited=true;const rejected=await send(request());assert.equal(rejected.status,429);assert.equal(rejected.headers.get('Retry-After'),'60');assert.equal((await worker.fetch(request(),env)).status,503);
 console.log('STEP 8 production-mode local checks: PASS (simulated HTTPS and edge limiter, SQLite; no remote deployment)');
}finally{sqlite.close();}
