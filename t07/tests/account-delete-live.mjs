import {accountDeleteChecks} from './account-delete-checks.mjs';
const [base='http://127.0.0.1:8787',confirm,...rest]=process.argv.slice(2);
if(rest.length||confirm!=='--disposable-only'||!(/^http:\/\/127\.0\.0\.1:8787$/.test(base)||/^https:\/\/the-morgan-times-t07\.[a-z0-9-]+\.workers\.dev$/.test(base))){console.error('Usage: npm run test:delete:live -- URL --disposable-only');process.exit(1)}
const r=await fetch(base+'/api/health');if(!r.ok||!['T07-STEP7-LOCAL','T07-STEP8-PRODUCTION'].includes((await r.json()).stage))throw Error('Wrong target');
await accountDeleteChecks(req=>fetch(req,{redirect:'manual'}),base);
