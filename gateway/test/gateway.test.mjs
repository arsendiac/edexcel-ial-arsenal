/* Runs the built Worker in Cloudflare's own runtime (Miniflare), with a pretend GitHub and Turnstile. Nothing leaves this
   computer: any address the pretend services don't know fails the test. `pnpm test` builds it first. */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createVerify, generateKeyPairSync, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { convertV4MiniflareOptions, Miniflare, Response } from 'miniflare';

const ROOT = new URL('../../', import.meta.url).pathname;
const SITE = 'https://ial-arsenal.thecodeheist.is-a.dev';
const QUEUE = 'TheCodeHeist/arsenal-suggestions-queue', PUBLIC = 'TheCodeHeist/edexcel-ial-arsenal';
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const settings = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));

let mf, issues, comments, tokens, turnstile, github, strange;

async function outside(request) {
  const url = new URL(request.url), body = ['GET', 'HEAD'].includes(request.method) ? null : await request.json();
  if (url.hostname === 'challenges.cloudflare.com') return turnstile(body);
  if (url.hostname !== 'api.github.com') { strange.push(request.url); return new Response('', { status: 500 }); }
  const auth = request.headers.get('authorization').replace('Bearer ', '');
  if (url.pathname === '/app/installations/194090995/access_tokens') {
    const [head, claims, signature] = auth.split('.');
    assert.ok(createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(pair.publicKey, signature, 'base64url'), 'signed by the App');
    assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).iss, '6267597');
    assert.deepEqual(body.permissions, { issues: 'write' });
    const token = 't' + tokens.length;
    tokens.push(body.repositories);
    return Response.json({ token, expires_at: new Date(Date.now() + 3600_000).toISOString() }, { status: 201 });
  }
  const [, repo, path] = /^\/repos\/([^/]+\/[^/]+)\/(.*)$/.exec(url.pathname);
  assert.deepEqual(tokens[auth.slice(1)], [repo.split('/')[1]], 'each token reaches one repo only');
  const before = github?.(request.method, repo, path, 'before');
  if (before) return before;
  let answer;
  if (path === 'issues' && request.method === 'POST') {
    answer = { number: issues.length + 1, repo, state: 'open', title: body.title, body: body.body, labels: (body.labels ?? []).map((name) => ({ name })) };
    issues.push(answer);
  } else if (path === 'issues') {
    const label = url.searchParams.get('labels');
    answer = issues.filter((i) => i.repo === repo && (!label || (i.state === 'open' && i.labels.some((l) => l.name === label))));
  } else {
    const issue = issues.find((i) => i.repo === repo && i.number === Number(path.split('/')[1]));
    if (request.method === 'PATCH') { Object.assign(issue, body, { labels: body.labels.map((name) => ({ name })) }); answer = issue; }
    else { comments.push([issue.number, body.body]); answer = {}; }
  }
  return github?.(request.method, repo, path, 'after') ?? Response.json(answer);
}

async function start(extra = {}) {
  await mf?.dispose();
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: 'dist/index.js', compatibilityDate: settings.compatibility_date, outboundService: outside,
    durableObjects: { LEDGER: { className: 'Ledger', useSQLite: true } },
    bindings: { ...settings.vars, GATEWAY_ENABLED: 'true', TURNSTILE_SECRET: 'x', HASH_SECRET: 'h'.repeat(32),
      GITHUB_PRIVATE_KEY: pair.privateKey.export({ type: 'pkcs1', format: 'pem' }), ...extra },
  }));
}
beforeEach(async () => {
  issues = []; comments = []; tokens = []; strange = []; github = undefined;
  turnstile = () => Response.json({ success: true, hostname: new URL(SITE).hostname, action: 'suggest' });
  await start();
});
afterEach(async () => { await mf.dispose(); mf = undefined; assert.deepEqual(strange, []); });

const FIX = { paper: 'WPH11_2019_01', part: '3', what: 'The MCQ answer is wrong', answer: 'B', topics: '', details: 'The mark scheme says B.', credit: "Don't credit me" };
const suggestion = (more = {}) => ({ kind: 'correction', receipt: randomUUID(), token: 'tok', fields: FIX, ...more });
async function send(data, { ip = '203.0.113.5', origin = SITE, ...init } = {}) {
  const r = await mf.dispatchFetch('https://gateway.test/submit', { method: 'POST', body: typeof data === 'string' ? data : JSON.stringify(data), ...init,
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...(origin && { origin }) } });
  return { status: r.status, headers: r.headers, ...(r.status === 204 ? {} : await r.json()) };
}
const runCron = async () => (await mf.getWorker()).scheduled({ cron: '*/10 * * * *' });
const label = (issue, name) => issue.labels.push({ name });

test('posts a suggestion to the private queue, and only there', async () => {
  const s = suggestion(), r = await send(s);
  assert.equal(r.ok, true);
  assert.equal(r.headers.get('access-control-allow-origin'), SITE);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].repo, QUEUE);
  assert.equal(issues[0].title, 'Fix: WPH11_2019_01 3');
  assert.deepEqual(issues[0].labels.map((l) => l.name), ['contribution', 'correction']);
  assert.ok(issues[0].body.startsWith(`<!-- arsenal-form: correction -->\n<!-- arsenal-submission: ${s.receipt} -->\n\n### Paper\n\nWPH11_2019_01`));
  assert.deepEqual(tokens, [['arsenal-suggestions-queue']]);
});

test('closed unless the switch and every secret are there', async () => {
  for (const gap of [{ GATEWAY_ENABLED: 'false' }, { GATEWAY_ENABLED: '' }, { HASH_SECRET: 'short' }, { TURNSTILE_SECRET: '' }, { GITHUB_PRIVATE_KEY: '' }]) {
    await start(gap);
    assert.equal((await send(suggestion())).code, 'closed');
    assert.deepEqual(await (await mf.dispatchFetch('https://gateway.test/status')).json(), { open: false });
    await runCron();
  }
  assert.deepEqual(tokens, []);
});

test('only our sites, only the right requests', async () => {
  assert.equal((await send(suggestion(), { origin: 'https://evil.example' })).status, 403);
  assert.equal((await send(suggestion(), { origin: '' })).status, 403);
  const pre = await send(undefined, { method: 'OPTIONS', body: undefined });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-headers'), 'content-type');
  assert.equal((await send('not json')).code, 'invalid');
  assert.equal((await send('x'.repeat(70_000))).code, 'invalid');
  assert.equal(issues.length, 0);
});

test('a failed, borrowed or broken person check posts nothing', async () => {
  for (const answer of [{ success: false }, { success: true, hostname: 'evil.example', action: 'suggest' }, { success: true, hostname: new URL(SITE).hostname, action: 'login' }]) {
    turnstile = () => Response.json(answer);
    assert.equal((await send(suggestion())).code, 'robot');
  }
  turnstile = () => new Response('down', { status: 500 });
  assert.equal((await send(suggestion())).code, 'failed');
  turnstile = () => Response.json({ success: false, 'error-codes': ['invalid-input-secret'] });
  assert.equal((await send(suggestion())).code, 'failed');
  assert.equal(issues.length, 0);
});

test('bad answers get the same messages as the form', async () => {
  const bad = async (fields, more) => (await send(suggestion({ fields: { ...FIX, ...fields }, ...more }))).message;
  assert.match(await bad({ answer: 'E' }), /corrected MCQ answer/);
  assert.match(await bad({ paper: '../../etc' }), /Choose a paper/);
  assert.match(await bad({ credit: 'My GitHub username' }), /credit option/);
  assert.match(await bad({ details: 'hi <!-- psst -->' }), /HTML/);
  assert.match(await bad({ details: 'abc\u202edef' }), /hidden characters/);
  assert.match(await bad({ details: 7 }), /missing/);
  assert.match(await bad({}, { kind: '__proto__' }), /missing/);
  assert.match(await bad({}, { receipt: '1' }), /missing/);
  assert.equal(issues.length, 0);
  assert.equal((await send(suggestion({ fields: { ...FIX, details: 'True when x<a and y>b.\n### Paper\nfake' } }))).ok, true);
  assert.match(issues[0].body, /\\### Paper\nfake/);   // can't pose as another answer
});

test('trying again never makes a second post', async () => {
  const s = suggestion();
  await Promise.all([send(s), send(s), send(s)]);
  assert.equal((await send(s)).ok, true);
  assert.equal((await send({ ...s, receipt: randomUUID() })).ok, true);   // same words from another tab
  assert.equal((await send({ ...s, fields: { ...FIX, answer: 'C' } })).code, 'different');
  assert.equal(issues.length, 1);
});

test('GitHub saying no is a clean failure that can be sent again', async () => {
  const s = suggestion();
  github = (method, _r, path, when) => when === 'before' && method === 'POST' && path === 'issues' ? new Response('', { status: 403 }) : undefined;
  assert.equal((await send(s)).code, 'failed');
  github = undefined;
  assert.equal((await send(s)).ok, true);
  assert.equal(issues.length, 1);
});

test('an unclear failure is looked up before it is sent again', async () => {
  const s = suggestion();
  github = (method, _r, path, when) => when === 'after' && method === 'POST' && path === 'issues' ? new Response('', { status: 502 }) : undefined;
  assert.equal((await send(s)).code, 'unsure');
  // While even looking fails, it stays unclear. Calling it "failed" here would post it twice later.
  github = (method) => method === 'GET' ? new Response('', { status: 403 }) : undefined;
  assert.equal((await send(s)).code, 'unsure');
  github = undefined;
  assert.equal((await send(s)).ok, true);
  assert.equal(issues.length, 1);
});

test('daily limits, per connection and overall', async () => {
  await start({ PERSON_DAY_LIMIT: '2', TOTAL_DAY_LIMIT: '4' });
  const next = (ip, n) => send(suggestion({ fields: { ...FIX, details: 'Different words ' + n } }), { ip });
  assert.equal((await next('2001:db8:1:2::1', 1)).ok, true);
  assert.equal((await next('2001:db8:1:2:aaaa::9', 2)).ok, true);          // same home, another address
  assert.equal((await next('2001:0db8:0001:0002:ffff:1:2:3', 3)).code, 'person-limit');
  assert.equal((await next('2001:db8:1:3::1', 4)).ok, true);
  assert.equal((await next('203.0.113.9', 5)).ok, true);
  assert.equal((await next('203.0.113.10', 6)).code, 'total-limit');
  assert.equal(issues.length, 4);
});

test('the ledger forgets after 30 days', async () => {
  const s = suggestion();
  await send(s);
  const ns = await mf.getDurableObjectNamespace('LEDGER'), book = ns.get(ns.idFromName('suggestions'));
  await book.sweep(Date.now() + 29 * 86_400_000);
  assert.equal(await book.claim(s.receipt, 'x', 'p', 1, 1), 'different');   // still known
  await book.sweep(Date.now() + 31 * 86_400_000);
  assert.equal(await book.claim(s.receipt, 'x', 'p', 1, 1), 'write');        // and now it isn't
});

test('`publish` copies it to the public repo once, as it reads now', async () => {
  await send(suggestion());
  await runCron();
  assert.equal(issues.length, 1);                                            // nothing goes public by itself
  issues[0].body = issues[0].body.replace('says B.', 'says B, page 4.');
  label(issues[0], 'publish');
  await runCron(); await runCron();
  assert.equal(issues.length, 2);
  assert.equal(issues[1].repo, PUBLIC);
  assert.deepEqual(issues[1].labels, []);                                    // the public workflow adds them
  assert.match(issues[1].body, /page 4/);
  assert.equal(issues[0].state, 'closed');
  assert.deepEqual(issues[0].labels.map((l) => l.name), ['contribution', 'correction', 'published']);
  assert.deepEqual(comments, [[1, `Copied to https://github.com/${PUBLIC}/issues/2`]]);
});

test('a copy that was cut off is found, not repeated; a post that is not ours is refused', async () => {
  await send(suggestion());
  label(issues[0], 'publish');
  github = (method, repo, path, when) => when === 'after' && repo === PUBLIC && method === 'POST' ? new Response('', { status: 502 }) : undefined;
  await runCron();
  assert.equal(issues[0].state, 'open');
  github = undefined;
  await runCron();
  assert.equal(issues.filter((i) => i.repo === PUBLIC).length, 1);
  assert.equal(issues[0].state, 'closed');
  issues.push({ number: 9, repo: QUEUE, state: 'open', title: 'Note', body: 'by hand', labels: [{ name: 'publish' }] });
  await runCron();
  assert.equal(issues.filter((i) => i.repo === PUBLIC).length, 1);
  assert.match(comments.at(-1)[1], /^Not copied/);
});

test('every kind passes the public repo\'s own checks', async () => {
  const credit = { credit: 'The name below', name: 'Sam', checks: 'yes' };
  const key = JSON.parse(readFileSync(ROOT + 'registry/physics/papers/WPH11_2019_01.json', 'utf8')).questions.flatMap((q) => q.parts).find((p) => p.label === '3').answer;
  const wrong = Object.fromEntries(['A', 'B', 'C', 'D'].map((l) => ['wrong_' + l, l === key ? '' : 'It gives the wrong size for the force here.']));
  const resource = JSON.parse(readFileSync(ROOT + 'registry/chemistry/resources.json', 'utf8'));
  const first = (Array.isArray(resource) ? resource : resource.resources)[0];
  const all = [
    suggestion({ fields: { ...FIX, answer: key === 'B' ? 'C' : 'B' } }),
    suggestion({ kind: 'resource', fields: { subject: 'Physics', points: '1', url: 'https://www.youtube.com/watch?v=abcdefghijk', title: 'SUVAT', type: 'Video', creator: '@physics', why: 'Clear worked examples.', ...credit } }),
    suggestion({ kind: 'mcq-explanation', fields: { paper: 'WPH11_2019_01', part: '3', right: 'The forces on it balance, so it stays still.', ...wrong, ...credit } }),
    suggestion({ kind: 'recall', fields: { resource: first.id, ...credit }, questions: [{ kind: 'card', q: 'What is an isotope?', answer: 'Same protons, different neutrons', options: [], correct: -1, why: '' }] }),
    suggestion({ kind: 'feedback', fields: { kind: 'An idea', details: 'A dark mode for the booklet.', page: '' } }),
  ];
  const dir = mkdtempSync(join(tmpdir(), 'gateway-'));
  for (const s of all) {
    const r = await send(s);
    assert.equal(r.ok, true, `${s.kind}: ${r.message}`);
    const file = join(dir, 'body.md');
    writeFileSync(file, issues.at(-1).body);
    const python = (...args) => JSON.parse(execFileSync('python3', args, { cwd: ROOT, encoding: 'utf8',
      env: { ...process.env, AUTHOR_TYPE: 'Bot', CONTRIBUTION_APP_LOGIN: 'arsenal-app[bot]' } }));
    const [kind, labels] = python('-c', 'import json,sys; from pipeline.contribution_guard import form_kind; print(json.dumps(form_kind([], open(sys.argv[1]).read())))', file);
    assert.deepEqual(labels, issues.at(-1).labels.map((l) => l.name));
    if (s.kind === 'feedback') { assert.equal(kind, ''); continue; }
    assert.equal(kind, s.kind);
    const out = python('pipeline/contribute.py', 'check', '--kind', kind, '--body', file, '--issue', '1', '--author', 'arsenal-app[bot]');
    assert.equal(out.ok, true, out.comment);
  }
});
