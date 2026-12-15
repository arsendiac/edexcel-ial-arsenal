// Opt-in synthetic feedback issue in the verified private sandbox only.
// Local Node test uses fake Siteverify + real GitHub API. Never deploy test verification to a public Worker.
import { mkdirSync, chmodSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createSandboxWorker } from './sandbox-worker.mjs';
import { SubmissionLedger } from './sandbox-ledger.mjs';
import { openTestStorage,namespace,FIXTURE_ENV,submission,fakeSiteverify } from './sandbox-test-support.mjs';
import { checkSandbox,findSmokeReceipt } from './sandbox-preflight.mjs';
const receipt='a1980e90-5daa-4f44-8018-cb8f3969bcb1';
async function main(){
  if(process.argv.length!==3||process.argv[2]!=='--live')throw Error('Explicit --live required. This creates one synthetic private-sandbox feedback issue.');
  if(!process.env.GITHUB_PRIVATE_KEY){console.log('LIVE BLOCKED: the existing App private key is not available in this local environment. No issue created.');process.exitCode=2;return;}
  const preflight=checkSandbox();if(!preflight.ready)throw Error('Sandbox labels missing: run sandbox-preflight.mjs --prepare-labels first.');
  const dir=join(homedir(),'.cache','ial-arsenal','phase-1.2.3b-smoke');
  process.umask(0o077);mkdirSync(dir,{recursive:true,mode:0o700});chmodSync(dir,0o700);
  const path=join(dir,'ledger.sqlite');
  const existing=findSmokeReceipt(receipt);
  if(existing.length>1||(!existsSync(path)&&existing.length))throw Error('Existing smoke receipt needs manual reconciliation. Do not create another issue.');
  const store=openTestStorage(path);
  try{
    chmodSync(path,0o600);
    if(existing.length){
      const old=store.db.prepare('SELECT state,number FROM submissions WHERE receipt=?').get(receipt);
      if(!old||old.state!=='created'||old.number!==existing[0])throw Error('Existing issue and local receipt disagree. Do not retry.');
    }
    const env={...FIXTURE_ENV,GITHUB_PRIVATE_KEY:process.env.GITHUB_PRIVATE_KEY};
    const ledger=new SubmissionLedger(store.ctx,env);env.SUBMISSION_LEDGER=namespace(ledger);
    const worker=createSandboxWorker(fakeSiteverify);
    const body={kind:'An idea',details:'Synthetic Phase 1.2.3b automated feedback smoke test. No registry change requested.'};
    const send=()=>worker.fetch(submission('feedback',{receipt,body}),env);
    const first=await send(),data=await first.json();
    if(!first.ok||data.submitted!==true){console.log(JSON.stringify({status:first.status,state:data.state||'unavailable',receipt}));throw Error('Live smoke did not confirm issue creation. Keep the receipt; do not delete the local ledger.');}
    const repeat=await send(),again=await repeat.json();
    if(repeat.status!==200||again.issue!==data.issue||again.receipt!==receipt)throw Error('Live receipt replay did not match; retain the ledger for inspection.');
    const confirmed=findSmokeReceipt(receipt);
    if(confirmed.length!==1||confirmed[0]!==data.issue)throw Error('Could not independently confirm exactly one sandbox issue. Retain the ledger.');
    console.log(JSON.stringify({result:'PASS',repository:preflight.repository,issue:data.issue,receipt,duplicateReplay:'same issue',liveTurnstile:false,liveCloudflare:false},null,2));
  }finally{store.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
