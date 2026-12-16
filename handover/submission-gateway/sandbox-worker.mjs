import { createWorker } from './worker.mjs';
import { ISSUE_KINDS, RECEIPT_RE, validDraft } from './sandbox-issue.mjs';
export { SubmissionLedger } from './sandbox-ledger.mjs';

const ORIGIN='https://issue-8-contributions-only.ial-arsenal-dev.pages.dev';
const LEDGER='arsenal-contributions-sandbox-v1';
const encoder=new TextEncoder();
async function digest(secret,value){
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(value)));
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}

// Separate entry point. The existing validation-only Worker is unchanged.
export function createSandboxWorker(fetcher=fetch){
  const validator=createWorker(fetcher);
  return {async fetch(request,env){
    const headers={'Cache-Control':'no-store','Vary':'Origin','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'};
    // Fixed diagnostic stages only; no exception messages, tokens or raw contents.
    const respond=(data,status=200,diagnostic)=>{
      if(diagnostic)headers['X-Arsenal-Diagnostic']=diagnostic;
      return new Response(JSON.stringify(data),{status,headers});
    };
    const fail=diagnostic=>respond({ok:false,submitted:false,error:'Sandbox submission is unavailable.'},503,diagnostic);
    if(request.headers.get('Origin')!==ORIGIN)return respond({error:'Origin not allowed.'},403);
    headers['Access-Control-Allow-Origin']=ORIGIN;
    headers['Access-Control-Expose-Headers']='X-Arsenal-Diagnostic';
    const match=/^\/submit\/([a-z-]+)$/.exec(new URL(request.url).pathname);
    const kind=match?.[1];
    if(!ISSUE_KINDS.includes(kind))return respond({error:'Not found.'},404);
    if(request.method==='OPTIONS'){
      headers['Access-Control-Allow-Methods']='POST, OPTIONS';
      headers['Access-Control-Allow-Headers']='Content-Type, X-Turnstile-Token, X-Submission-ID';
      headers['Access-Control-Max-Age']='600';
      return new Response(null,{status:204,headers});
    }
    if(request.method!=='POST')return respond({error:'Method not allowed.'},405);
    if(env?.GATEWAY_ENABLED!=='true'||env?.SANDBOX_SUBMISSION_ENABLED!=='true')return fail('GW-DISABLED');
    if(typeof env?.GITHUB_PRIVATE_KEY!=='string'||!env.GITHUB_PRIVATE_KEY.trim()||
       typeof env?.DEDUPE_SECRET!=='string'||env.DEDUPE_SECRET.length<32||
       typeof env?.SUBMISSION_LEDGER?.idFromName!=='function'||typeof env.SUBMISSION_LEDGER.get!=='function')return fail('GW-CONFIG');
    // Exact edge IP blocklist, deliberately separate from any client-supplied forwarding header.
    if(typeof env.SANDBOX_BLOCKED_IPS==='string' && env.SANDBOX_BLOCKED_IPS.split(',').map(s=>s.trim()).filter(Boolean).includes(request.headers.get('CF-Connecting-IP')))
      return respond({error:'Submission not permitted.'},403);
    const receipt=request.headers.get('X-Submission-ID');
    if(!receipt||!RECEIPT_RE.test(receipt))return respond({error:'Invalid submission receipt.'},400);
    const token=request.headers.get('X-Turnstile-Token');
    // The same existing validation, IP rate limit, body bounds and challenge verification run
    // before the durable ledger can be touched. Never trust a client-generated draft.
    const url=new URL(request.url);url.pathname='/validate/'+kind;url.search='';
    let validation, data, stage='GW-VALIDATOR';
    try{
      validation=await validator.fetch(new Request(url,request),env,value=>{stage=value;});
      data=await validation.json();
    }catch{return fail(stage);}
    if(!validation.ok){
      const retry=validation.headers.get('Retry-After');if(retry)headers['Retry-After']=retry;
      return respond(data,validation.status,stage);
    }
    if(data?.ok!==true||data.submitted!==false||data.mode!=='dry-run'||!validDraft(kind,data.draft))
      return respond({error:'Check the contribution text.'},400,'GW-DRAFT');
    stage='GW-DIGEST';
    try{
      const [fingerprint,proof,keyId]=await Promise.all([
        digest(env.DEDUPE_SECRET,JSON.stringify(['draft-v1',kind,data.draft.title,data.draft.body,data.draft.labels])),
        digest(env.DEDUPE_SECRET,JSON.stringify(['proof-v1',token])),
        digest(env.DEDUPE_SECRET,'ledger-key-v1')
      ]);
      stage='GW-LEDGER';
      const ns=env.SUBMISSION_LEDGER;
      const stub=ns.get(ns.idFromName(LEDGER));
      const result=await stub.fetch('https://ledger.invalid/claim',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({kind,draft:data.draft,receipt,digest:fingerprint,proof,keyId})});
      stage='GW-LEDGER-REPLY';
      const payload=await result.json();
      return respond(payload,result.status,result.ok?undefined:payload?.state==='retryable'?'GW-QUEUE-PREWRITE':'GW-LEDGER-REPLY');
    }catch{
      // A lost connection to the ledger can occur after a successful issue POST.
      return respond({ok:false,submitted:false,state:'uncertain',receipt,error:'Could not confirm receipt. Retry only with the same receipt and a fresh challenge.'},503,stage);
    }
  }};
}
export default createSandboxWorker();
