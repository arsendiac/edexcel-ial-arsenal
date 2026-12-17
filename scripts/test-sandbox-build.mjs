import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sandboxBuildEnabled } from '../src/lib/sandboxBuild.mjs';
import { sandboxAllowed, sandboxConfiguration } from '../src/lib/sandboxSubmission.mjs';
const configEnv={PUBLIC_SANDBOX_ORIGIN:'https://isolated-sandbox.example',PUBLIC_SANDBOX_ENDPOINT:'https://queue.example',PUBLIC_SANDBOX_TURNSTILE_SITE_KEY:'testpublickey123'};
const cfg=sandboxConfiguration(configEnv);
assert.ok(cfg);
assert.equal(sandboxConfiguration({}),null);
assert.equal(sandboxConfiguration({...configEnv,PUBLIC_SANDBOX_ORIGIN:'http://isolated-sandbox.example'}),null);
assert.equal(sandboxConfiguration({...configEnv,PUBLIC_SANDBOX_ENDPOINT:'https://queue.example/submit'}),null);
const opt={PUBLIC_CONTRIBUTION_SANDBOX:'true',...configEnv};
const cases=[
  [undefined,false],[{},false],
  [opt,true],[{...opt,CI:'true'},false],[{...opt,VERCEL:'1'},false],
  [{...configEnv,CF_PAGES:'1',CF_PAGES_BRANCH:'issue-8/contributions-only'},false],
  [{...opt,CF_PAGES:'1',CF_PAGES_BRANCH:'issue-8/contributions-only'},false],
  [{...opt,CF_PAGES:'1',CF_PAGES_BRANCH:'issue-8/upstream-integration'},false],
  [{...opt,CF_PAGES:'1',CF_PAGES_BRANCH:'main'},false],
  [{...opt,CF_PAGES:'1'},false],
];
cases.push([{...opt,CF_PAGES:'1',CF_PAGES_BRANCH:'issue-8/contributions-only',CI:'true'},false]);
for(const invalid of ['https://user@isolated-sandbox.example','https://isolated-sandbox.example/','https://ISOLATED-sandbox.example','https://isolated-sandbox.example:443','https://ial-arsenal.thecodeheist.is-a.dev','https://edexcel-ial-arsenal.vercel.app',cfg.endpoint]){
  const env={...opt,PUBLIC_SANDBOX_ORIGIN:invalid};
  assert.equal(sandboxConfiguration(env),null);
  assert.equal(sandboxBuildEnabled(env),false);
}
for(const [env,expected] of cases)assert.equal(sandboxBuildEnabled(env),expected);
for(const origin of ['https://ial-arsenal.thecodeheist.is-a.dev','https://issue-8-upstream-integration.ial-arsenal-dev.pages.dev','https://localhost:4321',cfg.origin+'.example.org'])assert.equal(sandboxAllowed(true,origin,cfg),false);
for(const origin of ['https://ial-arsenal.thecodeheist.is-a.dev','https://edexcel-ial-arsenal.vercel.app']) assert.equal(sandboxAllowed(true,origin,{...cfg,origin}),false);
assert.equal(sandboxAllowed(false,cfg.origin,cfg),false);
assert.equal(sandboxAllowed(true,cfg.origin,cfg),true);
assert.equal(sandboxAllowed(true,cfg.origin),false);
if(process.argv.includes('--dist')){
  for(const route of ['contribute','next/contribute']){
    const html=await readFile(new URL('../dist/'+route+'/index.html',import.meta.url),'utf8');
    const csp=html.match(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*>/i)?.[0];
    assert.ok(csp,route+' CSP present');
    assert.ok(!csp.includes('challenges.cloudflare.com'),route+' default CSP excludes Turnstile');
    assert.ok(!/<script[^>]+src=["']https:\/\/challenges\.cloudflare\.com/i.test(html));
  }
}
console.log('PASS: build/origin gates'+(process.argv.includes('--dist')?' and both deployed-layout CSP defaults':''));
