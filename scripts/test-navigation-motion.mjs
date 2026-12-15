import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const boot=read('src/scripts/boot-transitions.js'),flat=read('src/styles/flat.css'),hub=read('src/styles/hub.css');
let checks=0;
const check=(ok,label)=>{assert.ok(ok,label);checks++};
function mock(surface,mode,osReduced){
 const listeners={},classes=new Set();
 const root={getAttribute:n=>n==='data-surface'?surface:n==='data-motion'?mode:null,classList:{add:n=>classes.add(n),remove:n=>classes.delete(n)}};
 vm.runInNewContext(boot,{document:{documentElement:root},matchMedia:()=>({matches:osReduced}),addEventListener:(n,f)=>{listeners[n]=f}});
 const t={skipped:0,skipTransition(){this.skipped++},finished:{then(f){t.finish=f}}};
 return {listeners,classes,t};
}
for(const [surface,mode,os] of [['phone',null,false],['desktop','reduced',false],['tablet',null,true]]){
 const m=mock(surface,mode,os);
 m.listeners.pageswap({viewTransition:m.t});m.listeners.pagereveal({viewTransition:m.t});
 check(m.t.skipped===2&&!m.classes.has('vt'),'skip snapshots under phone or reduced motion');
}
const d=mock('desktop',null,false);
d.listeners.pagereveal({viewTransition:d.t});
check(d.classes.has('vt')&&d.classes.has('vt-in')&&!d.t.skipped,'normal desktop transition');
d.t.finish();check(!d.classes.has('vt')&&d.classes.has('vt-in'),'transition cleanup');
d.listeners.pageswap({viewTransition:d.t});d.listeners.pageshow({persisted:true});
check(!d.classes.has('vt'),'back/forward cache cleanup');
check(flat.includes(':root[data-surface="phone"] .flat .bar-nav{display:none}'),'keep mobile navbar fix');
check(!flat.includes('.flat .bar{animation:flat-fade')&&!flat.includes('.flat .bloom{animation:flat-fade'),'shared chrome has no load fade');
check(!flat.includes(':root[data-surface="phone"] .flat :is(.bar,.bloom,.masthead>*,.hero>*,.s-id>*,.s-study,.pp-head>*){animation:none}')&&flat.includes('.flat .masthead>*,.flat .hero>*,.flat .s-id>*,.flat .s-study,.flat .pp-head>*{animation:flat-up'),'phone content entry restored');
for(const group of ['root','bar']){
 check(flat.includes('::view-transition-old('+group+')'+(group==='bar'?':not(:only-child)':'')+'{animation:none;opacity:0;mix-blend-mode:normal}'),'old '+group+' hidden');
 check(flat.includes('::view-transition-new('+group+')'+(group==='bar'?':not(:only-child)':'')+'{animation:none;opacity:1;mix-blend-mode:normal}'),'new '+group+' visible');
}
check(flat.includes('::view-transition-new(page){animation:vt-rise'),'content transition remains');
check(hub.includes('@media (max-width:760px), (prefers-reduced-motion: reduce){ @view-transition{navigation:none} }'),'legacy phone snapshots disabled');
console.log('PASS: '+checks+' navigation source and lifecycle checks');
