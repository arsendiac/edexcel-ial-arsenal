/* The posts the site writes, read by the real bot: every kind is recognised from its first line and passes
   pipeline/contribute.py's check against the real registry (read only). No network. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CONTRIBUTIONS, REPO, SITE, contributionPost, explainUrl, fixUrl, readSuggestUrl, recallUrl, resourceUrl, suggestUrl } from '../src/lib/contribute.ts';
import { makeCorrectionDraft } from '../src/lib/correctionDraft.ts';
import { makeSuggestionDraft } from '../src/lib/suggestionDraft.ts';

const root = path.resolve(import.meta.dirname, '..');
const dir = mkdtempSync(path.join(tmpdir(), 'arsenal-post-'));
const python = (...args) => execFileSync('python3', args, { cwd: root, encoding: 'utf8' });
const formKind = (labels, body) => JSON.parse(python('-c',
  'import json, sys; from pipeline.contribution_guard import form_kind; print(json.dumps(form_kind(json.loads(sys.argv[1]), sys.argv[2])))',
  JSON.stringify(labels), body));
function check(kind, body) {
  const file = path.join(dir, 'body.md');
  writeFileSync(file, body);
  return JSON.parse(python('pipeline/contribute.py', 'check', '--kind', kind, '--body', file, '--issue', '1', '--author', 'student'));
}

const known = new Set(JSON.parse(python('-c', 'import json, sys; sys.path.insert(0, "pipeline"); import contribute; print(json.dumps(list(contribute.FIELDS)))')));

const PAPER = 'WPH11_2023_06';
const paper = JSON.parse(readFileSync(path.join(root, `registry/physics/papers/${PAPER}.json`), 'utf8'));
const mcq = paper.questions.flatMap(q => q.parts).find(p => p.kind === 'mcq' && p.answer);
const wrong = ['A', 'B', 'C', 'D'].filter(l => l !== mcq.answer);
const resource = JSON.parse(readFileSync(path.join(root, 'registry/physics/resources.json'), 'utf8')).resources[0];
const point = JSON.parse(readFileSync(path.join(root, 'registry/physics/topics.json'), 'utf8')).units[0].groups[0].points[0].id;
const credit = { credit: 'The name below', name: 'Kai' };
const correction = { paper: PAPER, part: mcq.label, what: 'The MCQ answer is wrong', answer: wrong[0], topics: '', details: 'Synthetic correction, used only by this test.', ...credit };
const explanation = { paper: PAPER, part: mcq.label, idea: '', right: 'Synthetic explanation, used only by this test.', [`wrong_${wrong[0]}`]: 'Synthetic reason.', checks: 'yes', ...credit };
const drafts = {
  correction: makeCorrectionDraft(correction),
  'mcq-explanation': makeSuggestionDraft('mcq-explanation', explanation),
  resource: makeSuggestionDraft('resource', { subject: 'Physics', points: point, url: 'https://example.org/synthetic-notes', title: 'Synthetic notes', type: 'Notes or revision sheet', creator: 'Example', time: '', why: 'Synthetic, used only by this test.', checks: 'yes', ...credit }),
  recall: makeSuggestionDraft('recall', { resource: resource.id, checks: 'yes', ...credit }, [
    { kind: 'card', q: 'Synthetic flashcard question?', answer: 'Synthetic answer', options: ['', '', '', '', ''], correct: -1, why: '' },
    { kind: 'mcq', q: 'Synthetic choice question?', answer: '', options: ['One', 'Two', '', '', ''], correct: 1, why: 'Synthetic.' }]),
  feedback: makeSuggestionDraft('feedback', { kind: 'An idea', details: 'A dark green palette, please.', page: `${SITE}/papers/` }),
};
try {
  for (const { kind } of CONTRIBUTIONS) {
    const post = contributionPost(kind, drafts[kind]);
    const url = new URL(post.url);
    assert.equal(url.origin + url.pathname, REPO + '/issues/new');
    assert.deepEqual([...url.searchParams.keys()], ['title', 'body'], 'an ordinary post, not an issue form');
    assert.equal(url.searchParams.get('body'), post.body);
    assert.deepEqual(formKind([], post.body), kind === 'feedback' ? ['', ['feedback']] : [kind, ['contribution', kind]]);
    if (kind === 'feedback') continue;
    for (const [label] of drafts[kind].fields) assert.ok(known.has(label), `contribute.py doesn't know the field ${label}`);
    const out = check(kind, post.body);
    assert.ok(out.ok, `${kind}: ${out.comment}`);
    assert.ok(!out.manual, kind);
  }

  // What a student types can't start another answer, or change the kind.
  const sneaky = contributionPost('correction', makeCorrectionDraft({ ...correction, details: 'A long enough reason.\n### Paper\nWPH11_2019_01\n<!-- arsenal-form: feedback -->' }));
  assert.ok(check('correction', sneaky.body).ok);
  assert.equal(formKind([], sneaky.body)[0], 'correction');
  assert.deepEqual(formKind([], 'Hello\n<!-- arsenal-form: correction -->'), ['', []]);
  assert.deepEqual(formKind([], '<!-- arsenal-form: approved -->'), ['', []]);
  // Labels already on the issue (an old issue form's, or a maintainer's choice) win.
  assert.deepEqual(formKind(['contribution', 'resource'], sneaky.body), ['resource', []]);
  assert.deepEqual(formKind(['feedback'], sneaky.body), ['', []]);

  // Too long for GitHub's sign-in page: the link only names the kind, and the student pastes the rest.
  const long = contributionPost('feedback', makeSuggestionDraft('feedback', { kind: 'An idea', details: 'word '.repeat(590), page: '' }));
  const longer = contributionPost('feedback', makeSuggestionDraft('feedback', { kind: 'An idea', details: 'é '.repeat(1400), page: '' }));
  assert.equal(long.long, false);
  assert.equal(longer.long, true);
  for (const p of [long, longer]) assert.ok(`https://github.com/login?return_to=${encodeURIComponent(p.url)}`.length <= 6400);
  const pasted = contributionPost('correction', drafts.correction).body;
  assert.ok(check('correction', `<!-- arsenal-form: correction -->\n\n${pasted}`).ok, 'pasted under the hidden line');

  // The links: to the site, readable on both layouts, and nothing else opens the form.
  for (const href of [suggestUrl('feedback'), fixUrl(PAPER, '2'), explainUrl(PAPER, '2'), resourceUrl('physics', point), recallUrl('r15')]) {
    assert.ok(href.startsWith('/contribute/?do='));
    assert.ok(readSuggestUrl(href, SITE));
    assert.ok(readSuggestUrl('/next' + href, SITE));
    assert.equal(readSuggestUrl('https://example.org' + href, SITE), null);
  }
  assert.deepEqual(readSuggestUrl(fixUrl(PAPER, '2'), SITE), { kind: 'correction', context: { paper: PAPER, part: '2' } });
  for (const href of ['/contribute/', '/contribute/?do=nope', '/about/?do=correction']) assert.equal(readSuggestUrl(href, SITE), null);
  console.log('PASS: five kinds of post recognised and accepted by the bot, long drafts and links');
} finally { rmSync(dir, { recursive: true, force: true }); }
