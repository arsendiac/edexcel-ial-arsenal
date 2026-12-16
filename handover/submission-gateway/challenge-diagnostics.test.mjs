import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSandboxWorker} from './sandbox-worker.mjs';
import {FIXTURE_ENV,ORIGIN,submission} from './sandbox-test-support.mjs';

const good={success:true,hostname:new URL(ORIGIN).hostname,action:'feedback'};
const invalid='Complete the security challenge again.';
const unavailable='Verification temporarily unavailable.';
const cases=[
  ['TOKEN',403,async()=>{throw Error('unexpected fetch')},''],
  ['NETWORK',503,async()=>{throw Error('private upstream error')}],
  ['HTTP',503,async()=>Response.json({private:'upstream body'},{status:502})],
  ['JSON',503,async()=>new Response('{private invalid JSON')],
  ['RESPONSE',403,async()=>Response.json({success:'true',private:'upstream body'})],
  ['SECRET',403,async()=>Response.json({success:false,'error-codes':['invalid-input-secret']})],
  ['EXPIRED',403,async()=>Response.json({success:false,'error-codes':['timeout-or-duplicate']})],
  ['REJECTED',403,async()=>Response.json({success:false,'error-codes':['unknown-private-code']})],
  ['SERVICE',403,async()=>Response.json({success:false,'error-codes':['internal-error']})],
  ['HOSTNAME',403,async()=>Response.json({...good,hostname:'wrong.invalid'})],
  ['ACTION',403,async()=>Response.json({...good,action:'correction'})],
  ['TIMEOUT',503,async()=>({ok:true,json:()=>new Promise(()=>{})})]
];
for(const [code,status,fetcher,token] of cases)test('challenge diagnostic '+code,async()=>{
  let writes=0,calls=0,signal;
  const worker=createSandboxWorker(async(...args)=>{calls++;signal=args[1].signal;return fetcher(...args);});
  const env={...FIXTURE_ENV,SUBMISSION_LEDGER:{idFromName(){writes++;throw Error('unexpected ledger access');},get(){writes++;throw Error('unexpected ledger access');}}};
  const r=await worker.fetch(submission('feedback',token===undefined?{}:{token}),env);
  assert.equal(r.status,status);
  assert.equal(r.headers.get('X-Arsenal-Diagnostic'),'GW-CHALLENGE-'+code);
  assert.equal(r.headers.get('Access-Control-Expose-Headers'),'X-Arsenal-Diagnostic');
  assert.deepEqual(await r.json(),{error:status===503?unavailable:invalid});
  assert.equal(writes,0);
  assert.equal(calls,code==='TOKEN'?0:1);
  if(code==='TIMEOUT')assert.equal(signal.aborted,true);
});

test('late upstream response on abort remains a timeout',async()=>{
  let signal,writes=0;
  const worker=createSandboxWorker(async(_,opts)=>{
    signal=opts.signal;
    return new Promise(resolve=>signal.addEventListener('abort',()=>resolve({ok:true,json:()=>new Promise(()=>{})}),{once:true}));
  });
  const env={...FIXTURE_ENV,SUBMISSION_LEDGER:{idFromName(){writes++;throw Error('unexpected ledger access');},get(){writes++;throw Error('unexpected ledger access');}}};
  const r=await worker.fetch(submission('feedback'),env);
  assert.equal(r.status,503);
  assert.equal(r.headers.get('X-Arsenal-Diagnostic'),'GW-CHALLENGE-TIMEOUT');
  assert.deepEqual(await r.json(),{error:unavailable});
  assert.equal(signal.aborted,true);
  assert.equal(writes,0);
});
