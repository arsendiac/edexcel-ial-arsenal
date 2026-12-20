import assert from 'node:assert/strict';
import { makeCorrectionDraft, normalizeCorrectionContext } from '../src/lib/correctionDraft.ts';
const data = {paper:'wph11_2020_01', part:'2', what:'The MCQ answer is wrong', answer:'B', topics:'stale', details:'Evidence & + # ✓', credit:"Don't credit me", name:'stale'};
const read = (input) => Object.fromEntries(makeCorrectionDraft(input).fields);
const mcq = read(data);
assert.equal(makeCorrectionDraft(data).title, 'Fix: WPH11_2020_01 2');
assert.equal(mcq.Paper, 'WPH11_2020_01');
assert.equal(mcq['Correct MCQ answer'], 'B');
assert.equal(mcq['Tell us more'], data.details);
assert.equal(mcq['Correct topics'], '');
assert.equal(mcq['Name to show'], '');
assert.equal(mcq.Page, 'https://ial-arsenal.thecodeheist.is-a.dev/papers/physics/wph11_2020_01/#q2');
const tags = read({...data, part:'2(b)(i)', what:'The topic tags are wrong', topics:'106, 107', credit:'The name below', name:'Tester'});
assert.equal(tags['Question or part'], '2(b)(i)');
assert.equal(tags['Correct topics'], '106, 107');
assert.equal(tags['Correct MCQ answer'], '');
assert.equal(tags['Name to show'], 'Tester');
for (const bad of [{answer:''},{details:' '},{what:'The topic tags are wrong',topics:''},{credit:'The name below',name:''},{paper:'bad'},{part:''},{what:'made up'}]) assert.throws(() => makeCorrectionDraft({...data,...bad}));
const contexts = [["wph11_2020_01"," 2 ",true],[" WCH14_2025_10_A ","12(B)(I)",true],["WBI11_2020_01","1",true],["bad","1",false],["WPH11_2020_01","",false],["WPH11_2020_01","0",false],["WPH11_2020_01","2\nQ: injected",false],["WPH11_2020_01","2(b)(i)",true],["WPH11_2020_01","1000",false]];
for (const [paper,part,ok] of contexts) {
  if (ok) assert.ok(normalizeCorrectionContext(paper,part));
  else assert.throws(()=>normalizeCorrectionContext(paper,part));
}
assert.deepEqual(normalizeCorrectionContext(' wch14_2025_10_a ','12(B)(I)'),{paper:'WCH14_2025_10_A',part:'12(b)(i)',question:12});
assert.doesNotThrow(() => makeCorrectionDraft({...data, credit:'The name below', name:'x'.repeat(40)}));
assert.throws(() => makeCorrectionDraft({...data, credit:'The name below', name:'x'.repeat(41)}));
console.log('correction draft checks passed');
