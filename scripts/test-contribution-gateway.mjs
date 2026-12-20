/* The form with a gateway set: it sends without GitHub, and falls back to GitHub whenever that can't work. The gateway
   itself is a stand-in here (its own tests are in gateway/test/). Uses the built Contribute page. No network. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import * as contribute from '../src/lib/contribute.ts';
import { makeCorrectionDraft } from '../src/lib/correctionDraft.ts';
import { makeSuggestionDraft } from '../src/lib/suggestionDraft.ts';
import { createContributionMotion } from '../src/lib/contributionMotion.ts';
import { createPaperPicker } from '../src/lib/paperPicker.ts';
import * as data from '../src/lib/suggestionData.ts';
import * as saved from '../src/lib/savedSuggestion.ts';

const read = (p) => readFile(new URL('../' + p, import.meta.url), 'utf8');
const html = await read('dist/contribute/index.html');
const script = (await read('src/components/contribute/ContributionDialog.astro')).split('<script>')[1].split('</script>')[0]
  .replace(/^\s*import .*?;\s*$/gm, '').replace(/import\.meta\.url/g, '"/contribution"').replace("await import('../../lib/gateway')", 'await loadGateway()');
const { outputText } = ts.transpileModule(script, { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
const settle = () => new Promise((r) => setTimeout(r, 20));

async function page({ open = true, replies = [], load, tick, kind = 'feedback' } = {}) {
  const dom = new JSDOM(html, { url: contribute.SITE + '/contribute/', runScripts: 'outside-only' });
  const w = dom.window, doc = w.document, ctrl = new w.AbortController(), sent = [];
  // The form may read its own lists, as built, and nothing else.
  globalThis.fetch = w.fetch = async (url) => {
    assert.match(String(url), /^\/suggest\/\w+\.json$/);
    return { ok: true, json: async () => JSON.parse(await read('dist' + url)) };
  };
  for (const name of ['Option', 'sessionStorage']) Object.defineProperty(globalThis, name, { value: w[name], configurable: true, writable: true });
  w.matchMedia = () => ({ matches: false });
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
  let checks = 0, n = 0;
  const gateway = {
    gatewayOpen: async () => open,
    personCheck: (_box, onAsk) => { if (tick) return tick(onAsk); checks++; return { token: async () => 'token' + ++n, remove: () => { checks--; } }; },
    sendSuggestion: async (what, token) => { sent.push({ ...structuredClone(what), token }); return replies.shift() ?? { ok: true }; },
  };
  const deps = { ...contribute, ...data, ...saved, createPaperPicker, makeCorrectionDraft, makeSuggestionDraft, createContributionMotion, GATEWAY: { url: 'https://gateway.test', siteKey: 'k' },
    loadGateway: load ?? (async () => gateway), onPage: (_u, init) => init(ctrl.signal) };
  new w.Function(...Object.keys(deps), outputText)(...Object.values(deps));
  const dialog = doc.querySelector('#contribution-dialog'), $ = (s) => dialog.querySelector(s);
  const set = (name, value) => { const f = $(`[data-kind]:not([disabled]) [name="${name}"]`) ?? $(`[name="${name}"]`); f.value = value; f.dispatchEvent(new w.Event('input', { bubbles: true })); };
  doc.querySelector(`.contrib-card[href*="do=${kind}"]`).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  await settle();
  for (const [k, v] of Object.entries(kind === 'feedback' ? { kind: 'An idea', details: 'Synthetic idea, used only here.' }
    : { subject: 'Physics', points: 'WPH11', url: 'https://example.org/synthetic-gateway', title: 'Synthetic', type: 'Video', creator: 'Example', why: 'Synthetic, used only here.' })) set(k, v);
  if (kind === 'resource') $('[data-kind="resource"] [name="checks"]').checked = true;
  const check = () => { $('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); assert.equal($('[data-result]').hidden, false, $('[data-status]').textContent); };
  const shown = () => ['[data-send]', '[data-continue]', '[data-copy]'].filter((s) => !$(s).hidden).join(' ');
  return { w, $, set, check, shown, sent, press: async () => { $('[data-send]').click(); await settle(); }, checks: () => checks, end: () => { ctrl.abort(); w.close(); } };
}

// Sends what was typed, with no mention of GitHub accounts.
let p = await page();
assert.match(p.$('[data-mode]').textContent, /^No account needed/);
p.check();
assert.equal(p.shown(), '[data-send]');
assert.match(p.$('[data-next]').textContent, /We don't save your address/);
await p.press();
assert.equal(p.sent.length, 1);
assert.equal(p.sent[0].kind, 'feedback');
assert.equal(p.sent[0].fields.details, 'Synthetic idea, used only here.');
assert.equal(p.w.sessionStorage.getItem('arsenal-suggestion'), '[]', 'what was sent is no longer kept as a draft');
assert.match(p.sent[0].receipt, /^[0-9a-f-]{36}$/);
assert.equal(p.$('[data-check]').textContent, 'Sent. Thank you!');
assert.equal(p.$('[aria-current="step"]').textContent, 'Sent');
assert.equal(p.shown(), '');
assert.equal(p.$('[data-done]').hidden, false);
assert.equal(p.$('[data-edit]').hidden, true);
assert.equal(p.checks(), 0, 'the person check is taken away again');
p.end();

// Trying again keeps the receipt and gets a new token; changed answers get a new receipt. GitHub is offered too.
p = await page({ replies: [{ ok: false, again: true, message: 'Try that again.' }, { ok: false, again: true, message: 'Again.' }] });
p.check(); await p.press();
assert.equal(p.$('[data-next]').textContent, 'Try that again.');
assert.equal(p.shown(), '[data-send] [data-continue]');
await p.press();
assert.equal(p.sent[1].receipt, p.sent[0].receipt);
assert.notEqual(p.sent[1].token, p.sent[0].token);
p.$('[data-edit]').click(); p.set('details', 'Different words this time round.'); p.check(); await p.press();
assert.notEqual(p.sent[2].receipt, p.sent[0].receipt);
p.end();

// When trying again can't help, GitHub is the one way on.
p = await page({ replies: [{ ok: false, again: false, message: 'Enough for today.' }] });
p.check(); await p.press();
assert.equal(p.shown(), '[data-continue]');
assert.ok(p.$('[data-continue]').classList.contains('primary'));
p.$('[data-continue]').click();
assert.equal(p.$('[aria-current="step"]').textContent, 'Post on GitHub');
p.end();

// Credit by GitHub username goes through GitHub.
p = await page({ kind: 'resource' });
assert.match(p.$('[data-mode]').textContent, /^No account needed/);
p.set('credit', 'My GitHub username');
assert.match(p.$('[data-mode]').textContent, /your own GitHub account/);
p.check();
assert.equal(p.shown(), '[data-continue]');
p.end();

// Closed, or not loading at all: exactly the old way.
for (const way of [{ open: false }, { load: async () => { throw new Error('offline'); } }]) {
  p = await page(way);
  assert.match(p.$('[data-mode]').textContent, /free GitHub account/);
  p.check();
  assert.equal(p.shown(), '[data-continue]');
  assert.equal(p.$('[data-step]:last-child').textContent, 'Post on GitHub');
  p.end();
}

// Closing halfway through sending doesn't bring an old answer back into a new form.
p = await page();
p.check(); p.$('[data-send]').click(); p.$('[data-close]').click(); await settle();
assert.notEqual(p.$('[data-check]').textContent, 'Sent. Thank you!');
assert.equal(p.checks(), 0);
p.end();
// If Cloudflare wants a box ticked after Send was pressed, the form says what it's waiting for.
let ticked;
p = await page({ tick: (onAsk) => ({ asks: false, token: () => { onAsk(); return new Promise((r) => { ticked = r; }); }, remove() {} }) });
p.check(); await p.press();
assert.match(p.$('[data-next]').textContent, /^Tick the box below/);
ticked('t'); await settle();
assert.equal(p.$('[data-check]').textContent, 'Sent. Thank you!');
p.end();
console.log('PASS: the form sends through the gateway, tries again safely and falls back to GitHub');
