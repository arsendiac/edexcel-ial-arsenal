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
a.win.turnstile={...a.api,ready(){throw Error('Remove async/defer before using ready()');}};
a.scripts[0].onload(); // Must not call ready(), or resolve before the explicit callback.
check(typeof a.win[cb]==='function'&&a.timers.size===1);
a.win[cb]();
check(await one===a.win.turnstile&&await two===a.win.turnstile);
check(!Object.hasOwn(a.win,cb)&&a.timers.size===0&&a.listeners.size===0&&!a.scripts[0].removed);
check(await a.load()===a.win.turnstile&&a.scripts.length===1);

const b=fixture();const bad=b.load();const old=b.callback();b.scripts[0].onerror();
await assert.rejects(bad,/TS-LOAD/);n++;
check(b.scripts[0].removed&&!Object.hasOwn(b.win,old)&&b.timers.size===0);
const retry=b.load();check(b.callback()!==old&&b.scripts.length===2);
b.win.turnstile=b.api;b.scripts[1].onload();b.win[b.callback()]();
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

const f=fixture();let readyCalls=0;
f.win.turnstile={...f.api,ready(){readyCalls++;throw Error('async ready is unsupported');}};
const existing=f.load();check(f.scripts.length===0);
check(await existing===f.win.turnstile&&readyCalls===0);
const h=fixture();const delayed=h.load();let readyCallsAfterLoad=0;
h.win.turnstile={...h.api,ready(){readyCallsAfterLoad++;throw Error('async ready is unsupported');}};
h.scripts[0].onload();check(readyCallsAfterLoad===0&&h.timers.size===1);
h.win[h.callback()]();
check(await delayed===h.win.turnstile&&h.timers.size===0&&readyCallsAfterLoad===0);
const early=fixture();const earlyLoad=early.load();
early.win.turnstile=early.api;early.win[early.callback()]();
check(await earlyLoad===early.api&&early.scripts[0].onload===null);
const stale=fixture();const first=stale.load();const lateCallback=stale.win[stale.callback()];
stale.expire();await assert.rejects(first,/TS-LOAD-TIMEOUT/);n++;
const second=stale.load();stale.win.turnstile=stale.api;lateCallback();
check(stale.timers.size===1&&typeof stale.win[stale.callback()]==='function');
stale.win[stale.callback()]();check(await second===stale.api);

for(const code of ['TS-CSP','TS-LOAD','TS-INIT','TS-RENDER','TS-UNSUPPORTED','TS-EXPIRED','TS-INTERACTION-TIMEOUT','110200','200500','400070','600010']){
  const msg=turnstileFailure(code);check(msg.includes('('+code+')')&&msg.includes('No contribution sent.'));
}
check(turnstileFailure('unexpected private text').includes('(TS-CHALLENGE)')&&!turnstileFailure('unexpected private text').includes('unexpected private text'));
console.log(n+' sandbox Turnstile loader checks passed');
