import assert from 'node:assert/strict';
import { createWorker } from './worker.mjs';
const origin='https://issue-8-contributions-only.ial-arsenal-dev.pages.dev';
const hostname='issue-8-contributions-only.ial-arsenal-dev.pages.dev';
const env={GATEWAY_ENABLED:'true',TURNSTILE_SECRET:'mock-secret',CORRECTION_LIMITER:{limit:async()=>({success:true})}};
const common={checks:'yes',credit:"Don't credit me"};
const inputs={
 correction:{paper:'WPH11_2020_01',part:'2',what:'Something else',details:'The diagram needs checking.'},
 resource:{...common,subject:'Physics',points:'1.1',url:'https://example.org/video',title:'Momentum video',type:'Video',creator:'Teacher',why:'Explains the conservation of momentum.'},
 'mcq-explanation':{...common,paper:'WPH11_2020_01',part:'2',right:'The answer follows from conservation of momentum.',wrong_A:'This confuses force and momentum.'},
 recall:{...common,resource:'r12',questions:[{kind:'card',q:'What is momentum?',answer:'Mass times velocity.'}]},
 feedback:{kind:'An idea',details:'Add a revision filter.'}
};
let checks=0,calls=0;
const check=(ok,label)=>{assert.ok(ok,label);checks++};
const request=(kind,body=inputs[kind],extra={},method='POST')=>new Request('https://example.invalid/validate/'+kind,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','X-Turnstile-Token':'token','Content-Type':'application/json',...extra},...(method==='POST'?{body:typeof body==='string'?body:JSON.stringify(body)}:{})});
const make=(action,host=hostname)=>createWorker(async(url,opts)=>{
 calls++;
 check(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify'&&opts.redirect==='error','only fixed Siteverify endpoint');
 return new Response(JSON.stringify({success:true,hostname:host,action}));
});
for(const kind of Object.keys(inputs)){
 const w=make(kind);
 let r=await w.fetch(request(kind),env), b=await r.json();
 check(r.status===200&&b.mode==='dry-run'&&b.submitted===false,'protected '+kind);
 check(r.headers.get('Access-Control-Allow-Origin')===origin&&r.headers.get('Cache-Control')==='no-store','exact CORS and no cache');
 check(!JSON.stringify(b).includes('mock-secret'),'no secret');
 const before=calls;
 r=await w.fetch(request(kind),{...env,GATEWAY_ENABLED:'false'});
 check(r.status===503&&calls===before,'kill switch');
 r=await w.fetch(request(kind),{...env,CORRECTION_LIMITER:{limit:async()=>({success:false})}});
 check(r.status===429&&calls===before,'rate limit before verification');
 r=await w.fetch(request(kind,{...inputs[kind],labels:['approved']}),env);
 check(r.status===400&&calls===before,'unknown field before verification');
 r=await make('different-action').fetch(request(kind),env);
 check(r.status===403,'wrong action denied');
 r=await make(kind,'unrelated.invalid').fetch(request(kind),env);
 check(r.status===403,'wrong hostname denied');
 r=await w.fetch(request(kind,inputs[kind],{Origin:'https://untrusted.invalid'}),env);
 check(r.status===403&&r.headers.get('Access-Control-Allow-Origin')===null,'wrong origin denied');
 r=await w.fetch(request(kind,undefined,{},'OPTIONS'),env);
 check(r.status===204&&r.headers.get('Access-Control-Allow-Headers').includes('X-Turnstile-Token'),'preflight');
}
const w=make('recall');
check((await w.fetch(request('recall',JSON.stringify(inputs.recall).padEnd(32768,' ')),env)).status===200,'recall byte cap accepts boundary');
check((await w.fetch(request('recall',JSON.stringify(inputs.recall).padEnd(32769,' ')),env)).status===413,'recall byte cap rejects overflow');
check((await make('feedback').fetch(request('feedback',JSON.stringify(inputs.feedback).padEnd(8193,' ')),env)).status===413,'other routes retain 8 KiB cap');
check((await w.fetch(request('submit'),env)).status===404,'no submission route');
console.log(checks+' protected multi-form route checks passed');
