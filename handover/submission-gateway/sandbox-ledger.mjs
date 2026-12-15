import { createSandboxIssue, validDraft, RECEIPT_RE } from './sandbox-issue.mjs';

const HASH=/^[0-9a-f]{64}$/;
const DAY_LIMIT=30;
const TOTAL_LIMIT=500;
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const unavailable=()=>json({ok:false,submitted:false,error:'Sandbox submission is unavailable.'},503);
const conflict=(state,error)=>json({ok:false,submitted:false,state,error},409);

// One SQLite-backed Durable Object (fixed ID) serializes claims across the whole sandbox.
// Stores only HMAC digests, receipts, timestamps, states and issue numbers; never raw submissions,
// challenge tokens or IP addresses. Permanent sandbox reservation cap bounds storage.
export class SubmissionLedger {
  constructor(ctx,env,writeIssue=createSandboxIssue,now=()=>Date.now()){
    this.storage=ctx.storage;this.sql=ctx.storage.sql;this.env=env;this.writeIssue=writeIssue;this.now=now;
    this.sql.exec('CREATE TABLE IF NOT EXISTS submissions (receipt TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, state TEXT NOT NULL, number INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS attempts (proof TEXT PRIMARY KEY, receipt TEXT NOT NULL, day INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS attempts_day ON attempts(day)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS ledger_config (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
  }
  row(query,...args){return this.sql.exec(query,...args).toArray()[0];}
  claim({receipt,digest,proof,keyId}){
    const day=Math.floor(this.now()/86400000);
    return this.storage.transactionSync(()=>{
      const configured=this.row("SELECT value FROM ledger_config WHERE name='key-id'");
      if(configured && configured.value!==keyId)return {state:'key-changed'};
      if(!configured)this.sql.exec("INSERT INTO ledger_config(name,value) VALUES('key-id',?)",keyId);
      const prior=this.row('SELECT * FROM submissions WHERE receipt=?',receipt);
      if(prior && prior.digest!==digest)return {state:'conflict'};
      const other=this.row('SELECT receipt FROM submissions WHERE digest=?',digest);
      if(other && other.receipt!==receipt)return {state:'duplicate'};
      if(prior && prior.state!=='retryable')return {state:prior.state,number:prior.number,repeat:true};
      if(this.row('SELECT receipt FROM attempts WHERE proof=?',proof))return {state:'replay'};
      if(this.row('SELECT COUNT(*) AS n FROM attempts WHERE day=?',day).n>=DAY_LIMIT ||
         this.row('SELECT COUNT(*) AS n FROM attempts').n>=TOTAL_LIMIT)return {state:'limited'};
      this.sql.exec('INSERT INTO attempts(proof,receipt,day) VALUES(?,?,?)',proof,receipt,day);
      if(prior)this.sql.exec("UPDATE submissions SET state='pending' WHERE receipt=? AND state='retryable'",receipt);
      else this.sql.exec("INSERT INTO submissions(receipt,digest,state) VALUES(?,?,'pending')",receipt,digest);
      return {state:'reserved'};
    });
  }
  finish(receipt,result){
    const state=result?.state==='created'&&Number.isSafeInteger(result.number)&&result.number>0?'created':
      result?.state==='retryable'?'retryable':'uncertain';
    const number=state==='created'?result.number:null;
    this.storage.transactionSync(()=>{
      this.sql.exec("UPDATE submissions SET state=?,number=? WHERE receipt=? AND state='pending'",state,number,receipt);
    });
    return {state,number};
  }
  answer(result,receipt){
    switch(result.state){
      case 'created':return json({ok:true,submitted:true,mode:'sandbox',state:'received',receipt,issue:result.number},result.repeat?200:201);
      case 'pending':return conflict('pending','This receipt is still pending. Retry the same receipt with a fresh challenge; do not make a new submission.');
      case 'uncertain':return conflict('uncertain','The submission may have arrived. Keep this receipt for maintainer review; do not submit again.');
      case 'duplicate':return conflict('duplicate','An identical contribution is already reserved or received.');
      case 'conflict':return conflict('conflict','This receipt belongs to a different contribution.');
      case 'replay':return conflict('replay','Complete a fresh security challenge.');
      case 'key-changed':return unavailable();
      case 'limited':return json({ok:false,submitted:false,state:'limited',error:'Sandbox submission quota reached.'},429);
      case 'retryable':return json({ok:false,submitted:false,state:'retryable',receipt,error:'Could not contact the review queue. Retry this receipt with a fresh challenge.'},503);
      default:return unavailable();
    }
  }
  async fetch(request){
    if(this.env?.GATEWAY_ENABLED!=='true'||this.env?.SANDBOX_SUBMISSION_ENABLED!=='true')return unavailable();
    // This address is reachable only through the binding; never publish this object as an HTTP origin.
    if(request.method!=='POST'||new URL(request.url).pathname!=='/claim')return json({error:'Not found.'},404);
    let input;
    try{input=await request.json();}catch{return json({error:'Invalid request.'},400);}
    if(!input||Object.keys(input).some(k=>!['kind','draft','receipt','digest','proof','keyId'].includes(k))||
       typeof input.receipt!=='string'||!RECEIPT_RE.test(input.receipt)||typeof input.digest!=='string'||!HASH.test(input.digest)||
       typeof input.proof!=='string'||!HASH.test(input.proof)||
       typeof input.keyId!=='string'||!HASH.test(input.keyId)||!validDraft(input.kind,input.draft))return json({error:'Invalid request.'},400);
    let claim;
    try{claim=this.claim(input);}catch{return unavailable();}
    if(claim.state!=='reserved')return this.answer(claim,input.receipt);
    // Ensure reservation is durable before any external side effect. A failed sync leaves no safe
    // opportunity to write. A crash after this point leaves pending/uncertain, never auto-replayed.
    try{await this.storage.sync();}catch{return unavailable();}
    let result;
    try{result=await this.writeIssue(this.env,input.kind,input.draft,input.receipt);}catch{result={state:'uncertain'};}
    try{
      const finished=this.finish(input.receipt,result);
      await this.storage.sync();
      return this.answer(finished,input.receipt);
    }catch{return conflict('uncertain','The submission may have arrived. Keep this receipt for maintainer review; do not submit again.');}
  }
}
