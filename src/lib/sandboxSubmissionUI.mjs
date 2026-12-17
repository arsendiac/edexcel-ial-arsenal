import { sandboxAllowed, receiptKey, readReceipt, sendContribution, safeSubmissionDiagnostic } from './sandboxSubmission.mjs';
// Use Cloudflare's explicit onload callback, rather than assuming the script's
// DOM load event means the API is initialized. A shared promise prevents duplicates.
export function createTurnstileLoader(win, doc, {timeout=25000, setTimer=setTimeout, clearTimer=clearTimeout}={}){
  let pending, cached, sequence=0;
  const getApi=()=>typeof win.turnstile?.render==='function'&&typeof win.turnstile?.remove==='function'?win.turnstile:null;
  return function load(){
    if(pending)return pending;
    if(cached&&cached===getApi())return Promise.resolve(cached);
    pending=new Promise((resolve,reject)=>{
      let script, timer, settled=false, loaded=false, callbackName;
      const clean=()=>{
        clearTimer(timer);
        doc.removeEventListener('securitypolicyviolation',onPolicy);
        if(script){script.onload=null;script.onerror=null;}
        if(callbackName&&win[callbackName]===onReady)delete win[callbackName];
      };
      const fail=code=>{
        if(settled)return;
        settled=true;clean();script?.remove();reject(Error(code));
      };
      function onReady(){
        if(settled)return;
        const api=getApi();
        if(!api)return;
        settled=true;cached=api;clean();resolve(api);
      }
      function onPolicy(event){
        const uri=String(event.blockedURI||'');
        if(event.disposition==='report')return;
        if(uri==='https://challenges.cloudflare.com'||uri.startsWith('https://challenges.cloudflare.com/'))fail('TS-CSP');
      }
      // The explicit onload callback is the readiness signal. Calling ready()
      // on an async/defer script can throw before that callback runs.
      try{
        doc.addEventListener('securitypolicyviolation',onPolicy);
        timer=setTimer(()=>fail(loaded?'TS-INIT-TIMEOUT':'TS-LOAD-TIMEOUT'),timeout);
        if(getApi()){loaded=true;onReady();return;}
        do{callbackName='__arsenalTurnstileReady'+(++sequence);}while(callbackName in win);
        win[callbackName]=onReady;
        script=doc.createElement('script');
        script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload='+callbackName;
        script.async=true;
        script.onerror=()=>fail('TS-LOAD');
        script.onload=()=>{loaded=true;};
        doc.head.append(script);
      }catch{fail('TS-INIT');}
    }).finally(()=>{pending=undefined;});
    return pending;
  };
}
const sharedLoaders = new WeakMap();
function loadTurnstile(win, doc){
  if(!sharedLoaders.has(doc))sharedLoaders.set(doc,createTurnstileLoader(win,doc));
  return sharedLoaders.get(doc)();
}
export function turnstileFailure(code){
  const value=String(code??'');
  const local={
    'TS-CSP':'The page security policy blocked the challenge.',
    'TS-LOAD':'The challenge script could not load. Check your connection or content blockers.',
    'TS-LOAD-TIMEOUT':'The challenge script took too long to load.',
    'TS-INIT':'The challenge API could not initialize.',
    'TS-INIT-TIMEOUT':'The challenge script loaded but its API did not become ready.',
    'TS-RENDER':'The challenge widget could not render.',
    'TS-UNSUPPORTED':'This browser is not supported by the challenge.',
    'TS-INTERACTION-TIMEOUT':'The challenge timed out.',
    'TS-EXPIRED':'The challenge expired.',
    'TS-TOKEN':'The challenge returned no usable verification.'
  };
  const numeric=/^\d{6}$/.test(value);
  const known=Object.hasOwn(local,value);
  const hint=numeric?({
    '110100':'The configured site key is invalid.',
    '110110':'The configured site key was not found.',
    '110200':'This hostname is not authorized for the challenge.',
    '110600':'The challenge timed out.',
    '110620':'The challenge interaction timed out.',
    '200100':'Check your device clock or cached page.',
    '200500':'The challenge iframe could not load. Check your connection or content blockers.',
    '400020':'The configured site key is invalid.',
    '400021':'The challenge site key domain does not match.',
    '400070':'The challenge site key is disabled.'
  }[value]||'The security challenge failed.'):(known?local[value]:'The security challenge failed.');
  return hint+' ('+(numeric||known?value:'TS-CHALLENGE')+'). No contribution sent. Verify again.';
}
export function mountSandboxSubmission(dialog,enabled,signal,config){
  const doc=dialog.ownerDocument,win=doc.defaultView;
  const allowed=sandboxAllowed(enabled,win.location.origin,config);
  const listenerOptions=signal?{signal}:undefined;
  const box=dialog.querySelector('[data-sandbox-submit]');
  const challenge=box.querySelector('[data-sandbox-challenge]');
  const start=box.querySelector('[data-sandbox-start]');
  const send=box.querySelector('[data-sandbox-send]');
  const status=box.querySelector('[data-sandbox-status]');
  let generation=0,challengeGeneration=0,current,token='',widget,api,busy=false;
  const remove=()=>{challengeGeneration++;if(widget!==undefined){try{api.remove(widget);}catch{}widget=undefined;}challenge.replaceChildren();token='';send.disabled=true;};
  const reset=()=>{generation++;current=undefined;busy=false;remove();box.hidden=true;start.hidden=false;start.disabled=!allowed;send.hidden=true;status.textContent='';};
  function show(record){
    if(!record){status.textContent='Test submission: goes only to the private review sandbox. Nothing is published.';return;}
    const diagnostic=safeSubmissionDiagnostic(record.diagnostic);
    const suffix=' Receipt: '+record.receipt+'.'+(diagnostic?' Diagnostic: '+diagnostic+'.':'');
    if(record.state==='received'){status.textContent='Received in private sandbox (issue '+record.issue+'). Not published or approved.'+suffix;start.hidden=true;send.hidden=true;}
    else if(record.state==='blocked'){status.textContent='An identical contribution is already reserved, or this receipt conflicts. Do not create another submission.'+suffix;start.hidden=true;send.hidden=true;}
    else if(record.state==='pending'||record.state==='uncertain'){status.textContent='Delivery is not confirmed. Check or retry only this same receipt with a fresh security challenge.'+suffix;start.textContent='Check / retry same receipt';}
    else{status.textContent='Submission not confirmed. You may retry this same receipt with a fresh challenge; check your draft if needed.'+suffix;start.textContent='Retry same receipt';}
  }
  const prepare=async(kind,payload)=>{
    reset();if(!allowed)return;
    const g=generation;box.hidden=false;start.disabled=true;start.textContent='Verify security challenge';
    try{
      const key=await receiptKey(kind,payload,win.crypto);
      if(g!==generation)return;
      const stored=readReceipt(win.localStorage,key);
      current={kind,payload,key};show(stored);start.disabled=false;
    }catch{if(g===generation)status.textContent='Cannot prepare a persistent receipt. No submission will be sent.';}
  };
  start.addEventListener('click',async()=>{
    if(!allowed||!current||busy)return;
    const g=generation;start.disabled=true;remove();send.hidden=true;const cg=challengeGeneration;
    const active=()=>g===generation&&cg===challengeGeneration&&!busy;
    const failed=code=>{
      if(!active())return;
      token='';send.disabled=true;send.hidden=true;status.textContent=turnstileFailure(code);start.disabled=false;
    };
    status.textContent='Loading security challenge…';
    try{api=await loadTurnstile(win,doc);}catch(error){failed(error?.message);return;}
    if(!active())return;
    status.textContent='Complete the security challenge.';
    try{
      widget=api.render(challenge,{sitekey:config.siteKey,action:current.kind,theme:'auto',
        size:challenge.clientWidth<300?'compact':'flexible',retry:'never','response-field':false,
        callback:value=>{
          if(!active())return;
          if(typeof value!=='string'||!value||value.length>2048||/\s/.test(value)){failed('TS-TOKEN');return;}
          token=value;send.hidden=false;send.disabled=false;status.textContent='Security check complete. Send your test contribution.';
        },
        'expired-callback':()=>failed('TS-EXPIRED'),
        'timeout-callback':()=>failed('TS-INTERACTION-TIMEOUT'),
        'unsupported-callback':()=>failed('TS-UNSUPPORTED'),
        'error-callback':code=>{failed(code);return true;}});
      if(active())start.disabled=false;
    }catch{
      if(active()){remove();send.hidden=true;status.textContent=turnstileFailure('TS-RENDER');start.disabled=false;}
    }
  },listenerOptions);
  send.addEventListener('click',async()=>{
    if(!allowed||!current||!token||busy)return;
    const g=generation,attempt=current,proof=token;busy=true;start.disabled=true;send.disabled=true;status.textContent='Sending to the private sandbox…';
    try{
      const result=await sendContribution({...attempt,token:proof,storage:win.localStorage,fetcher:win.fetch.bind(win),newId:()=>win.crypto.randomUUID(),config});
      if(g!==generation)return;remove();send.hidden=true;start.disabled=false;show(result);
    }catch{if(g===generation){remove();send.hidden=true;start.disabled=false;status.textContent='Cannot safely send. Keep the draft and retry only after receipt storage is available.';}}
    finally{if(g===generation)busy=false;}
  },listenerOptions);
  dialog.addEventListener('close',reset,listenerOptions);
  signal?.addEventListener('abort',reset,{once:true});
  reset();
  return {allowed,reset,prepare};
}
