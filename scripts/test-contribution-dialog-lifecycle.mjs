/* Exercise the actual dialog scripts with built HTML and a simulated upstream page lifecycle.
   No network, external navigation, account, Turnstile or repository writes are used. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { SITE, REPO, fixUrl, isContributionProduction } from '../src/lib/contribute.ts';
import { makeCorrectionDraft, normalizeCorrectionContext } from '../src/lib/correctionDraft.ts';
import { makeSuggestionDraft } from '../src/lib/suggestionDraft.ts';
import { createContributionMotion } from '../src/lib/contributionMotion.ts';
import { sandboxAllowed, correctionPayload, suggestionPayload, sandboxConfiguration } from '../src/lib/sandboxSubmission.mjs';
const origin = process.argv[2] || 'https://preview.example';
const production = origin === SITE || origin === 'https://edexcel-ial-arsenal.vercel.app';
const sandboxEnabled = process.argv.includes('--sandbox');
const sandboxConfig = sandboxConfiguration({PUBLIC_SANDBOX_ORIGIN:'https://isolated-sandbox.example',PUBLIC_SANDBOX_ENDPOINT:'https://queue.example',PUBLIC_SANDBOX_TURNSTILE_SITE_KEY:'testpublickey123'});
const actualOrigin=sandboxEnabled?sandboxConfig.origin:origin;
assert.equal(isContributionProduction(origin), production);
if(sandboxEnabled && production)throw Error('Sandbox test must not run on production origin');
assert.equal(isContributionProduction('https://edexcel-ial-arsenal.vercel.app.example.org'), false);
assert.equal(isContributionProduction('http://edexcel-ial-arsenal.vercel.app'), false);

const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const guideHtml = await read('dist/next/contribute/index.html');
const resourceHtml = await read('dist/next/physics/resources/index.html');
const dom = new JSDOM(guideHtml, {
  url: actualOrigin + '/next/contribute/', runScripts: 'outside-only',
});
const w = dom.window, doc = w.document;
w.fetch = async () => { throw new Error('Draft must not send requests'); };
w.matchMedia = () => ({ matches: false });
w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
w.HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open');
  this.dispatchEvent(new w.Event('close'));
};
const inits = [];
let ctrl = new w.AbortController();
const onPage = (_url, init) => { inits.push(init); init(ctrl.signal); };
const mockMount=(dialog,enabled,signal)=>{ const allowed=sandboxAllowed(enabled,dialog.ownerDocument.defaultView.location.origin,sandboxConfig); const box=dialog.querySelector('[data-sandbox-submit]'); const start=box.querySelector('[data-sandbox-start]'); const send=box.querySelector('[data-sandbox-send]'); const reset=()=>{box.hidden=true;start.disabled=!allowed;send.disabled=true;send.hidden=true;}; reset(); return {allowed,reset,prepare:async()=>{if(allowed)box.hidden=false;}}; };
const deps = { SITE, REPO, fixUrl, isContributionProduction, SANDBOX_CONFIG:sandboxConfig, sandboxConfiguration, correctionPayload, suggestionPayload, mountSandboxSubmission:mockMount, makeCorrectionDraft, normalizeCorrectionContext,
  makeSuggestionDraft, createContributionMotion, onPage };
for (const kind of ['Correction', 'Suggestion']) {
  const component = await read('src/components/papers/' + kind + 'Dialog.astro');
  const script = component.match(/<script>\s*([\s\S]*?)<\/script>/)[1]
    .replace(/^\s*import .*?;\s*$/gm, '').replace(/import\.meta\.url/g, JSON.stringify('/' + kind))
    .replace(/import\.meta\.env\.PUBLIC_CONTRIBUTION_SANDBOX/g, JSON.stringify(sandboxEnabled?'true':'false'))
    ;
  const { outputText } = ts.transpileModule(script, { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  new w.Function(...Object.keys(deps), outputText)(...Object.values(deps));
}

const correction = () => doc.querySelector('#correction-dialog');
const suggestion = () => doc.querySelector('#suggestion-dialog');
function click(a) {
  assert.ok(a, 'context link exists');
  const event = new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  a.dispatchEvent(event);
  assert.ok(event.defaultPrevented, 'ordinary click intercepted');
}
function card(form) { return doc.querySelector('.contrib-card[href*="template=' + form + '.yml"]'); }
function field(dialog, name, value) {
  const f = dialog.querySelector('[data-kind]:not([disabled]) [name="' + name + '"]') ??
    dialog.querySelector('[name="' + name + '"]');
  assert.ok(f, 'field exists: ' + name);
  if (f.type === 'checkbox') f.checked = value; else f.value = value;
  f.dispatchEvent(new w.Event('input', { bubbles: true }));
}
async function draft(dialog, kind) {
  const form = dialog.querySelector('form');
  form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(dialog.querySelector('[data-result]').hidden, false, dialog.querySelector('[data-status]').textContent);
  assert.ok(dialog.querySelector('[data-draft]').value.length > 0);
  const proceed = dialog.querySelector('[data-continue]');
  assert.equal(proceed.hidden, !production);
  assert.equal(proceed.hasAttribute('href'), production);
  if (production) assert.equal(new URL(proceed.href).origin, 'https://github.com');
  const box=dialog.querySelector('[data-sandbox-submit]');
  assert.ok(box,'gateway markup exists');
  if(!sandboxEnabled) { assert.equal(box.hidden,true);assert.equal(box.querySelector('[data-sandbox-start]').disabled,true); }
  else { await Promise.resolve(); assert.equal(box.hidden,false); }
}
function close(dialog) { dialog.querySelector('[data-close]').click(); assert.equal(dialog.open, false); }

try {
  click(card('correction'));
  const firstCorrection = correction();
  assert.ok(firstCorrection.open);
  for (const [k,v] of Object.entries({paper:'WPH11_2020_01', freePart:'2', what:'Something else', details:'Synthetic correction for a draft only.'})) field(firstCorrection,k,v);
  await draft(firstCorrection,'correction');
  close(firstCorrection);

  click(card('resource'));
  const firstSuggestion = suggestion();
  assert.ok(firstSuggestion.open);
  for (const [k,v] of Object.entries({subject:'Physics',points:'1.1',url:'https://example.org/notes',title:'Synthetic resource',type:'Notes or revision sheet',creator:'Example',why:'A synthetic description for testing.',checks:true})) field(firstSuggestion,k,v);
  await draft(firstSuggestion,'resource'); close(firstSuggestion);

  click(card('mcq-explanation'));
  for (const [k,v] of Object.entries({paper:'WPH11_2020_01',part:'2',right:'Synthetic explanation for regression tests.',wrong_A:'Synthetic incorrect option explanation.',checks:true})) field(firstSuggestion,k,v);
  await draft(firstSuggestion,'mcq-explanation'); close(firstSuggestion);

  click(card('recall'));
  field(firstSuggestion,'resource','r12');
  firstSuggestion.querySelector('[data-question-text]').value='Synthetic question for regression tests?';
  firstSuggestion.querySelector('[data-answer]').value='Synthetic answer';
  field(firstSuggestion,'checks',true);
  await draft(firstSuggestion,'recall'); close(firstSuggestion);

  click(card('feedback'));
  field(firstSuggestion,'kind','An idea');
  field(firstSuggestion,'details','Synthetic feedback to exercise local draft review.');
  await draft(firstSuggestion,'feedback');

  // Navigating away with an open modal must close it and remove old delegated listeners.
  ctrl.abort();
  assert.equal(firstSuggestion.open,false);
  function swap(html, pathname) {
    const parsed = new w.DOMParser().parseFromString(html,'text/html');
    doc.body.replaceWith(doc.adoptNode(parsed.body));
    w.history.replaceState({},'',pathname);
    ctrl = new w.AbortController();
    for (const init of inits) init(ctrl.signal);
  }
  swap(resourceHtml,'/next/physics/resources/');
  const secondSuggestion = suggestion();
  assert.ok(secondSuggestion && secondSuggestion !== firstSuggestion);
  const link = [...doc.querySelectorAll('a[href*="template=resource.yml"]')].find(a=>new URL(a.href).searchParams.get('points'));
  click(link);
  assert.ok(secondSuggestion.open);
  assert.equal(firstSuggestion.open,false);
  assert.equal(secondSuggestion.querySelector('[data-kind="resource"] [name="subject"]').value,'Physics');
  assert.equal(secondSuggestion.querySelector('[name="points"]').value,new URL(link.href).searchParams.get('points'));
  ctrl.abort();
  assert.equal(secondSuggestion.open,false);

  swap(guideHtml,'/next/contribute/');
  click(card('feedback'));
  assert.ok(suggestion().open);
  assert.equal(firstSuggestion.open,false);
  assert.equal(secondSuggestion.open,false);
  assert.equal(suggestion().querySelector('[name="page"]').value,SITE+'/next/contribute/');
  close(suggestion());
  click(card('correction'));
  assert.ok(correction().open);
  assert.equal(firstCorrection.open,false);
  ctrl.abort();
  assert.equal(correction().open,false);
  console.log('PASS: five drafts, production/preview handoff, abort cleanup and page swaps at '+actualOrigin+(sandboxEnabled?' (sandbox)':''));
} finally { ctrl.abort(); w.close(); }
