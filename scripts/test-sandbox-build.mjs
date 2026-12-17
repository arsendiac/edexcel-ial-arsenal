import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sandboxBuildEnabled } from '../src/lib/sandboxBuild.mjs';
import { sandboxAllowed, SANDBOX_ORIGIN } from '../src/lib/sandboxSubmission.mjs';
const opt={PUBLIC_CONTRIBUTION_SANDBOX:'true'};
const cases=[
  [undefined,false],[{},false],
  [opt,true],[{...opt,CI:'true'},false],[{...opt,VERCEL:'1'},false],
  [{CF_PAGES:'1',CF_PAGES_BRANCH:'issue-8/contributions-only'},false],
  [{...opt,CF_PAGES:'1',CF_PAGES_BRANCH:'issue-8/contributions-only'},true],
  [{...opt,CF_PAGES:'1',CF_PAGES_BRANCH:'issue-8/upstream-integration'},false],
  [{...opt,CF_PAGES:'1',CF_PAGES_BRANCH:'main'},false],
  [{...opt,CF_PAGES:'1'},false],
];
for(const [env,expected] of cases)assert.equal(sandboxBuildEnabled(env),expected);
for(const origin of ['https://ial-arsenal.thecodeheist.is-a.dev','https://issue-8-upstream-integration.ial-arsenal-dev.pages.dev','https://localhost:4321',SANDBOX_ORIGIN+'.example.org'])assert.equal(sandboxAllowed(true,origin),false);
assert.equal(sandboxAllowed(false,SANDBOX_ORIGIN),false);
assert.equal(sandboxAllowed(true,SANDBOX_ORIGIN),true);
if(process.argv.includes('--dist')){
  for(const route of ['contribute','next/contribute']){
    const html=await readFile(new URL('../dist/'+route+'/index.html',import.meta.url),'utf8');
    const csp=html.match(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*>/i)?.[0];
    assert.ok(csp,route+' CSP present');
    assert.ok(!csp.includes('challenges.cloudflare.com'),route+' default CSP excludes Turnstile');
    assert.ok(!/<script[^>]+src=["']https:\/\/challenges\.cloudflare\.com/i.test(html));
  }
}
console.log('PASS: 16 build/origin gates'+(process.argv.includes('--dist')?' and both deployed-layout CSP defaults':''));
