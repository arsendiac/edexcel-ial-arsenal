/* The form's own checks against the bot's: anything the form turns down, contribute.py turns down too, and what it lets
   through passes there. Reads the built lists (dist/suggest/), so run it after a build. No network. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { linkProblem, pointsExample, pointsProblem } from '../src/lib/suggestionData.ts';

const root = path.resolve(import.meta.dirname, '..');
const list = (name) => JSON.parse(readFileSync(path.join(root, `dist/suggest/${name}.json`), 'utf8'));
const cases = [];
for (const [subject, name] of Object.entries({ physics: 'Physics', chemistry: 'Chemistry', biology: 'Biology', maths: 'Maths' })) {
  const data = list(subject), { range, unit, some } = pointsExample(data), all = data.groups.flatMap((g) => g.points);
  for (const text of [some, range, range.replace('-', ' \u2013 '), unit, unit.toLowerCase(), `${unit}, ${all[0]}`, all.slice(0, 6).join(' '), `${all[0]}.`,
    [0, 1, 2].flatMap((i) => data.groups[i].points.slice(0, 3)).join(', '), data.groups.slice(0, 7).map((g) => g.points[0]).join(','),
    data.groups.reduce((a, g) => (g.points.length > a.length ? g.points : a), []).join(','), '', ',', '999', 'W1', `${all[3]}-${all[0]}`, `${all[0]}-`])
    for (const units of [true, false]) cases.push({ subject, text, units, problem: pointsProblem(data, name, text, units) });
}
const bot = JSON.parse(execFileSync('python3', ['-c', `
import json, sys
sys.path.insert(0, "pipeline")
import contribute
out = []
for c in json.load(sys.stdin):
    try: contribute.parse_points(c["subject"], c["text"], "Points", units=c["units"]); out.append("")
    except contribute.Invalid as e: out.append(str(e))
print(json.dumps(out))`], { cwd: root, encoding: 'utf8', input: JSON.stringify(cases) }));
cases.forEach((c, i) => assert.equal(!c.problem, !bot[i], `${c.subject} "${c.text}" units=${c.units}: form says "${c.problem}", bot says "${bot[i]}"`));

const resources = list('resources');
assert.ok(resources.length);
for (const good of ['https://example.org/notes', 'http://example.org', 'https://youtu.be/abc?t=1']) assert.equal(linkProblem(good, resources), '');
for (const bad of ['youtube.com/watch', 'ftp://example.org', 'https://a:b@example.org', 'http://localhost/x', 'http://127.0.0.1/x', 'https://example.org:8443/x', resources[0].url + '/'])
  assert.ok(linkProblem(bad, resources), bad);

// Every paper and published question is there, MCQs with their answers.
const paper = list('physics').papers.find((p) => p.id === 'WPH11_2019_01');
assert.deepEqual(paper.questions[0][1][0].length, 2);
assert.ok(list('maths').papers.every((p) => p.questions.every(([, parts]) => parts.every((x) => x.length === 1))));
console.log(`PASS: ${cases.length} spec point lists judged the same by the form and the bot, links and paper lists`);
