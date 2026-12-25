import assert from 'node:assert/strict';
const [base,confirmation,...extra]=process.argv.slice(2);
if(extra.length||confirmation!=='--test-rate-limit'||!/^https:\/\/the-morgan-times-t07\.[a-z0-9-]+\.workers\.dev$/.test(base??'')){
 console.error('Usage: npm run test:limit:live -- https://the-morgan-times-t07.YOUR_SUBDOMAIN.workers.dev --test-rate-limit');process.exit(1);
}
const health=await fetch(base+'/api/health',{redirect:'manual'});assert.equal(health.status,200);assert.equal((await health.json()).stage,'T07-STEP8-PRODUCTION');
for(let i=1;i<=24;i++){
 // No actual password or account; malformed JSON is rejected after the edge limit check.
 const r=await fetch(base+'/api/auth/sign-in/email',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:'{',redirect:'manual'});
 console.log('Synthetic malformed auth request '+i+' -> '+r.status);
 if(r.status===429){assert.equal(r.headers.get('Retry-After'),'60');assert.equal((await r.json()).code,'RATE_LIMITED');console.log('STEP 8 edge rate limit: PASS. Wait at least 60 seconds before login.');process.exit(0);}
 assert.equal(r.status,400);
}
 throw new Error('429 not observed in 24 bounded requests. Verify binding in dashboard; do not continue sending requests.');
