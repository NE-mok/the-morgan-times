import {readFileSync,writeFileSync,existsSync} from 'node:fs';
const [subdomain,databaseId,...extra]=process.argv.slice(2);
const name='the-morgan-times-t07';
if(extra.length || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain??'') || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(databaseId??'') || databaseId.startsWith('00000000-')) {
 console.error('Usage: npm run prepare:production -- YOUR_WORKERS_SUBDOMAIN NEW_D1_DATABASE_UUID');process.exit(1);
}
const dest=new URL('../wrangler.step8.production.jsonc',import.meta.url);
if(existsSync(dest)){console.error('Production configuration already exists. Review it; no overwrite.');process.exit(1);}
const c=JSON.parse(readFileSync(new URL('../wrangler.step8.local.jsonc',import.meta.url),'utf8'));
c.name=name;c.workers_dev=true;c.preview_urls=false;c.vars={AUTH_BASE_URL:`https://${name}.${subdomain}.workers.dev`,DEPLOYMENT_MODE:'production'};
c.d1_databases=[{binding:'DB',database_name:'the-morgan-times-t07-db',database_id:databaseId,migrations_dir:'migrations'}];
c.ratelimits=[{name:'AUTH_LIMITER',namespace_id:'17070708',simple:{limit:15,period:60}}];
c.secrets={required:['BETTER_AUTH_SECRET']};
c.observability={enabled:false};
writeFileSync(dest,JSON.stringify(c,null,2)+'\n',{flag:'wx'});
console.log('Configuration created. Check the new DB UUID, worker name and URL before deploying: '+c.vars.AUTH_BASE_URL);
