import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const src=read('src/lib/motion.ts'), css=read('src/styles/motion.css'), guide=read('src/components/contribute/ContributionGuide.astro');
const body=src.slice(src.indexOf('export function reveal(')).replace('export function reveal(','function reveal(');
const {outputText}=ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022}});
const factory=new Function('isReducedMotion','window','document','IntersectionObserver','innerHeight','setTimeout',outputText+'\nreturn reveal;');
let checks=0;
const check=(ok,label)=>{assert.ok(ok,label);checks++};
function setup(reduced=false,supported=true){
 const timers=[],observers=[];
 const el=(top,bottom)=>{const classes=new Set(),props=new Map();return {classes,props,getBoundingClientRect:()=>({top,bottom}),classList:{add:(...v)=>v.forEach(x=>classes.add(x)),remove:(...v)=>v.forEach(x=>classes.delete(x))},style:{setProperty:(k,v)=>props.set(k,v),removeProperty:k=>props.delete(k)}}};
 const elements=[el(20,100),el(790,900),el(820,920),el(950,1050)];
 class IO {constructor(fn,opts){this.fn=fn;this.opts=opts;this.observed=new Set();observers.push(this)}observe(e){this.observed.add(e)}unobserve(e){this.observed.delete(e)}}
 const reveal=factory(()=>reduced,supported?{IntersectionObserver:IO}:{},{querySelectorAll:()=>elements},IO,800,(fn,ms)=>timers.push({fn,ms}));
 reveal('.test');
 return {elements,timers,observers};
}
const a=setup(),[first,edge,below,far]=a.elements,io=a.observers[0];
check(!first.classes.size&&!edge.classes.size,'already painted content including the bottom edge stays visible');
check(below.classes.has('rv')&&far.classes.has('rv')&&io.observed.size===2,'only offscreen targets armed');
io.fn([{target:below,isIntersecting:false}]);check(!below.classes.has('in'),'no premature reveal');
io.fn([{target:below,isIntersecting:true},{target:far,isIntersecting:true}]);
check(below.classes.has('in')&&far.classes.has('in')&&io.observed.size===0,'reveal once');
check(below.props.get('--rd')==='0ms'&&far.props.get('--rd')==='55ms','stagger preserved');
check(a.timers[0].ms===800&&a.timers[1].ms===855,'cleanup follows stagger');
a.timers.forEach(t=>t.fn());check(!below.classes.size&&!far.classes.size&&!below.props.size&&!far.props.size,'cleanup restores component hover behavior');
for(const args of [[true,true],[false,false]]){const r=setup(...args);check(!r.observers.length&&r.elements.every(e=>!e.classes.size),'reduced motion or unsupported observer leaves content visible')}
check(css.includes(':is(.flat,.contrib) .rv:focus-within{opacity:1;transform:none;transition:none}'),'focus remains visible');
check(css.includes(':root[data-motion="reduced"] :is(.flat,.contrib) .rv{opacity:1;transform:none;transition:none}'),'site reduced-motion override');
check(css.includes('@media (prefers-reduced-motion:reduce){:is(.flat,.contrib) .rv{opacity:1;transform:none;transition:none}}'),'OS reduced-motion override');
check(guide.includes("import { reveal } from '../../lib/motion'")&&guide.includes('.contrib .contrib-card')&&guide.includes('.contrib .contrib-detail'),'both guide layouts use scroll reveal');
check(guide.includes(':global(:root:not(.vt-in)) .contrib > :is(.eyebrow,.contrib-title,.contrib-intro)'),'entry animation does not repeat an incoming MPA transition');
console.log('PASS: '+checks+' page entry and scroll reveal checks');
