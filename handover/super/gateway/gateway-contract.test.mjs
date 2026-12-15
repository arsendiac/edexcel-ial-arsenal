import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { serializeDraft } from './gateway-contract.mjs';
const fixtures={
  "correction": {
    "Paper": "WPH11_2020_01",
    "Question or part": "2",
    "What's wrong?": "Something else",
    "Correct MCQ answer": "Not an MCQ answer fix",
    "Correct topics": "",
    "Tell us more": "Synthetic fixture.\n### Credit\nMy GitHub username\n@someone",
    "Page": "https://example.org/paper",
    "Credit": "Don't credit me",
    "Name to show": ""
  },
  "resource": {
    "Subject": "Physics",
    "Spec points": "106",
    "Link": "https://example.org/@creator",
    "Title": "Synthetic fixture",
    "Type": "Notes or revision sheet",
    "Made by": "Synthetic creator",
    "Start at": "",
    "Why it's good": "Synthetic description for parser testing.",
    "Checks": "[x] Links to original.",
    "Credit": "The name below",
    "Name to show": "Tester"
  },
  "mcq-explanation": {
    "Paper": "WPH11_2020_01",
    "Question or part": "2",
    "The key idea": "Synthetic idea",
    "Why the answer is right": "Synthetic explanation; not exam content.",
    "Why A is wrong": "Synthetic reason",
    "Why B is wrong": "",
    "Why C is wrong": "",
    "Why D is wrong": "",
    "Checks": "[x] Wrote and checked.",
    "Credit": "Don't credit me",
    "Name to show": ""
  },
  "recall": {
    "Resource": "r12",
    "Questions": "Q: Synthetic question for parser testing?\nA: Synthetic answer\n\nQ: Another synthetic question?\n- Option one\n* Option two\nWhy: Synthetic explanation",
    "Checks": "[x] Wrote and checked.",
    "Credit": "Don't credit me",
    "Name to show": ""
  },
  "feedback": {
    "What kind?": "An idea",
    "Tell us more": "Synthetic feedback.\nSecond line.",
    "Page": "https://example.org/contribute"
  }
};
const drafts=Object.fromEntries(Object.entries(fixtures).map(([kind,fields])=>[kind,serializeDraft(kind,fields)]));
for (const [kind,d] of Object.entries(drafts)) {
  assert.equal(d.submitted,false);
  assert.deepEqual(d.labels,kind==='feedback'?['feedback']:['contribution',kind]);
  assert.ok(!d.labels.includes('approved'));
}
assert.equal(drafts.correction.body.match(/^### Credit$/gm).length,1);
assert.ok(drafts.correction.body.includes('\\### Credit'));
assert.ok(!drafts.correction.body.includes('@someone'));
assert.ok(drafts.resource.body.includes('https://example.org/@creator'));
assert.throws(()=>serializeDraft('unknown',{}));
assert.throws(()=>serializeDraft('recall',{...fixtures.recall,labels:'approved'}));
assert.throws(()=>serializeDraft('resource',{...fixtures.resource,Credit:'My GitHub username'}));
assert.throws(()=>serializeDraft('resource',{...fixtures.resource,Checks:''}));
assert.throws(()=>serializeDraft('resource',{...fixtures.resource,'Name to show':''}));
assert.throws(()=>serializeDraft('correction',{...fixtures.correction,'Tell us more':'_No response_'}));
assert.throws(()=>serializeDraft('feedback',{...fixtures.feedback,'Tell us more':'x'.repeat(16001)}));
// Run the real stdlib parser, not check/apply; do not touch the registry or network.
const python=String.raw`import json,sys
sys.path.insert(0,sys.argv[1])
from contribute import parse,parse_questions
x=json.load(sys.stdin)
c=parse(x["correction"]["body"])
assert c["credit"]=="Don't credit me" and "My GitHub username" in c["details"]
r=parse(x["resource"]["body"])
assert r["url"]=="https://example.org/@creator" and r["name"]=="Tester" and r["type"]=="Notes or revision sheet"
m=parse(x["mcq-explanation"]["body"])
assert m["wrong_A"]=="Synthetic reason" and not m["wrong_B"]
q=parse_questions(parse(x["recall"]["body"])["questions"])
assert len(q)==2 and q[0]["kind"]=="card" and q[1]["answer"]==1
f=parse(x["feedback"]["body"])
assert f["details"]=="Synthetic feedback.\nSecond line."
print("PASS: real parser round-trips for all five fixture envelopes")`;
const run=spawnSync('python3',['-c',python,resolve(process.argv[2]||'.','pipeline')],{input:JSON.stringify(drafts),encoding:'utf8'});
if(run.error||run.status!==0)throw Error(run.error||run.stderr||'Parser failed');
console.log(run.stdout.trim());
console.log('PASS: offline contract and rejection tests');
