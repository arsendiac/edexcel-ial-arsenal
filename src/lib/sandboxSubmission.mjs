/* Sandbox only. No raw contribution content is persisted. Receipts survive reloads. */
/* Public build values must be set explicitly for the isolated sandbox.
   Empty/invalid values always keep submission disabled. Never include secrets. */
const validHttps = value => { try { const u=new URL(value); return u.protocol==='https:'&&u.username===''&&u.password===''&&!u.search&&!u.hash; } catch { return false; } };
export function sandboxConfiguration(env={}) {
  const origin=env.PUBLIC_SANDBOX_ORIGIN||'';
  const endpoint=env.PUBLIC_SANDBOX_ENDPOINT||'';
  const siteKey=env.PUBLIC_SANDBOX_TURNSTILE_SITE_KEY||'';
  let parsedOrigin,parsedEndpoint;
  if(!validHttps(origin)||!validHttps(endpoint)||!/^[A-Za-z0-9_-]{8,128}$/.test(siteKey))return null;
  try {parsedOrigin=new URL(origin);parsedEndpoint=new URL(endpoint);}catch{return null;}
  if(origin!==parsedOrigin.origin||endpoint!==parsedEndpoint.origin||origin===endpoint)return null;
  return {origin,endpoint,siteKey};
}
const configured=sandboxConfiguration({
  PUBLIC_SANDBOX_ORIGIN:import.meta.env.PUBLIC_SANDBOX_ORIGIN,
  PUBLIC_SANDBOX_ENDPOINT:import.meta.env.PUBLIC_SANDBOX_ENDPOINT,
  PUBLIC_SANDBOX_TURNSTILE_SITE_KEY:import.meta.env.PUBLIC_SANDBOX_TURNSTILE_SITE_KEY
});
export const SANDBOX_ORIGIN=configured?.origin||'';
export const SANDBOX_ENDPOINT=configured?.endpoint||'';
export const SITE_KEY=configured?.siteKey||'';
const kinds=['correction','resource','mcq-explanation','recall','feedback'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function sandboxAllowed(enabled,origin,config=configured){return enabled===true&&!!config&&origin===config.origin;}
export function correctionPayload(paper,input){
  if(input.credit==='My GitHub username')throw Error('Choose anonymous or named credit for account-free submission.');
  const name=input.credit==='The name below'?input.name.trim():'';
  if(name.length>40)throw Error('Use a name of up to 40 characters for sandbox submission.');
  return {paper:paper.trim().toUpperCase(),part:input.part.trim().toLowerCase(),what:input.what,
    answer:input.what==='The MCQ answer is wrong'?input.answer:'',
    topics:input.what==='The topic tags are wrong'?input.topics:'',
    details:input.details,name};
}
const keys={resource:['subject','points','url','title','type','creator','time','why','checks','credit','name'],
  'mcq-explanation':['paper','part','idea','right','wrong_A','wrong_B','wrong_C','wrong_D','checks','credit','name'],
  recall:['resource','checks','credit','name'],feedback:['kind','details','page']};
export function suggestionPayload(kind,fields,questions=[]){
  if(!Object.hasOwn(keys,kind))throw Error('Unknown contribution type.');
  const data=Object.fromEntries(keys[kind].map(k=>[k,fields[k]??'']));
  if(kind!=='feedback'){
    if(data.credit==='My GitHub username')throw Error('Choose anonymous or named credit for account-free submission.');
    if(data.credit!=='The name below')data.name='';
  }
  if(kind==='recall')data.questions=questions.map(q=>({
    kind:q.kind,q:q.q,answer:q.kind==='card'?q.answer:'',
    options:q.kind==='mcq'?q.options.slice():[],correct:q.kind==='mcq'?q.correct:-1,why:q.why
  }));
  return data;
}
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
export async function receiptKey(kind,payload,cryptoImpl=crypto){
  if(!kinds.includes(kind))throw Error('Unknown contribution type.');
  const bytes=new TextEncoder().encode(JSON.stringify([kind,canonical(payload)]));
  const hash=new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',bytes));
  return 'arsenal-sandbox-v1:'+Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
}
export function readReceipt(storage,key){
  const raw=storage.getItem(key);if(raw===null)return null;
  const r=JSON.parse(raw);
  if(!r||!uuid.test(r.receipt)||!['pending','received','uncertain','retryable','blocked'].includes(r.state)||
      (r.state==='received'&&(!Number.isSafeInteger(r.issue)||r.issue<=0)))throw Error('Stored receipt cannot be verified. Do not send again.');
  return r;
}
export function reserveReceipt(storage,key,newId){
  const old=readReceipt(storage,key);
  if(old&&(old.state==='received'||old.state==='blocked'))return old;
  const receipt=old?.receipt??newId();
  if(!uuid.test(receipt))throw Error('Could not generate a submission receipt.');
  const record={receipt,state:'pending'};
  storage.setItem(key,JSON.stringify(record));
  if(readReceipt(storage,key)?.receipt!==receipt)throw Error('Could not save the submission receipt.');
  return record;
}
export function interpretReply(status,data,receipt){
  if((status===200||status===201)&&data?.ok===true&&data.submitted===true&&data.mode==='sandbox'&&
    data.state==='received'&&data.receipt===receipt&&Number.isSafeInteger(data.issue)&&data.issue>0)
    return {receipt,state:'received',issue:data.issue};
  if(status===409&&['duplicate','conflict'].includes(data?.state))return {receipt,state:'blocked'};
  if(status===503&&data?.state==='retryable'&&data.receipt===receipt)return {receipt,state:'retryable'};
  if([400,403,429].includes(status)||status===409&&data?.state==='replay')return {receipt,state:'retryable'};
  return {receipt,state:'uncertain'};
}
// Persist only allowlisted diagnostic codes, never upstream bodies or exception messages.
const diagnostics=new Set(['GW-DISABLED','GW-CONFIG','GW-VALIDATOR','GW-ADMISSION','GW-BODY','GW-DRAFT','GW-CHALLENGE','GW-CHALLENGE-TOKEN','GW-CHALLENGE-TIMEOUT','GW-CHALLENGE-NETWORK','GW-CHALLENGE-HTTP','GW-CHALLENGE-JSON','GW-CHALLENGE-RESPONSE','GW-CHALLENGE-SECRET','GW-CHALLENGE-EXPIRED','GW-CHALLENGE-REJECTED','GW-CHALLENGE-SERVICE','GW-CHALLENGE-HOSTNAME','GW-CHALLENGE-ACTION','GW-DIGEST','GW-LEDGER','GW-LEDGER-REPLY','GW-QUEUE-PREWRITE','CLIENT-NETWORK','CLIENT-TIMEOUT','CLIENT-JSON']);
export function safeSubmissionDiagnostic(value){
  return typeof value==='string'&&(diagnostics.has(value)||/^CLIENT-HTTP-[1-5][0-9]{2}$/.test(value))?value:'';
}
export async function sendContribution({kind,payload,key,token,storage,fetcher=fetch,newId=()=>crypto.randomUUID(),timeout=90000,config=configured}){
  if(!config||!sandboxConfiguration({PUBLIC_SANDBOX_ORIGIN:config.origin,PUBLIC_SANDBOX_ENDPOINT:config.endpoint,PUBLIC_SANDBOX_TURNSTILE_SITE_KEY:config.siteKey}))throw Error('Sandbox submission is not configured.');
  if(!kinds.includes(kind)||typeof token!=='string'||!token||token.length>2048||/\s/.test(token))throw Error('Complete the security challenge first.');
  const record=reserveReceipt(storage,key,newId);
  if(record.state==='received'||record.state==='blocked')return record;
  const {receipt}=record;
  let result={receipt,state:'uncertain'},timer;
  let phase='CLIENT-NETWORK';
  const controller=new AbortController();
  try{
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('timeout'));},timeout);});
    const operation=(async()=>{
      const response=await fetcher(config.endpoint+'/submit/'+kind,{method:'POST',credentials:'omit',redirect:'error',
        cache:'no-store',signal:controller.signal,headers:{'Content-Type':'application/json','X-Turnstile-Token':token,'X-Submission-ID':receipt},body:JSON.stringify(payload)});
      phase='CLIENT-JSON';
      const diagnostic=safeSubmissionDiagnostic(response.headers?.get?.('X-Arsenal-Diagnostic'));
      const next=interpretReply(response.status,await response.json(),receipt);
      if(next.state!=='received')next.diagnostic=diagnostic||safeSubmissionDiagnostic('CLIENT-HTTP-'+response.status)||'CLIENT-JSON';
      return next;
    })();
    result=await Promise.race([operation,deadline]);
  }catch{
    // A transport/response failure is not proof that no issue was written.
    result={receipt,state:'uncertain',diagnostic:controller.signal.aborted?'CLIENT-TIMEOUT':phase};
  }
  finally{clearTimeout(timer);}
  // If persistence fails, the earlier pending record still retains the receipt.
  try{
    const latest=readReceipt(storage,key);
    if(latest?.receipt===receipt&&latest.state==='received')return latest;
    if(latest?.receipt===receipt)storage.setItem(key,JSON.stringify(result));
  }catch{}
  return result;
}
