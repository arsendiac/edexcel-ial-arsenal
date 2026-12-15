import { sandboxAllowed, SITE_KEY, receiptKey, readReceipt, sendContribution } from './sandboxSubmission.mjs';
let loader;
function loadTurnstile(){
  if(window.turnstile)return Promise.resolve(window.turnstile);
  if(loader)return loader;
  loader=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;
    let timer;
    const fail=()=>{clearTimeout(timer);script.remove();reject(Error('Security challenge unavailable. Try again.'));};
    timer=setTimeout(fail,15000);
    script.onerror=fail;
    script.onload=()=>{
      if(!window.turnstile){fail();return;}
      window.turnstile.ready(()=>{clearTimeout(timer);resolve(window.turnstile);});
    };
    document.head.append(script);
  }).catch(e=>{loader=undefined;throw e;});
  return loader;
}
export function mountSandboxSubmission(dialog,enabled){
  const allowed=sandboxAllowed(enabled,location.origin);
  const box=dialog.querySelector('[data-sandbox-submit]');
  const challenge=box.querySelector('[data-sandbox-challenge]');
  const start=box.querySelector('[data-sandbox-start]');
  const send=box.querySelector('[data-sandbox-send]');
  const status=box.querySelector('[data-sandbox-status]');
  let generation=0,challengeGeneration=0,current,token='',widget,api,busy=false;
  const remove=()=>{challengeGeneration++;if(widget!==undefined){try{api.remove(widget);}catch{}widget=undefined;}challenge.replaceChildren();token='';send.disabled=true;};
  const reset=()=>{generation++;current=undefined;busy=false;remove();box.hidden=true;start.hidden=false;start.disabled=false;send.hidden=true;status.textContent='';};
  function show(record){
    if(!record){status.textContent='Test submission: goes only to the private review sandbox. Nothing is published.';return;}
    const suffix=' Receipt: '+record.receipt+'.';
    if(record.state==='received'){status.textContent='Received in private sandbox (issue '+record.issue+'). Not published or approved.'+suffix;start.hidden=true;send.hidden=true;}
    else if(record.state==='blocked'){status.textContent='An identical contribution is already reserved, or this receipt conflicts. Do not create another submission.'+suffix;start.hidden=true;send.hidden=true;}
    else if(record.state==='pending'||record.state==='uncertain'){status.textContent='Delivery is not confirmed. Check or retry only this same receipt with a fresh security challenge.'+suffix;start.textContent='Check / retry same receipt';}
    else{status.textContent='Submission not confirmed. You may retry this same receipt with a fresh challenge; check your draft if needed.'+suffix;start.textContent='Retry same receipt';}
  }
  const prepare=async(kind,payload)=>{
    reset();if(!allowed)return;
    const g=generation;box.hidden=false;start.disabled=true;start.textContent='Verify security challenge';
    try{
      const key=await receiptKey(kind,payload);
      if(g!==generation)return;
      const stored=readReceipt(localStorage,key);
      current={kind,payload,key};show(stored);start.disabled=false;
    }catch{if(g===generation)status.textContent='Cannot prepare a persistent receipt. No submission will be sent.';}
  };
  start.addEventListener('click',async()=>{
    if(!allowed||!current||busy)return;
    const g=generation;start.disabled=true;remove();const cg=challengeGeneration;
    try{
      api=await loadTurnstile();if(g!==generation||cg!==challengeGeneration)return;
      widget=api.render(challenge,{sitekey:SITE_KEY,action:current.kind,theme:'auto',size:challenge.clientWidth<300?'compact':'flexible',
        callback:value=>{if(g!==generation||cg!==challengeGeneration||busy)return;token=value;send.disabled=false;},
        'expired-callback':()=>{if(g!==generation||cg!==challengeGeneration||busy)return;token='';send.disabled=true;status.textContent='Challenge expired. Verify again.';start.disabled=false;},
        'error-callback':()=>{if(g!==generation||cg!==challengeGeneration||busy)return;token='';send.disabled=true;status.textContent='Security challenge failed. Try again.';start.disabled=false;}});
      send.hidden=false;start.disabled=false;
    }catch{if(g===generation){status.textContent='Security challenge unavailable. No contribution sent.';start.disabled=false;}}
  });
  send.addEventListener('click',async()=>{
    if(!allowed||!current||!token||busy)return;
    const g=generation,attempt=current,proof=token;busy=true;start.disabled=true;send.disabled=true;status.textContent='Sending to the private sandbox…';
    try{
      const result=await sendContribution({...attempt,token:proof,storage:localStorage});
      if(g!==generation)return;remove();send.hidden=true;start.disabled=false;show(result);
    }catch{if(g===generation){remove();send.hidden=true;start.disabled=false;status.textContent='Cannot safely send. Keep the draft and retry only after receipt storage is available.';}}
    finally{if(g===generation)busy=false;}
  });
  dialog.addEventListener('close',reset);
  reset();
  return {allowed,reset,prepare};
}
