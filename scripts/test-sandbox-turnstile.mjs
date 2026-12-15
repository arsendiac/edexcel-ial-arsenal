import assert from 'node:assert/strict';
import {createTurnstileLoader,turnstileFailure} from '../src/lib/sandboxSubmissionUI.mjs';
let n=0;
const check=(value)=>{assert.ok(value);n++;};
function fixture(){
  const win={},scripts=[],listeners=new Map(),timers=new Map();let serial=0;
  const doc={head:{append:s=>scripts.push(s)},createElement:()=>({removed:false,remove(){this.removed=true;}}),
    addEventListener:(name,fn)=>listeners.set(name,fn),
    removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};
  const load=createTurnstileLoader(win,doc,{timeout:25,setTimer:fn=>{timers.set(++serial,fn);return serial;},clearTimer:id=>timers.delete(id)});
  const api={render(){},remove(){}};
  const callback=()=>scripts.at(-1).src.split('&onload=')[1];
  const expire=()=>[...timers.values()].forEach(fn=>fn());
  return {win,scripts,listeners,timers,load,api,callback,expire};
}
const a=fixture();
const one=a.load(),two=a.load();
check(one===two&&a.scripts.length===1);
check(a.scripts[0].src.startsWith('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload='));
const cb=a.callback();a.scripts[0].onload();
check(typeof a.win[cb]==='function'&&a.timers.size===1);
a.win.turnstile=a.api;a.win[cb]();
check(await one===a.api&&await two===a.api);
check(!Object.hasOwn(a.win,cb)&&a.timers.size===0&&a.listeners.size===0&&!a.scripts[0].removed);
check(await a.load()===a.api&&a.scripts.length===1);

const b=fixture();const bad=b.load();const old=b.callback();b.scripts[0].onerror();
await assert.rejects(bad,/TS-LOAD/);n++;
check(b.scripts[0].removed&&!Object.hasOwn(b.win,old)&&b.timers.size===0);
const retry=b.load();check(b.callback()!==old&&b.scripts.length===2);
b.win.turnstile=b.api;b.scripts[1].onload();
check(await retry===b.api);

const c=fixture();const csp=c.load();
c.listeners.get('securitypolicyviolation')({blockedURI:'https://unrelated.example'});
check(!c.scripts[0].removed);
c.listeners.get('securitypolicyviolation')({blockedURI:'https://challenges.cloudflare.com',disposition:'report'});
check(!c.scripts[0].removed);
c.listeners.get('securitypolicyviolation')({blockedURI:'https://challenges.cloudflare.com/turnstile/v0/api.js',disposition:'enforce'});
await assert.rejects(csp,/TS-CSP/);n++;
check(c.scripts[0].removed&&c.listeners.size===0);

const d=fixture();const slow=d.load();d.expire();await assert.rejects(slow,/TS-LOAD-TIMEOUT/);n++;
check(d.scripts[0].removed&&d.timers.size===0);
const e=fixture();const stuck=e.load();e.scripts[0].onload();e.expire();await assert.rejects(stuck,/TS-INIT-TIMEOUT/);n++;

const f=fixture();let ready;f.win.turnstile={...f.api,ready:fn=>{ready=fn;}};
const existing=f.load();check(f.scripts.length===0&&typeof ready==='function');ready();
check(await existing===f.win.turnstile);
const g=fixture();g.win.turnstile={...g.api,ready(){throw Error('unexpected');}};
await assert.rejects(g.load(),/TS-INIT/);n++;
const h=fixture();const delayed=h.load();let readyLater;
h.win.turnstile={...h.api,ready:fn=>{readyLater=fn;}};
h.scripts[0].onload();check(typeof readyLater==='function');readyLater();
check(await delayed===h.win.turnstile&&h.timers.size===0);

for(const code of ['TS-CSP','TS-LOAD','TS-INIT','TS-RENDER','TS-UNSUPPORTED','TS-EXPIRED','TS-INTERACTION-TIMEOUT','110200','200500','400070','600010']){
  const msg=turnstileFailure(code);check(msg.includes('('+code+')')&&msg.includes('No contribution sent.'));
}
check(turnstileFailure('unexpected private text').includes('(TS-CHALLENGE)')&&!turnstileFailure('unexpected private text').includes('unexpected private text'));
console.log(n+' sandbox Turnstile loader checks passed');
