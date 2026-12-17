/* Exercise the actual dialog scripts with built HTML and a simulated upstream page lifecycle.
   No network, external navigation, account, Turnstile or repository writes are used. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { webcrypto } from 'node:crypto';
import ts from 'typescript';
import { SITE, REPO, fixUrl } from '../src/lib/contribute.ts';
import { makeCorrectionDraft, normalizeCorrectionContext } from '../src/lib/correctionDraft.ts';
import { makeSuggestionDraft } from '../src/lib/suggestionDraft.ts';
import { createContributionMotion } from '../src/lib/contributionMotion.ts';
import { correctionPayload, suggestionPayload, SANDBOX_ORIGIN, SANDBOX_ENDPOINT } from '../src/lib/sandboxSubmission.mjs';
import { mountSandboxSubmission } from '../src/lib/sandboxSubmissionUI.mjs';
const sandboxEnabled = process.argv.includes('--sandbox');
const sandboxOrigin = sandboxEnabled ? SANDBOX_ORIGIN : 'https://preview.example';

const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const guideHtml = await read('dist/next/contribute/index.html');
const resourceHtml = await read('dist/next/physics/resources/index.html');
const dom = new JSDOM(guideHtml, {
  url: sandboxOrigin + '/next/contribute/', runScripts: 'outside-only',
});
const w = dom.window, doc = w.document;
Object.defineProperty(w,'crypto',{value:webcrypto});
const requests = [], challenges = [];
let removals = 0;
w.turnstile = {
  render(_target, opts) { challenges.push(opts); return challenges.length; },
  remove() { removals++; }
};
w.fetch = async (url, opts) => {
  assert.ok(sandboxEnabled, 'disabled preview must never send');
  assert.equal(opts.method, 'POST');
  assert.equal(opts.credentials, 'omit');
  assert.equal(opts.redirect, 'error');
  assert.ok(url.startsWith(SANDBOX_ENDPOINT + '/submit/'));
  const kind = url.split('/').at(-1);
  const receipt = opts.headers['X-Submission-ID'];
  requests.push({kind, payload:JSON.parse(opts.body),receipt});
  return {status:201,json:async()=>({ok:true,submitted:true,mode:'sandbox',state:'received',issue:requests.length,receipt})};
};
async function until(test, description) {
  for(let n=0;n<100;n++){
    if(test())return;
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.fail(description);
}
w.matchMedia = () => ({ matches: false });
w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
w.HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open');
  this.dispatchEvent(new w.Event('close'));
};
const inits = [];
let ctrl = new w.AbortController();
const onPage = (_url, init) => { inits.push(init); init(ctrl.signal); };
const deps = { SITE, REPO, fixUrl, makeCorrectionDraft, normalizeCorrectionContext,
  makeSuggestionDraft, createContributionMotion, correctionPayload, suggestionPayload, mountSandboxSubmission, onPage };
for (const kind of ['Correction', 'Suggestion']) {
  const component = await read('src/components/papers/' + kind + 'Dialog.astro');
  const script = component.match(/<script>\s*([\s\S]*?)<\/script>/)[1]
    .replace(/^\s*import .*?;\s*$/gm, '').replace(/import\.meta\.url/g, JSON.stringify('/' + kind))
    .replace(/import\.meta\.env\.PUBLIC_CONTRIBUTION_SANDBOX/g, JSON.stringify(String(sandboxEnabled)));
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
  assert.ok(dialog.querySelector('[data-continue]').hidden, 'preview cannot send through enhanced UI');
  assert.ok(!dialog.querySelector('[data-continue]').hasAttribute('href'));
  const box = dialog.querySelector('[data-sandbox-submit]');
  if (!sandboxEnabled) {
    assert.equal(box.hidden, true);
    assert.equal(challenges.length,0);
    assert.equal(requests.length,0);
    return;
  }
  const start=box.querySelector('[data-sandbox-start]'), send=box.querySelector('[data-sandbox-send]');
  const before=requests.length, widgetCount=challenges.length;
  await until(()=>!box.hidden&&!start.disabled,'sandbox receipt prepared');
  assert.equal(send.disabled,true);
  assert.equal(requests.length,before,'review must not send');
  assert.equal(challenges.length,widgetCount,'review must not load challenge');
  start.click();
  await until(()=>challenges.length>widgetCount,'challenge mounted after explicit click');
  assert.equal(challenges.at(-1).action,kind);
  challenges.at(-1).callback('synthetic-challenge-proof');
  assert.equal(send.disabled,false);
  assert.equal(requests.length,before,'challenge must not send');
  send.click();
  await until(()=>box.querySelector('[data-sandbox-status]').textContent.includes('Received in private sandbox'),'receipt confirmed');
  assert.equal(requests.length,before+1);
  assert.equal(requests.at(-1).kind,kind);
  assert.ok(!JSON.stringify([...Array(w.localStorage.length)].map((_,i)=>w.localStorage.getItem(w.localStorage.key(i)))).includes('synthetic-challenge-proof'));
  assert.ok(!JSON.stringify([...Array(w.localStorage.length)].map((_,i)=>w.localStorage.getItem(w.localStorage.key(i)))).includes('Synthetic'));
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
  if (sandboxEnabled) {
    assert.deepEqual(requests.map(r=>r.kind),['correction','resource','mcq-explanation','recall','feedback']);
    assert.equal(requests[0].payload.paper,'WPH11_2020_01');
    assert.equal(requests[1].payload.url,'https://example.org/notes');
    assert.equal(requests[3].payload.questions[0].kind,'card');
    assert.ok(!Object.hasOwn(requests[4].payload,'credit'));
    assert.equal(new Set(requests.map(r=>r.receipt)).size,5);
    assert.ok(removals>=5);
    // Navigation invalidates an active widget: a late token after abort cannot send.
    swap(guideHtml,'/next/contribute/');
    click(card('feedback'));
    const dlg=suggestion();
    field(dlg,'kind','An idea');
    field(dlg,'details','A different synthetic draft to check page abort.');
    dlg.querySelector('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
    const box=dlg.querySelector('[data-sandbox-submit]'),start=box.querySelector('[data-sandbox-start]');
    await until(()=>!box.hidden&&!start.disabled,'receipt prepared for abort test');
    const previous=challenges.length;
    start.click();
    await until(()=>challenges.length>previous,'active widget');
    const late=challenges.at(-1);
    ctrl.abort();
    late.callback('late-token');
    assert.equal(box.hidden,true);
    assert.equal(box.querySelector('[data-sandbox-send]').disabled,true);
    assert.equal(requests.length,5);
    console.log('PASS: five mocked private submissions, explicit challenge/send, receipts and late-token rejection after page abort');
  } else {
    console.log('PASS: five preview drafts, zero challenge/send calls, abort cleanup, two page swaps and contextual links');
  }
} finally { ctrl.abort(); w.close(); }
