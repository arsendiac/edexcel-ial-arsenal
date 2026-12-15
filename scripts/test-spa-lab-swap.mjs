import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { JSDOM } from 'jsdom';

const source = await readFile(new URL('../src/lib/spaLabSwap.ts',import.meta.url),'utf8');
const {outputText} = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {prepareLabContentSwap} = await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const page = (name,lab=true,marker=true,extra='') => new JSDOM(`<!doctype html><html ${lab?'data-spa-lab':''} data-palette="test" class="kx-open"><head><title>${name}</title></head><body>
<header id="bar"><button id="settings">Settings</button></header>
<main id="content" ${marker?'data-lab-content="v2"':''} tabindex="-1"><h1>${name}</h1><a id="inside" href="/next/">Link</a>${extra}</main>
<nav id="nav"><a href="/next/spa-lab/home/">Home</a></nav>
<button class="kx-fab">Kernel</button><div id="kernel-panel"><textarea>Unsent draft</textarea></div></body></html>`,{url:'https://example.org/next/spa-lab/home/'}).window.document;
const old = page('Home'), next = page('Physics');
const permanent = ['html','body','#bar','#settings','#nav','.kx-fab','#kernel-panel','textarea','#content'].map(s=>[s,old.querySelector(s)]);
const input = old.querySelector('textarea'); input.value='Keep my unsent text'; input.focus();
let headCalls=0, buttonCalls=0;
old.querySelector('.kx-fab').addEventListener('click',()=>buttonCalls++);
const swap=prepareLabContentSwap(old,next,()=>{headCalls++});
assert.equal(typeof swap,'function');
assert.equal(headCalls,0);
assert.equal(old.querySelector('h1').textContent,'Home');
swap();
assert.equal(headCalls,1);
assert.equal(old.title,'Physics');
assert.equal(old.querySelector('h1').textContent,'Physics');
for(const [selector,node] of permanent) {
  assert.equal(old.querySelector(selector),node,selector+' identity');
  assert.ok(node.isConnected,selector+' remains connected');
}
assert.equal(old.activeElement,input);
assert.equal(input.value,'Keep my unsent text');
assert.equal(old.documentElement.dataset.palette,'test');
assert.ok(old.documentElement.classList.contains('kx-open'));
old.querySelector('.kx-fab').click();
assert.equal(buttonCalls,1);
old.querySelector('#inside').focus();
prepareLabContentSwap(old,page('Biology'),()=>{headCalls++})();
assert.equal(old.activeElement,old.querySelector('#content'));
assert.equal(old.title,'Biology');
assert.equal(headCalls,2);
assert.equal(prepareLabContentSwap(old,page('External',false),()=>{}),null);
assert.equal(prepareLabContentSwap(page('External',false),next,()=>{}),null);
assert.equal(prepareLabContentSwap(old,page('Old version',true,false),()=>{}),null);
for(const extra of ['<script></script>','<astro-island></astro-island>','<style></style>','<link rel="stylesheet" href="x.css">']) {
  assert.equal(prepareLabContentSwap(old,page('Incompatible',true,true,extra),()=>{}),null);
}
assert.equal(old.title,'Biology');
console.log('PASS: static lab swap, permanent node identities, listener and focus retention, root state, content focus and incompatible-page fallback');
