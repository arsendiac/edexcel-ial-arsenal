// Native Node SQLite adapter for the documented Durable Object SQL interface.
// This tests actual transactions and persistence, not the Cloudflare runtime itself.
import { DatabaseSync } from 'node:sqlite';
export function openTestStorage(path=':memory:'){
  const db=new DatabaseSync(path);
  const storage={sql:{exec(query,...args){
    const stmt=db.prepare(query);
    if(/^\s*(?:SELECT|PRAGMA)\b/i.test(query))return {toArray:()=>stmt.all(...args)};
    stmt.run(...args);return {toArray:()=>[]};
  }},transactionSync(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}
  },async sync(){/* each SQLite transaction is committed before this resolves */}};
  return {ctx:{storage},db,close:()=>db.close()};
}
export function namespace(ledger){
  return {idFromName(name){if(name!=='arsenal-contributions-sandbox-v1')throw Error('Unexpected object name');return name;},
    get(){return {fetch:(url,init)=>ledger.fetch(new Request(url,init))};}};
}
export const ORIGIN='https://issue-8-contributions-only.ial-arsenal-dev.pages.dev';
export const FIXTURE_ENV=Object.freeze({GATEWAY_ENABLED:'true',SANDBOX_SUBMISSION_ENABLED:'true',
  GITHUB_PRIVATE_KEY:'synthetic-key',DEDUPE_SECRET:'local-mock-only-012345678901234567890123456789',
  TURNSTILE_SECRET:'synthetic-turnstile',CORRECTION_LIMITER:{limit:async()=>({success:true})}});
export const EXAMPLES={
  correction:{paper:'WPH11_2020_01',part:'2',what:'Something else',details:'The diagram needs checking.'},
  resource:{subject:'Physics',points:'1.1',url:'https://example.org/video',title:'Momentum video',type:'Video',creator:'Teacher',why:'Explains the conservation of momentum.',checks:'yes',credit:"Don't credit me"},
  'mcq-explanation':{paper:'WPH11_2020_01',part:'2',right:'The answer follows from conservation of momentum.',wrong_A:'This confuses force and momentum.',checks:'yes',credit:"Don't credit me"},
  recall:{resource:'r12',questions:[{kind:'card',q:'What is momentum?',answer:'Mass times velocity.'},{kind:'mcq',q:'Which is a unit of force?',options:['N','J','','',''],correct:0}],checks:'yes',credit:"Don't credit me"},
  feedback:{kind:'An idea',details:'Add a revision filter.'}
};
export function submission(kind,{body=EXAMPLES[kind],receipt=crypto.randomUUID(),token=kind+':'+crypto.randomUUID(),headers={},method='POST'}={}){
  return new Request('https://sandbox.invalid/submit/'+kind,{method,headers:{Origin:ORIGIN,'Content-Type':'application/json','X-Submission-ID':receipt,'X-Turnstile-Token':token,'CF-Connecting-IP':'192.0.2.1',...headers},...(method==='POST'?{body:typeof body==='string'||body instanceof Uint8Array?body:JSON.stringify(body)}:{})});
}
// The token prefix is just a local test fixture; it never substitutes for actual Siteverify in deployed code.
export async function fakeSiteverify(url,opts){
  if(url!=='https://challenges.cloudflare.com/turnstile/v0/siteverify'||opts.method!=='POST'||opts.redirect!=='error')throw Error('Unexpected verification request');
  const body=JSON.parse(opts.body);
  if(body.secret!==FIXTURE_ENV.TURNSTILE_SECRET||body.remoteip!=='192.0.2.1')throw Error('Unexpected challenge payload');
  return Response.json({success:true,hostname:new URL(ORIGIN).hostname,action:body.response.split(':')[0]});
}
