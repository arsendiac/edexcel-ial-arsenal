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
const answers=(...args)=>Object.fromEntries(makeSuggestionDraft(...args).fields);
for(const [kind,input,ok] of cases) {
  if(ok) assert.ok(makeSuggestionDraft(kind,input).fields.length);
  else assert.throws(()=>makeSuggestionDraft(kind,input));
}
assert.equal(answers('resource',cases[0][1])['Name to show'],'');
assert.equal(answers('mcq-explanation',cases[1][1]).Paper,'WPH11_2020_01');
const extraCases = [["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"mcq","q":"Another synthetic question?","answer":"","options":["Option one","Option two","","",""],"correct":1,"why":"Synthetic explanation"}],true],["recall",{"resource":"https://example.org/notes","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""}],true],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""}],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""},{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""}],false],["recall",{"resource":"r12","checks":"","credit":"Don't credit me","name":"Ignored"},[{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""}],false],["recall",{"resource":"javascript:bad","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""}],false],["recall",{"resource":"r12","checks":"yes","credit":"The name below","name":""},[{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""}],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"card","q":"short","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":""}],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"card","q":"Synthetic question for testing?","answer":"","options":["","","","",""],"correct":-1,"why":""}],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"card","q":"Synthetic question for testing?","answer":"Synthetic answer","options":["","","","",""],"correct":-1,"why":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"}],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"mcq","q":"Another synthetic question?","answer":"","options":["Option one","Option two","","",""],"correct":-1,"why":"Synthetic explanation"}],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"mcq","q":"Another synthetic question?","answer":"","options":["Option one","Option two","","",""],"correct":4,"why":"Synthetic explanation"}],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"mcq","q":"Another synthetic question?","answer":"","options":["A","a","","",""],"correct":1,"why":"Synthetic explanation"}],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"mcq","q":"Another synthetic question?","answer":"","options":["One","","","",""],"correct":0,"why":"Synthetic explanation"}],false],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"mcq","q":"Another synthetic question?","answer":"","options":["1","2","3","4","5"],"correct":4,"why":"Synthetic explanation"}],true],["recall",{"resource":"r12","checks":"yes","credit":"Don't credit me","name":"Ignored"},[{"kind":"mcq","q":"Another synthetic question?","answer":"","options":["1","2","","","5"],"correct":4,"why":"Synthetic explanation"}],true],["feedback",{"kind":"An idea","details":"First line.\nSecond line.","page":"https://example.org/topic"},[],true],["feedback",{"kind":"An idea","details":"First line.\nSecond line.","page":""},[],true],["feedback",{"kind":"Unknown","details":"First line.\nSecond line.","page":"https://example.org/topic"},[],false],["feedback",{"kind":"An idea","details":"  ","page":"https://example.org/topic"},[],false],["feedback",{"kind":"An idea","details":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx","page":"https://example.org/topic"},[],false],["feedback",{"kind":"An idea","details":"First line.\nSecond line.","page":"javascript:bad"},[],false]];
for (const [kind,input,items,ok] of extraCases) {
  if (ok) assert.ok(makeSuggestionDraft(kind,input,items).fields.length);
  else assert.throws(()=>makeSuggestionDraft(kind,input,items));
}
const recallDraft=answers('recall',extraCases[0][1],extraCases[0][2]);
assert.equal(recallDraft.Questions,"Q: Synthetic question for testing?\nA: Synthetic answer\n\nQ: Another synthetic question?\n- Option one\n* Option two\nWhy: Synthetic explanation");
assert.equal(recallDraft['Name to show'],'');
assert.ok(recallDraft.Credit==="Don't credit me");
const feedbackDraft=answers('feedback',extraCases[17][1]);
assert.equal(feedbackDraft['Tell us more'],"First line.\nSecond line.");
assert.ok(!('Credit' in feedbackDraft));
assert.equal(answers('recall',extraCases[0][1],[{"kind":"card","q":"Question text\nQ: injected heading?","answer":"Answer\n* hidden option","options":["","","","",""],"correct":-1,"why":""}]).Questions.split('\n').length,2);
console.log('PASS: 20 original suggestion checks and 29 recall/feedback checks');
