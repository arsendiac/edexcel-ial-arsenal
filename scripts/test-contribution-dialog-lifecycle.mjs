/* Exercise the actual contribution form's script with built HTML and a simulated upstream page lifecycle.
   No network, external navigation, account, Turnstile or repository writes are used. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { SITE, CONTRIBUTIONS, contributionPost, isContributionProduction, isPaperId, readSuggestUrl, subjectOfPaper } from '../src/lib/contribute.ts';
import { makeCorrectionDraft } from '../src/lib/correctionDraft.ts';
import { makeSuggestionDraft } from '../src/lib/suggestionDraft.ts';
import { createContributionMotion } from '../src/lib/contributionMotion.ts';
import { createPaperPicker } from '../src/lib/paperPicker.ts';
import * as data from '../src/lib/suggestionData.ts';
import * as saved from '../src/lib/savedSuggestion.ts';
const origin = process.argv[2] || 'https://preview.example';
const production = origin === SITE || origin === 'https://edexcel-ial-arsenal.vercel.app';
assert.equal(isContributionProduction(origin), production);
assert.equal(isContributionProduction('https://edexcel-ial-arsenal.vercel.app.example.org'), false);
assert.equal(isContributionProduction('http://edexcel-ial-arsenal.vercel.app'), false);

const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const guideHtml = await read('dist/next/contribute/index.html');
const resourceHtml = await read('dist/next/physics/resources/index.html');
const dom = new JSDOM(guideHtml, {
  url: origin + '/next/contribute/', runScripts: 'outside-only',
});
const w = dom.window, doc = w.document;
// The form may read its own lists, as built, and nothing else.
const asked = [];
globalThis.fetch = w.fetch = async (url) => {
  assert.match(String(url), /^\/suggest\/(physics|chemistry|biology|maths|resources)\.json$/);
  asked.push(url);
  return { ok: true, json: async () => JSON.parse(await read('dist' + url)) };
};
for (const name of ['Option', 'sessionStorage']) Object.defineProperty(globalThis, name, { value: w[name], configurable: true, writable: true });
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((done) => setTimeout(done, 2)); };
w.matchMedia = () => ({ matches: false });
w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
w.HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open');
  this.dispatchEvent(new w.Event('close'));
};
const inits = [];
let ctrl = new w.AbortController();
const onPage = (_url, init) => { inits.push(init); init(ctrl.signal); };
const deps = { SITE, ...data, ...saved, createPaperPicker, isPaperId, contributionPost, isContributionProduction, readSuggestUrl, subjectOfPaper, makeCorrectionDraft,
  makeSuggestionDraft, createContributionMotion, onPage, GATEWAY: { url: '', siteKey: '' } };
const component = await read('src/components/contribute/ContributionDialog.astro');
const script = component.split('<script>')[1].split('</script>')[0]
  .replace(/^\s*import .*?;\s*$/gm, '').replace(/import\.meta\.url/g, JSON.stringify('/contribution'));
const { outputText } = ts.transpileModule(script, { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
new w.Function(...Object.keys(deps), outputText)(...Object.values(deps));

const form = () => doc.querySelector('#contribution-dialog');
function click(a) {
  assert.ok(a, 'context link exists');
  const event = new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  a.dispatchEvent(event);
  assert.ok(event.defaultPrevented, 'ordinary click intercepted');
}
function card(kind) { return doc.querySelector('.contrib-card[href*="do=' + kind + '"]'); }
const picked = (dialog) => dialog.querySelector('[data-kinds] input:checked').value;
function pick(dialog, kind) {
  const radio = dialog.querySelector('[data-kinds] input[value="' + kind + '"]');
  radio.checked = true;
  radio.dispatchEvent(new w.Event('change', { bubbles: true }));
}
function field(dialog, name, value) {
  const f = dialog.querySelector('[data-kind]:not([disabled]) [name="' + name + '"]') ??
    dialog.querySelector('[name="' + name + '"]');
  assert.ok(f, 'field exists: ' + name);
  if (f.type === 'checkbox') f.checked = value; else f.value = value;
  f.dispatchEvent(new w.Event('input', { bubbles: true }));
  f.dispatchEvent(new w.Event('change', { bubbles: true }));
}
async function pickPaper(dialog, paper, part) {
  const group = dialog.querySelector('[data-kind]:not([disabled])'), unit = group.querySelector('[data-unit]');
  unit.value = paper.slice(0, 5);
  unit.dispatchEvent(new w.Event('change', { bubbles: true }));
  await settle();
  field(dialog, 'paper', paper);
  field(dialog, 'part', part);
  assert.equal(group.querySelector('[name="part"]').value, part);
}
function draft(dialog) {
  const form = dialog.querySelector('form');
  form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(dialog.querySelector('[data-result]').hidden, false, dialog.querySelector('#contribution-problem')?.textContent || dialog.querySelector('[data-status]').textContent);
  assert.equal(dialog.querySelector('form').hidden, true);
  assert.ok(dialog.querySelectorAll('[data-draft] dt').length > 0);
  const proceed = dialog.querySelector('[data-continue]');
  assert.equal(proceed.hidden, !production);
  assert.equal(proceed.hasAttribute('href'), production);
  if (production) {
    const url = new URL(proceed.href);
    assert.equal(url.origin, 'https://github.com');
    assert.equal(url.searchParams.has('template'), false);
    assert.ok(url.searchParams.get('body').startsWith('<!-- arsenal-form: ' + picked(dialog) + ' -->'));
  }
  assert.equal(dialog.querySelector('[data-sandbox-submit]'), null);
}
function close(dialog) { dialog.querySelector('[data-close]').click(); assert.equal(dialog.open, false); }

try {
  const first = form();
  const paper = JSON.parse(await read('registry/physics/papers/WPH11_2020_01.json'));
  const key = paper.questions.flatMap(q => q.parts).find(p => p.label === '2').answer;
  const wrong = 'wrong_' + (key === 'A' ? 'B' : 'A');
  const answers = {
    correction: {what:'Something else', details:'Synthetic correction for a draft only.'},
    'mcq-explanation': {right:'Synthetic explanation for regression tests.',[wrong]:'Synthetic incorrect option explanation.',checks:true},
    resource: {subject:'Physics',points:'1-3',url:'https://example.org/notes',title:'Synthetic resource',type:'Notes or revision sheet',creator:'Example',why:'A synthetic description for testing.',checks:true},
    recall: {resource:'r15',checks:true},
    feedback: {kind:'An idea',details:'Synthetic feedback to exercise local draft review.'},
  };
  for (const { kind, label } of CONTRIBUTIONS) {
    const trigger = card(kind);
    click(trigger);
    assert.ok(first.open);
    assert.equal(picked(first), kind);
    assert.equal(first.querySelector('[data-dialog-title]').textContent, label);
    assert.equal(first.querySelector('[data-dialog-icon] svg').innerHTML, trigger.querySelector('svg').innerHTML);
    assert.equal(trigger.querySelector('b').textContent, label, 'the card and the form use the same words');
    await settle();
    if (kind === 'correction' || kind === 'mcq-explanation') await pickPaper(first, 'WPH11_2020_01', '2');
    for (const [k,v] of Object.entries(answers[kind])) field(first,k,v);
    if (kind === 'recall') {
      first.querySelector('[data-question-text]').value='Synthetic question for regression tests?';
      first.querySelector('[data-answer]').value='Synthetic answer';
    }
    draft(first);
    first.querySelector('[data-edit]').click();
    assert.equal(first.querySelector('form').hidden, false);
    draft(first);
    if (production) {
      const proceed = first.querySelector('[data-continue]');
      proceed.addEventListener('click', e => e.preventDefault(), { once: true });
      proceed.click();
      assert.match(first.querySelector('[data-check]').textContent, /press Create on GitHub/);
      assert.equal(first.querySelector('[data-draft]').hidden, true);
      first.querySelector('[data-done]').click();
      assert.equal(saved.savedSuggestion(JSON.stringify([kind, {}])), undefined, 'a posted suggestion is forgotten');
    } else close(first);
    assert.equal(doc.activeElement, trigger);
  }

  // Switching keeps what was typed and what the button knew.
  const paperLink = doc.createElement('a');
  paperLink.href = '/contribute/?do=correction&paper=WPH11_2020_01&part=2';
  doc.body.append(paperLink);
  click(paperLink);
  await settle();
  const fix = first.querySelector('[data-kind="correction"]');
  assert.match(fix.querySelector('[data-known]').textContent,/WPH11 January 2020 · Question 2/);
  assert.equal(fix.querySelector('[data-unit]').closest('label').hidden, true, 'a known question is not asked for again');
  field(first,'details','Synthetic text that must survive a switch.');
  pick(first,'mcq-explanation');
  assert.equal(first.querySelector('[data-kind="mcq-explanation"] [name="paper"]').value,'WPH11_2020_01');
  pick(first,'feedback');
  assert.equal(first.querySelector('[data-credit]').hidden,true);
  pick(first,'correction');
  assert.equal(first.querySelector('[data-kind="correction"] [name="details"]').value,'Synthetic text that must survive a switch.');
  // Closing keeps the answers, under that button only.
  close(first);
  click(card('correction')); await settle();
  assert.equal(fix.querySelector('[name="details"]').value, production ? '' : answers.correction.details);
  close(first);
  click(paperLink); await settle();
  assert.equal(fix.querySelector('[name="details"]').value,'Synthetic text that must survive a switch.');
  assert.equal(first.querySelector('[data-kept]').hidden, false);

  field(first,'what','The MCQ answer is wrong');
  assert.ok([...fix.querySelector('[name="answer"]').options].find(o => o.value === key).disabled, 'the answer already there is not offered');
  field(first,'answer',key === 'B' ? 'C' : 'B');
  draft(first);
  assert.match(first.querySelector('[data-post]').value,/### Paper\n\nWPH11_2020_01\n/);

  close(first);

  // Tags belong to one part, so the whole question can't be picked for them; the bot would turn it down.
  paperLink.href = '/contribute/?do=correction&paper=WPH11_2019_01&part=12';
  click(paperLink); await settle();
  assert.equal(fix.querySelector('[name="part"]').value,'12');
  field(first,'what','The topic tags are wrong');
  assert.equal(fix.querySelector('[name="part"]').value,'');
  field(first,'part','12(a)'); field(first,'topics','1.1'); field(first,'details','Synthetic reason for the tags.');
  first.querySelector('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  assert.match(first.querySelector('#contribution-problem').textContent,/1\.1 isn't a Physics spec point/);
  assert.equal(doc.activeElement.name,'topics');
  field(first,'topics','1, 2');
  assert.equal(first.querySelector('#contribution-problem'),null);
  draft(first);

  // Navigating away with an open modal must close it and remove old delegated listeners.
  ctrl.abort();
  assert.equal(first.open,false);
  function swap(html, pathname) {
    const parsed = new w.DOMParser().parseFromString(html,'text/html');
    doc.body.replaceWith(doc.adoptNode(parsed.body));
    w.history.replaceState({},'',pathname);
    ctrl = new w.AbortController();
    for (const init of inits) init(ctrl.signal);
  }
  swap(resourceHtml,'/next/physics/resources/');
  const second = form();
  assert.ok(second && second !== first);
  const link = [...doc.querySelectorAll('a[href*="do=resource"]')].find(a=>new URL(a.href).searchParams.get('points'));
  click(link);
  assert.ok(second.open);
  assert.equal(first.open,false);
  assert.equal(second.querySelector('[data-kind="resource"] [name="subject"]').value,'Physics');
  assert.equal(second.querySelector('[name="points"]').value,new URL(link.href).searchParams.get('points'));
  ctrl.abort();
  assert.equal(second.open,false);

  swap(guideHtml,'/next/contribute/');
  click(card('feedback'));
  assert.ok(form().open);
  assert.equal(first.open,false);
  assert.equal(second.open,false);
  assert.equal(form().querySelector('[name="page"]').value,'', 'the Contribute page is not the one with the problem');
  close(form());
  click(card('correction'));
  assert.ok(form().open);
  ctrl.abort();
  assert.equal(form().open,false);

  // A Suggest button opened in a new tab: the Contribute page opens the same form, filled in.
  swap(guideHtml,'/next/contribute/?do=correction&paper=WPH11_2020_01&part=2');
  assert.ok(form().open);
  assert.equal(picked(form()),'correction');
  await settle();
  assert.equal(form().querySelector('[data-kind="correction"] [name="paper"]').value,'WPH11_2020_01');
  assert.equal(form().querySelector('[data-kind="correction"] [name="part"]').value,'2');
  close(form());
  assert.equal(w.location.search,'','a refresh does not open it again');
  ctrl.abort();
  console.log('PASS: five drafts, switching, new-tab links, production/preview handoff, abort cleanup and page swaps at '+origin);
} finally { ctrl.abort(); w.close(); }
