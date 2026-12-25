import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../src/step7.ts';
import {ownershipChecks} from './ownership-checks.mjs';
const sqlite=new DatabaseSync(':memory:',{enableForeignKeyConstraints:true});
try{
 for(const n of ['0001_initial','0002_auth_schema','0003_plan_ownership'])sqlite.exec(readFileSync(new URL('../migrations/'+n+'.sql',import.meta.url),'utf8'));
 sqlite.exec(`INSERT INTO plans(id,plan_no,title,start_date,end_date,priority,success_criteria,estimated_minutes,created_at,updated_at) VALUES('PLN-1',1,'Legacy unowned','2026-12-01','2026-12-31',1,'Legacy',20,'2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'); UPDATE id_sequences SET last_value=1;`);
 sqlite.exec(readFileSync(new URL('../migrations/0004_owner_guard.sql',import.meta.url),'utf8'));
 const db={async exec(sql){sqlite.exec(sql);return {count:1,duration:0};},prepare(sql){return {args:[],bind(...args){this.args=args;return this;},async all(){const results=sqlite.prepare(sql).all(...this.args);return {success:true,results,meta:sqlite.prepare('SELECT changes() AS changes,last_insert_rowid() AS last_row_id').get()};},async first(){return (await this.all()).results[0]??null;},async run(){return this.all();}}},async batch(stmts){sqlite.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.all());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const env={DB:db,AUTH_BASE_URL:'http://127.0.0.1:8787',BETTER_AUTH_SECRET:randomBytes(32).toString('hex')};
 await ownershipChecks(req=>worker.fetch(req,env),{legacyId:'PLN-1'});
 assert.equal(sqlite.prepare('SELECT user_id FROM plans WHERE id=?').get('PLN-1').user_id,null);
 assert.throws(()=>sqlite.exec('UPDATE plans SET user_id=NULL WHERE user_id IS NOT NULL'),/plan owner immutable/);
 assert.equal(sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 console.log('Legacy NULL owner, immutable assigned owner and foreign keys: PASS');
}finally{sqlite.close();}
