import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync,writeFileSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,delimiter } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const path=fileURLToPath(new URL('./sandbox-preflight.mjs',import.meta.url));
const smoke=fileURLToPath(new URL('./sandbox-live-smoke.mjs',import.meta.url));
const mock=`#!/usr/bin/env node
const fs=require('node:fs');const a=process.argv.slice(2),p=process.env.FAKE_GH_STATE,s=JSON.parse(fs.readFileSync(p));
if(process.env.GITHUB_PRIVATE_KEY||process.env.DEDUPE_SECRET||process.env.TURNSTILE_SECRET)process.exit(99);
s.calls.push(a);let out;const repo='arsendiac/arsenal-contributions-sandbox';
if(a[0]==='api'&&a[1]==='repos/'+repo)out={full_name:s.repo||repo,private:s.private,has_issues:true,default_branch:'main'};
else if(a[0]==='api'&&a[1]==='repos/'+repo+'/branches/main')out={commit:{commit:{tree:{sha:'fake-tree'}}}};
else if(a[0]==='api'&&a[1]==='repos/'+repo+'/git/trees/fake-tree?recursive=1')out={truncated:false,tree:s.workflow?[{path:'.github/workflows/unsafe.yml'}]:[{path:'README.md'}]};
else if(a[0]==='label'&&a[1]==='list'&&a[3]===repo)out=s.labels.map(name=>({name}));
else if(a[0]==='label'&&a[1]==='create'&&a[4]===repo){s.labels.push(a[2]);out={};}
else process.exit(98);
fs.writeFileSync(p,JSON.stringify(s));console.log(JSON.stringify(out));`;
function fixture(t,options={}){
 const dir=mkdtempSync(join(tmpdir(),'arsenal-gh-mock-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 writeFileSync(join(dir,'gh'),mock,{mode:0o700});const state=join(dir,'state.json');
 writeFileSync(state,JSON.stringify({private:true,labels:['feedback'],calls:[],...options}));
 const env={...process.env,PATH:dir+delimiter+process.env.PATH,FAKE_GH_STATE:state,GITHUB_PRIVATE_KEY:'synthetic-private',DEDUPE_SECRET:'synthetic-dedupe',TURNSTILE_SECRET:'synthetic-secret'};
 const run=(...args)=>spawnSync(process.execPath,[path,...args],{encoding:'utf8',env});
 return {run,state:()=>JSON.parse(readFileSync(state,'utf8'))};
}
test('read-only preflight reports missing labels without changing sandbox',t=>{
 const f=fixture(t),r=f.run();assert.equal(r.status,2);const data=JSON.parse(r.stdout);assert.equal(data.ready,false);assert.equal(data.missingLabels.length,5);assert.ok(f.state().calls.every(x=>x[1]!=='create'));
});
test('guarded prepare creates only missing labels, then rechecks',t=>{
 const f=fixture(t),r=f.run('--prepare-labels');assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).ready,true);const state=f.state();assert.equal(state.labels.length,6);assert.deepEqual(state.calls.filter(a=>a[1]==='create').map(a=>a[2]).sort(),['contribution','correction','mcq-explanation','recall','resource']);assert.ok(state.calls.filter(a=>a[1]==='create').every(a=>a[4]==='arsendiac/arsenal-contributions-sandbox'));
 const again=f.run('--prepare-labels');assert.equal(again.status,0);assert.equal(f.state().calls.filter(a=>a[1]==='create').length,5);
});
for(const [label,options] of [['public',{private:false}],['wrong repository',{repo:'another/repo'}],['active workflow tree',{workflow:true}]])test('preflight stops before modifying '+label,t=>{
 const f=fixture(t,options),r=f.run('--prepare-labels');assert.equal(r.status,1);assert.ok(f.state().calls.every(a=>a[1]!=='create'));
});
test('live smoke requires explicit flag and existing key; never asks for credentials',()=>{
 const env={...process.env};delete env.GITHUB_PRIVATE_KEY;
 const noFlag=spawnSync(process.execPath,[smoke],{env,encoding:'utf8'});assert.equal(noFlag.status,1);assert.match(noFlag.stderr,/Explicit --live required/);
 const noKey=spawnSync(process.execPath,[smoke,'--live'],{env,encoding:'utf8'});assert.equal(noKey.status,2);assert.match(noKey.stdout,/LIVE BLOCKED/);
});
