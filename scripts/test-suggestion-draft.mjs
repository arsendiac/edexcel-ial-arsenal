import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/lib/suggestionDraft.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {makeSuggestionDraft}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const cases=[
  [
    "resource",
    {
      "subject": "Physics",
      "points": "1.1-1.12",
      "url": "https://example.org/notes",
      "title": "Synthetic resource",
      "type": "Notes or revision sheet",
      "creator": "Example creator",
      "time": "",
      "why": "Clear synthetic description for tests.",
      "checks": "yes",
      "credit": "Don't credit me",
      "name": "Ignored"
    },
    true
  ],
  [
    "mcq-explanation",
    {
      "paper": "wph11_2020_01",
      "part": "2",
      "idea": "Synthetic idea",
      "right": "Synthetic explanation for regression tests.",
      "wrong_A": "Synthetic wrong option",
      "wrong_B": "",
      "wrong_C": "",
      "wrong_D": "",
      "checks": "yes",
      "credit": "The name below",
      "name": "Tester"
    },
    true
  ],
  [
    "resource",
    {
      "subject": "Physics",
      "points": "1.1-1.12",
      "url": "javascript:alert(1)",
      "title": "Synthetic resource",
      "type": "Notes or revision sheet",
      "creator": "Example creator",
      "time": "",
      "why": "Clear synthetic description for tests.",
      "checks": "yes",
      "credit": "Don't credit me",
      "name": "Ignored"
    },
    false
  ],
  [
    "resource",
    {
      "subject": "Physics",
      "points": "1.1-1.12",
      "url": "https://bad host",
      "title": "Synthetic resource",
      "type": "Notes or revision sheet",
      "creator": "Example creator",
      "time": "",
      "why": "Clear synthetic description for tests.",
      "checks": "yes",
      "credit": "Don't credit me",
      "name": "Ignored"
    },
    false
  ],
  [
    "resource",
    {
      "subject": "Physics",
      "points": "1.1-1.12",
      "url": "https://example.org/notes",
      "title": "Synthetic resource",
      "type": "Notes or revision sheet",
      "creator": "Example creator",
      "time": "",
      "why": "Clear synthetic description for tests.",
      "checks": "",
      "credit": "Don't credit me",
      "name": "Ignored"
    },
    false
  ],
  [
    "resource",
    {
      "subject": "Physics",
      "points": "1.1-1.12",
      "url": "https://example.org/notes",
      "title": "Synthetic resource",
      "type": "Notes or revision sheet",
      "creator": "Example creator",
      "time": "",
      "why": "short",
      "checks": "yes",
      "credit": "Don't credit me",
      "name": "Ignored"
    },
    false
  ],
  [
    "resource",
    {
      "subject": "Physics",
      "points": "1.1-1.12",
      "url": "https://example.org/notes",
      "title": "Synthetic resource",
      "type": "other",
      "creator": "Example creator",
      "time": "",
      "why": "Clear synthetic description for tests.",
      "checks": "yes",
      "credit": "Don't credit me",
      "name": "Ignored"
    },
    false
  ],
  [
    "resource",
    {
      "subject": "Physics",
      "points": "1.1-1.12",
      "url": "https://example.org/notes",
      "title": "Synthetic resource",
      "type": "Notes or revision sheet",
      "creator": "Example creator",
      "time": "two minutes",
      "why": "Clear synthetic description for tests.",
      "checks": "yes",
      "credit": "Don't credit me",
      "name": "Ignored"
    },
    false
  ],
  [
    "resource",
    {
      "subject": "History",
      "points": "1.1-1.12",
      "url": "https://example.org/notes",
      "title": "Synthetic resource",
      "type": "Notes or revision sheet",
      "creator": "Example creator",
      "time": "",
      "why": "Clear synthetic description for tests.",
      "checks": "yes",
      "credit": "Don't credit me",
      "name": "Ignored"
    },
    false
  ],
  [
    "resource",
    {
      "subject": "Physics",
      "points": "1.1-1.12",
      "url": "https://example.org/notes",
      "title": "Synthetic resource",
      "type": "Notes or revision sheet",
      "creator": "Example creator",
      "time": "",
      "why": "Clear synthetic description for tests.",
      "checks": "yes",
      "credit": "The name below",
      "name": ""
    },
    false
  ],
  [
    "resource",
    {
      "subject": "Physics",
      "points": "1.1-1.12",
      "url": "https://example.org/notes",
      "title": "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      "type": "Notes or revision sheet",
      "creator": "Example creator",
      "time": "",
      "why": "Clear synthetic description for tests.",
      "checks": "yes",
      "credit": "Don't credit me",
      "name": "Ignored"
    },
    false
  ],
  [
    "mcq-explanation",
    {
      "paper": "INVALID",
      "part": "2",
      "idea": "Synthetic idea",
      "right": "Synthetic explanation for regression tests.",
      "wrong_A": "Synthetic wrong option",
      "wrong_B": "",
      "wrong_C": "",
      "wrong_D": "",
      "checks": "yes",
      "credit": "The name below",
      "name": "Tester"
    },
    false
  ],
  [
    "mcq-explanation",
    {
      "paper": "wph11_2020_01",
      "part": "2",
      "idea": "Synthetic idea",
      "right": "short",
      "wrong_A": "Synthetic wrong option",
      "wrong_B": "",
      "wrong_C": "",
      "wrong_D": "",
      "checks": "yes",
      "credit": "The name below",
      "name": "Tester"
    },
    false
  ],
  [
    "mcq-explanation",
    {
      "paper": "wph11_2020_01",
      "part": "2",
      "idea": "Synthetic idea",
      "right": "Synthetic explanation for regression tests.",
      "wrong_A": "",
      "wrong_B": "",
      "wrong_C": "",
      "wrong_D": "",
      "checks": "yes",
      "credit": "The name below",
      "name": "Tester"
    },
    false
  ],
  [
    "mcq-explanation",
    {
      "paper": "wph11_2020_01",
      "part": "2",
      "idea": "Synthetic idea",
      "right": "Synthetic explanation for regression tests.",
      "wrong_A": "Synthetic wrong option",
      "wrong_B": "x",
      "wrong_C": "x",
      "wrong_D": "x",
      "checks": "yes",
      "credit": "The name below",
      "name": "Tester"
    },
    false
  ],
  [
    "mcq-explanation",
    {
      "paper": "wph11_2020_01",
      "part": "2",
      "idea": "Synthetic idea",
      "right": "Synthetic explanation for regression tests.",
      "wrong_A": "Synthetic wrong option",
      "wrong_B": "",
      "wrong_C": "",
      "wrong_D": "",
      "checks": "",
      "credit": "The name below",
      "name": "Tester"
    },
    false
  ],
  [
    "mcq-explanation",
    {
      "paper": "wph11_2020_01",
      "part": "2",
      "idea": "Synthetic idea",
      "right": "Synthetic explanation for regression tests.",
      "wrong_A": "Synthetic wrong option",
      "wrong_B": "",
      "wrong_C": "",
      "wrong_D": "",
      "checks": "yes",
      "credit": "The name below",
      "name": "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
    },
    false
  ],
  [
    "mcq-explanation",
    {
      "paper": "wph11_2020_01",
      "part": "2(b)(i)",
      "idea": "Synthetic idea",
      "right": "Synthetic explanation for regression tests.",
      "wrong_A": "Synthetic wrong option",
      "wrong_B": "",
      "wrong_C": "",
      "wrong_D": "",
      "checks": "yes",
      "credit": "The name below",
      "name": "Tester"
    },
    true
  ]
];
for(const [kind,input,ok] of cases) {
  if(ok) assert.ok(makeSuggestionDraft(kind,input).text);
  else assert.throws(()=>makeSuggestionDraft(kind,input));
}
assert.equal(makeSuggestionDraft('resource',cases[0][1]).prefill.name,undefined);
assert.match(makeSuggestionDraft('mcq-explanation',cases[1][1]).text,/WPH11_2020_01/);
console.log('PASS: 20 suggestion draft cases');
