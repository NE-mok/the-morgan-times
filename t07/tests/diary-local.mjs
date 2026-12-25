import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../src/step7.ts';
import {diaryChecks} from "./diary-checks.mjs";
const sqlite=new DatabaseSync(':memory:',{enableForeignKeyConstraints:true});
try{
 for(const n of ['0001_initial','0002_auth_schema','0003_plan_ownership'])sqlite.exec(readFileSync(new URL('../migrations/'+n+'.sql',import.meta.url),'utf8'));
 sqlite.exec(readFileSync(new URL('../migrations/0004_owner_guard.sql',import.meta.url),'utf8'));
 const db={async exec(sql){sqlite.exec(sql);return {count:1,duration:0};},prepare(sql){return {args:[],bind(...args){this.args=args;return this;},async all(){const results=sqlite.prepare(sql).all(...this.args);return {success:true,results,meta:sqlite.prepare('SELECT changes() AS changes,last_insert_rowid() AS last_row_id').get()};},async first(){return (await this.all()).results[0]??null;},async run(){return this.all();}}},async batch(stmts){sqlite.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.all());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const env={DB:db,AUTH_BASE_URL:'http://127.0.0.1:8787',BETTER_AUTH_SECRET:randomBytes(32).toString('hex')};
 await diaryChecks(req=>worker.fetch(req,env));
}finally{sqlite.close();}
