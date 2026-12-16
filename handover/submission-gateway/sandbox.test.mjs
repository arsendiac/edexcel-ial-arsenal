import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createSandboxWorker } from './sandbox-worker.mjs';
import { SubmissionLedger } from './sandbox-ledger.mjs';
import { SANDBOX_REPO, createSandboxIssue, validDraft } from './sandbox-issue.mjs';
import { validateCorrection } from './worker.mjs';
import { validateSuggestion } from './suggestions.mjs';
import { openTestStorage,namespace,ORIGIN,FIXTURE_ENV,EXAMPLES,submission,fakeSiteverify } from './sandbox-test-support.mjs';

const draftFor=kind=>kind==='correction'?validateCorrection(EXAMPLES[kind]):validateSuggestion(kind,EXAMPLES[kind]);
const fixture=(t,{writer,storage,clock}={})=>{
  const own=storage||openTestStorage(); if(!storage)t.after(()=>own.close());
  let calls=0,verified=0;
  const write=async(...args)=>{calls++;return writer?writer(...args):{state:'created',number:calls};};
  const ledger=new SubmissionLedger(own.ctx,FIXTURE_ENV,write,clock);
  const env={...FIXTURE_ENV,SUBMISSION_LEDGER:namespace(ledger)};
  const worker=createSandboxWorker(async(...args)=>{verified++;return fakeSiteverify(...args);});
  const send=(kind,opts,override={})=>worker.fetch(submission(kind,opts),{...env,...override});
  return {send,worker,ledger,env,storage:own,calls:()=>calls,verified:()=>verified};
};
const payload=async(r,status)=>{assert.equal(r.status,status);return r.json();};

for(const kind of Object.keys(EXAMPLES))test('native POST and receipt for '+kind,async t=>{
  const f=fixture(t),receipt=crypto.randomUUID();
  const r=await f.send(kind,{receipt});assert.equal(r.headers.get('Access-Control-Allow-Origin'),ORIGIN);
  assert.equal(r.headers.get('Cache-Control'),'no-store');
  const b=await payload(r,201);assert.deepEqual(b,{ok:true,submitted:true,mode:'sandbox',state:'received',receipt,issue:1});
  assert.equal(f.calls(),1);assert.equal(f.verified(),1);
  const again=await payload(await f.send(kind,{receipt}),200);assert.equal(again.issue,1);assert.equal(f.calls(),1);
});

test('preflight permits only exact origin, POST and required headers',async t=>{
  const f=fixture(t);const r=await f.send('correction',{method:'OPTIONS'});assert.equal(r.status,204);
  assert.equal(r.headers.get('Access-Control-Allow-Headers'),'Content-Type, X-Turnstile-Token, X-Submission-ID');
  assert.equal((await f.send('correction',{method:'OPTIONS',headers:{Origin:'https://wrong.invalid'}})).status,403);
  assert.equal((await f.send('correction',{method:'GET'})).status,405);
  assert.equal((await f.send('unknown',{method:'OPTIONS'})).status,404);assert.equal(f.calls(),0);
});
test('disabled or missing configuration fails before challenge/ledger',async t=>{
  const f=fixture(t);
  for(const override of [{GATEWAY_ENABLED:'false'},{SANDBOX_SUBMISSION_ENABLED:'false'},{GITHUB_PRIVATE_KEY:''},{DEDUPE_SECRET:'short'},{SUBMISSION_LEDGER:undefined},{TURNSTILE_SECRET:''}])assert.equal((await f.send('correction',{},override)).status,503);
  assert.equal(f.calls(),0);assert.equal(f.verified(),0);
});
test('edge blocklist, origin and receipt failures do not verify or write',async t=>{
  const f=fixture(t);
  assert.equal((await f.send('correction',{}, {SANDBOX_BLOCKED_IPS:'192.0.2.1'})).status,403);
  assert.equal((await f.send('correction',{headers:{Origin:'https://wrong.invalid'}})).status,403);
  assert.equal((await f.send('correction',{receipt:'bad'})).status,400);
  assert.equal(f.calls(),0);assert.equal(f.verified(),0);
});
test('rate limit and wrong Turnstile action prevent any write',async t=>{
  const f=fixture(t);
  const limited=await f.send('correction',{}, {CORRECTION_LIMITER:{limit:async()=>({success:false})}});
  assert.equal(limited.status,429);assert.equal(limited.headers.get('Retry-After'),'60');assert.equal(f.verified(),0);
  assert.equal((await f.send('correction',{token:'resource:wrong'})).status,403);assert.equal(f.calls(),0);
});
test('invalid, injected and non-UTF8 bodies rejected before GitHub',async t=>{
  const f=fixture(t);
  for(const body of [{...EXAMPLES.correction,repo:'another/repo'},{...EXAMPLES.correction,labels:['approved']},'{',new Uint8Array([0xc3,0x28])])assert.equal((await f.send('correction',{body})).status,400);
  for(const details of ['<!-- conceal the remaining issue fields','``` unclosed fence','_No response_'])assert.equal((await f.send('correction',{body:{...EXAMPLES.correction,details}})).status,400);
  assert.equal(f.calls(),0);
});
test('real UTF-8 and native byte limits retained',async t=>{
  const f=fixture(t);
  const b={...EXAMPLES.feedback,details:'বাংলা উদাহরণ — পরীক্ষার নোট'};
  assert.equal((await f.send('feedback',{body:b})).status,201);
  const encoded=JSON.stringify(EXAMPLES.recall);
  assert.equal((await f.send('recall',{body:encoded.padEnd(32768,' ')})).status,201);
  assert.equal((await f.send('recall',{body:encoded.padEnd(32769,' ')})).status,413);
  assert.equal((await f.send('feedback',{body:JSON.stringify(b).padEnd(8193,' ')})).status,413);
  assert.equal(f.calls(),2);
});
test('same content with a different receipt is rejected without disclosing issue number',async t=>{
  const f=fixture(t);await payload(await f.send('correction'),201);
  const b=await payload(await f.send('correction'),409);assert.equal(b.state,'duplicate');assert.equal('issue'in b,false);assert.equal(f.calls(),1);
});
test('same receipt with changed content is rejected',async t=>{
  const f=fixture(t),receipt=crypto.randomUUID();await payload(await f.send('correction',{receipt}),201);
  const b=await payload(await f.send('correction',{receipt,body:{...EXAMPLES.correction,details:'Different correction to the diagram.'}}),409);
  assert.equal(b.state,'conflict');assert.equal(f.calls(),1);
});
test('one challenge cannot create issues for multiple distinct contributions',async t=>{
  const f=fixture(t),token='feedback:replayed-token';await payload(await f.send('feedback',{token}),201);
  const b=await payload(await f.send('feedback',{token,body:{...EXAMPLES.feedback,details:'Different feedback text.'}}),409);
  assert.equal(b.state,'replay');assert.equal(f.calls(),1);
});
test('concurrent duplicate sees pending reservation; at most one write',async t=>{
  let start,release;const entered=new Promise(r=>{start=r}),gate=new Promise(r=>{release=r});
  const f=fixture(t,{writer:async()=>{start();await gate;return {state:'created',number:42};}});
  const receipt=crypto.randomUUID(),first=f.send('correction',{receipt});await entered;
  try{
    const b=await payload(await f.send('correction',{receipt}),409);assert.equal(b.state,'pending');
    const other=await payload(await f.send('correction'),409);assert.equal(other.state,'duplicate');assert.equal(f.calls(),1);
  }finally{release();}
  assert.equal((await payload(await first,201)).issue,42);assert.equal(f.calls(),1);
});
test('retryable pre-POST failure requires same receipt and fresh challenge',async t=>{
  let attempts=0;const f=fixture(t,{writer:async()=>++attempts===1?{state:'retryable'}:{state:'created',number:15}});
  const receipt=crypto.randomUUID(),token='correction:first';
  assert.equal((await payload(await f.send('correction',{receipt,token}),503)).state,'retryable');
  assert.equal((await payload(await f.send('correction',{receipt,token}),409)).state,'replay');
  assert.equal((await payload(await f.send('correction'),409)).state,'duplicate');
  assert.equal((await payload(await f.send('correction',{receipt}),201)).issue,15);assert.equal(f.calls(),2);
});
test('ambiguous issue write never auto-retries, even after ledger restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'arsenal-ledger-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'test.db'),receipt=crypto.randomUUID();
  const one=openTestStorage(path),f=fixture(t,{storage:one,writer:async()=>{throw Error('lost response');}});
  assert.equal((await payload(await f.send('correction',{receipt}),409)).state,'uncertain');one.close();
  const two=openTestStorage(path);t.after(()=>two.close());const g=fixture(t,{storage:two});
  assert.equal((await payload(await g.send('correction',{receipt}),409)).state,'uncertain');assert.equal(g.calls(),0);
});
test('successful receipt survives restart without a second GitHub write',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'arsenal-ledger-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'test.db'),receipt=crypto.randomUUID();
  const one=openTestStorage(path),f=fixture(t,{storage:one});await payload(await f.send('feedback',{receipt}),201);one.close();
  const two=openTestStorage(path);t.after(()=>two.close());const g=fixture(t,{storage:two});
  assert.equal((await payload(await g.send('feedback',{receipt}),200)).issue,1);assert.equal(g.calls(),0);
});
test('storage sync failure before side effect leaves a protected pending claim',async t=>{
  const f=fixture(t),receipt=crypto.randomUUID(),sync=f.storage.ctx.storage.sync;
  f.storage.ctx.storage.sync=async()=>{throw Error('storage failure');};
  assert.equal((await f.send('correction',{receipt})).status,503);assert.equal(f.calls(),0);
  f.storage.ctx.storage.sync=sync;assert.equal((await payload(await f.send('correction',{receipt}),409)).state,'pending');assert.equal(f.calls(),0);
});
test('failure persisting successful result never sends a second issue POST',async t=>{
  const f=fixture(t),receipt=crypto.randomUUID(),finish=f.ledger.finish.bind(f.ledger);
  f.ledger.finish=()=>{throw Error('write failed');};
  assert.equal((await payload(await f.send('correction',{receipt}),409)).state,'uncertain');assert.equal(f.calls(),1);
  f.ledger.finish=finish;assert.equal((await payload(await f.send('correction',{receipt}),409)).state,'pending');assert.equal(f.calls(),1);
});
test('global daily cap and rollover; no cap bypass by changing contribution type or receipt',async t=>{
  let now=0;const f=fixture(t,{clock:()=>now});
  for(let i=0;i<30;i++)await payload(await f.send('feedback',{body:{kind:'An idea',details:'Synthetic feedback '+i}}),201);
  assert.equal((await payload(await f.send('correction'),429)).state,'limited');assert.equal(f.calls(),30);
  now=86400000;await payload(await f.send('correction'),201);assert.equal(f.calls(),31);
});
test('total sandbox attempt limit is enforced across days',t=>{
  let now=0;const f=fixture(t,{clock:()=>now});
  for(let i=0;i<500;i++){now=Math.floor(i/30)*86400000;const id=crypto.randomUUID(),hash=i.toString(16).padStart(64,'0');assert.equal(f.ledger.claim({receipt:id,digest:hash,proof:hash,keyId:'c'.repeat(64)}).state,'reserved');}
  now+=86400000;assert.equal(f.ledger.claim({receipt:crypto.randomUUID(),digest:'f'.repeat(64),proof:'e'.repeat(64),keyId:'c'.repeat(64)}).state,'limited');
});
test('ledger only persists fingerprints, receipt state and numeric issue; no raw text or token',async t=>{
  const f=fixture(t);await payload(await f.send('feedback',{token:'feedback:secret-proof'}),201);
  const rows=JSON.stringify([f.storage.db.prepare('SELECT * FROM submissions').all(),f.storage.db.prepare('SELECT * FROM attempts').all()]);
  for(const privateText of ['Add a revision filter.','secret-proof','192.0.2.1','synthetic-key','synthetic-turnstile'])assert.ok(!rows.includes(privateText));
});
test('binding connection loss returns an uncertain response with same receipt',async t=>{
  const f=fixture(t),receipt=crypto.randomUUID();
  const b=await payload(await f.send('correction',{receipt},{SUBMISSION_LEDGER:{idFromName:()=>1,get:()=>({fetch:async()=>{throw Error('secret backend diagnostic');}})}}),503);
  assert.equal(b.state,'uncertain');assert.equal(b.receipt,receipt);assert.ok(!JSON.stringify(b).includes('secret backend diagnostic'));
});

// GitHub API mock: assertions run against the real writer, including real RSA signing in one test.
const repoPath='/repos/'+SANDBOX_REPO;
function githubMock({permissions={issues:'write',metadata:'read'},repos,missingLabel,issueStatus=201,issueBody,failPost=false,onToken}={}){
  const calls=[];let posts=0;
  const fetcher=async(url,opts)=>{
    const parsed=new URL(url),path=parsed.pathname;assert.equal(parsed.origin,'https://api.github.com');assert.equal(opts.redirect,'error');
    const body=opts.body?JSON.parse(opts.body):null;calls.push({path,method:opts.method,body});
    if(path.startsWith('/app/installations/')){
      assert.equal(path,'/app/installations/193003957/access_tokens');assert.equal(opts.method,'POST');
      assert.deepEqual(body,{repositories:['arsenal-contributions-sandbox'],permissions:{issues:'write',metadata:'read'}});
      if(onToken)onToken(opts.headers.Authorization.slice(7));
      return Response.json({token:'mock-installation-token',permissions},{status:201});
    }
    assert.equal(opts.headers.Authorization,'Bearer mock-installation-token');
    if(path==='/installation/repositories')return Response.json(repos||{total_count:1,repositories:[{full_name:SANDBOX_REPO,private:true,has_issues:true}]});
    if(path.startsWith(repoPath+'/labels/')){const label=decodeURIComponent(path.split('/').at(-1));return Response.json({name:label},{status:label===missingLabel?404:200});}
    if(path===repoPath+'/issues'&&opts.method==='POST'){
      posts++;if(failPost)throw Error('response disappeared');
      return Response.json(issueBody||{number:77,html_url:'https://github.com/'+SANDBOX_REPO+'/issues/77',labels:body.labels.map(name=>({name}))},{status:issueStatus});
    }
    if(path==='/installation/token'&&opts.method==='DELETE')return new Response(null,{status:204});
    throw Error('Unexpected GitHub endpoint '+path);
  };
  return {fetcher,calls,posts:()=>posts};
}
const write=async(mock,kind='correction',draft=draftFor(kind),receipt=crypto.randomUUID(),env=FIXTURE_ENV,signer=async()=> 'mock-jwt')=>createSandboxIssue(env,kind,draft,receipt,{fetcher:mock.fetcher,signer});
for(const kind of Object.keys(EXAMPLES))test('GitHub writer uses only sandbox, fixed labels and receipt marker: '+kind,async()=>{
  const mock=githubMock(),receipt=crypto.randomUUID(),draft=draftFor(kind);
  assert.deepEqual(await write(mock,kind,draft,receipt),{state:'created',number:77});
  const issue=mock.calls.find(x=>x.path===repoPath+'/issues');assert.deepEqual(issue.body,{title:draft.title,body:'<!-- arsenal-submission: '+receipt+' -->\n\n'+draft.body,labels:draft.labels});
  assert.equal(mock.posts(),1);assert.equal(mock.calls.at(-1).method,'DELETE');
});
test('real WebCrypto App JWT is signed with ephemeral RSA key; no real credentials',async()=>{
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  let checked=false;const mock=githubMock({onToken:jwt=>{
    const [head,body,sig]=jwt.split('.');assert.equal(JSON.parse(Buffer.from(head,'base64url')).alg,'RS256');
    const claims=JSON.parse(Buffer.from(body,'base64url'));assert.equal(claims.iss,'6222423');assert.ok(claims.exp-claims.iat<=600);
    assert.ok(verify('RSA-SHA256',Buffer.from(head+'.'+body),publicKey,Buffer.from(sig,'base64url')));checked=true;
  }});
  const env={...FIXTURE_ENV,GITHUB_PRIVATE_KEY:privateKey.export({type:'pkcs8',format:'pem'}).toString()};
  assert.deepEqual(await createSandboxIssue(env,'correction',draftFor('correction'),crypto.randomUUID(),{fetcher:mock.fetcher}),{state:'created',number:77});assert.ok(checked);
});
test('excess token permissions, wrong repo, missing labels, and write-disabled configuration fail before POST',async()=>{
  for(const options of [{permissions:{issues:'write',metadata:'read',contents:'write'}},{permissions:{issues:'read',metadata:'read'}},{permissions:{issues:'write'}},{repos:{total_count:2,repositories:[]}},{repos:{total_count:1,repositories:[{full_name:'TheCodeHeist/edexcel-ial-arsenal',private:true,has_issues:true}]}},{repos:{total_count:1,repositories:[{full_name:SANDBOX_REPO,private:false,has_issues:true}]}},{missingLabel:'correction'}]){
    const mock=githubMock(options);assert.deepEqual(await write(mock),{state:'retryable'});assert.equal(mock.posts(),0);assert.equal(mock.calls.at(-1).method,'DELETE');
  }
  const mock=githubMock();assert.deepEqual(await write(mock,'correction',draftFor('correction'),crypto.randomUUID(),{...FIXTURE_ENV,SANDBOX_SUBMISSION_ENABLED:'false'}),{state:'retryable'});assert.equal(mock.calls.length,0);
});
test('unsafe labels, malformed draft, unknown kind and HTML concealment are not writable',async()=>{
  const draft=draftFor('correction');
  for(const bad of [{...draft,labels:['approved']},{...draft,repo:'x'},{...draft,body:'<!-- hide -->\n'+draft.body},{...draft,title:'line\nbreak'}]){
    assert.equal(validDraft('correction',bad),false);const mock=githubMock();assert.deepEqual(await write(mock,'correction',bad),{state:'retryable'});assert.equal(mock.calls.length,0);
  }
  const mock=githubMock();assert.deepEqual(await write(mock,'unknown',draft),{state:'retryable'});assert.equal(mock.calls.length,0);
});
test('any ambiguous POST result, including missing labels or a lost reply, is never classified as safe retry',async()=>{
  for(const opts of [{failPost:true},{issueStatus:500},{issueStatus:422},{issueBody:{number:77,html_url:'https://github.com/'+SANDBOX_REPO+'/issues/77',labels:[]}},{issueBody:{number:77,html_url:'https://github.com/other/repo/issues/77',labels:[{name:'correction'},{name:'contribution'}]}}]){
    const mock=githubMock(opts);assert.deepEqual(await write(mock),{state:'uncertain'});assert.equal(mock.posts(),1);assert.equal(mock.calls.at(-1).method,'DELETE');
  }
});
test('malformed private key fails closed without API contact',async()=>{
  const mock=githubMock();assert.deepEqual(await createSandboxIssue(FIXTURE_ENV,'feedback',draftFor('feedback'),crypto.randomUUID(),{fetcher:mock.fetcher}),{state:'retryable'});assert.equal(mock.calls.length,0);
});

test('dedupe secret changes fail closed until maintainers reconcile the ledger',async t=>{
  const f=fixture(t),receipt=crypto.randomUUID();await payload(await f.send('feedback',{receipt}),201);
  const rotated={DEDUPE_SECRET:'a-different-long-secret-should-never-reopen-the-queue'};
  assert.equal((await f.send('feedback',{receipt},rotated)).status,503);
  assert.equal((await f.send('feedback',{},rotated)).status,503);assert.equal(f.calls(),1);
  assert.equal((await payload(await f.send('feedback',{receipt}),200)).issue,1);
});
test('failed reservation transaction rolls back attempt and digest together',async t=>{
  const f=fixture(t),sql=f.storage.ctx.storage.sql,exec=sql.exec.bind(sql),receipt=crypto.randomUUID();
  sql.exec=(query,...args)=>{if(query.startsWith('INSERT INTO submissions'))throw Error('simulated SQL failure');return exec(query,...args);};
  assert.equal((await f.send('correction',{receipt})).status,503);assert.equal(f.calls(),0);
  assert.equal(f.storage.db.prepare('SELECT COUNT(*) AS n FROM attempts').get().n,0);
  assert.equal(f.storage.db.prepare('SELECT COUNT(*) AS n FROM ledger_config').get().n,0);
  sql.exec=exec;await payload(await f.send('correction',{receipt}),201);assert.equal(f.calls(),1);
});
test('full native route → real writer → mocked GitHub with persistent receipt for all five forms',async t=>{
  const mock=githubMock();
  const f=fixture(t,{writer:(env,kind,draft,receipt)=>createSandboxIssue(env,kind,draft,receipt,{fetcher:mock.fetcher,signer:async()=> 'mock-jwt'})});
  for(const kind of Object.keys(EXAMPLES)){
    const receipt=crypto.randomUUID();await payload(await f.send(kind,{receipt}),201);await payload(await f.send(kind,{receipt}),200);
  }
  assert.equal(mock.posts(),5);assert.equal(f.calls(),5);
});
test('GitHub response body timeout after POST aborts and stays uncertain',async()=>{
  const mock=githubMock();let signal;
  const fetcher=async(url,opts)=>{
    if(new URL(url).pathname===repoPath+'/issues'&&opts.method==='POST'){
      signal=opts.signal;return {status:201,ok:true,json:()=>new Promise(()=>{})};
    }
    return mock.fetcher(url,opts);
  };
  assert.deepEqual(await createSandboxIssue(FIXTURE_ENV,'feedback',draftFor('feedback'),crypto.randomUUID(),{fetcher,signer:async()=> 'mock-jwt'}),{state:'uncertain'});
  assert.equal(signal.aborted,true);assert.equal(mock.calls.at(-1).method,'DELETE');
});

test('diagnostics are fixed codes and preserve receipt safety',async t=>{
  const f=fixture(t);
  const verify=async(r,status,code)=>{
    assert.equal(r.status,status);
    assert.equal(r.headers.get('X-Arsenal-Diagnostic'),code);
    assert.equal(r.headers.get('Access-Control-Expose-Headers'),'X-Arsenal-Diagnostic');
    return r.json();
  };
  await verify(await f.send('feedback',{}, {GATEWAY_ENABLED:'false'}),503,'GW-DISABLED');
  await verify(await f.send('feedback',{}, {GITHUB_PRIVATE_KEY:''}),503,'GW-CONFIG');
  await verify(await f.send('feedback',{}, {CORRECTION_LIMITER:undefined}),503,'GW-ADMISSION');
  await verify(await f.send('feedback',{body:'{'}),400,'GW-BODY');
  await verify(await f.send('feedback',{body:{kind:'invalid',details:'test diagnostic'}}),400,'GW-DRAFT');
  await verify(await f.send('feedback',{token:'correction:wrong-action'}),403,'GW-CHALLENGE-ACTION');
  const receipt=crypto.randomUUID();
  const lost=await verify(await f.send('feedback',{receipt},{SUBMISSION_LEDGER:{idFromName:()=>1,get:()=>({fetch:async()=>{throw Error('private details');}})}}),503,'GW-LEDGER');
  assert.equal(lost.state,'uncertain');assert.equal(lost.receipt,receipt);
  assert.ok(!JSON.stringify(lost).includes('private details'));assert.equal(f.calls(),0);
  const retry=fixture(t,{writer:async()=>({state:'retryable'})});
  const b=await verify(await retry.send('feedback',{receipt}),503,'GW-QUEUE-PREWRITE');
  assert.equal(b.state,'retryable');assert.equal(b.receipt,receipt);
  const done=await f.send('feedback',{receipt});
  assert.equal(done.status,201);assert.equal(done.headers.get('X-Arsenal-Diagnostic'),null);
  assert.equal((await done.json()).receipt,receipt);
});
