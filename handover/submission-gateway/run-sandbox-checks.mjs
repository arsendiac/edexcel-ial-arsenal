// Offline regression runner. Never contacts GitHub, Cloudflare, or real credentials.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const dir=fileURLToPath(new URL('.',import.meta.url));
const args=process.argv.slice(2);
if(args.some(a=>a!=='--new-only'))throw Error('Usage: node run-sandbox-checks.mjs [--new-only]');
const only=args.includes('--new-only');
function run(...argv){
  console.log('\n> node '+argv.join(' '));
  const r=spawnSync(process.execPath,argv,{cwd:dir,stdio:'inherit',timeout:90000});
  if(r.error||r.status!==0){console.error('Check failed: '+argv.join(' '));process.exit(1);}
}
for(const name of readdirSync(dir).filter(p=>p.endsWith('.mjs')).sort())run('--check',name);
if(!only)for(const suite of ['test.mjs','auth.test.mjs','security.test.mjs','abuse.test.mjs','suggestions.test.mjs','multi-route.test.mjs'])run(suite);
run('--test','sandbox.test.mjs','sandbox-preflight.test.mjs','challenge-diagnostics.test.mjs');
console.log(only?'New sandbox suite passed; existing suites not run.':'All existing gateway and sandbox suites passed.');
