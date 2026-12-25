import assert from 'node:assert/strict';
import {pageSecurity} from './security-checks.mjs';
import {runChecks} from './auth-checks.mjs';
import {ownershipChecks} from './ownership-checks.mjs';
import {diaryChecks} from './diary-checks.mjs';
const [base,confirmation,...extra]=process.argv.slice(2);
if(extra.length||confirmation!=='--create-test-records'||!/^https:\/\/the-morgan-times-t07\.[a-z0-9-]+\.workers\.dev$/.test(base??'')){
 console.error('Usage: npm run test:security:live -- https://the-morgan-times-t07.YOUR_SUBDOMAIN.workers.dev --create-test-records');process.exit(1);
}
const send=req=>fetch(req,{redirect:'manual'});
const health=await send(new Request(base+'/api/health'));assert.equal(health.status,200);assert.equal((await health.json()).stage,'T07-STEP8-PRODUCTION');
await pageSecurity(send,base);await runChecks(send,undefined,true,base);await ownershipChecks(send,{origin:base});await diaryChecks(send,base);
console.log('STEP 8 deployed HTTPS checks: PASS (disposable test records remain; credentials not printed)');
