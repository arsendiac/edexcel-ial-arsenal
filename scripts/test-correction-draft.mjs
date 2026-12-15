import assert from 'node:assert/strict';
import { makeCorrectionDraft, normalizeCorrectionContext } from '../src/lib/correctionDraft.ts';
const base = 'https://github.com/TheCodeHeist/edexcel-ial-arsenal/issues/new?template=correction.yml&paper=WPH11_2020_01&part=2';
const data = {part:'2', what:'The MCQ answer is wrong', answer:'B', topics:'stale', details:'Evidence & + # ✓', credit:"Don't credit me", name:'stale'};
const draft = makeCorrectionDraft(base, data);
const url = new URL(draft.url);
assert.equal(url.searchParams.get('paper'), 'WPH11_2020_01');
assert.ok(url.searchParams.get('details').includes(data.details));
assert.ok(!url.searchParams.has('topics'));
assert.ok(!url.searchParams.has('name'));
assert.ok(draft.text.includes('Correct MCQ answer: B'));
assert.equal(new URL(makeCorrectionDraft(base, {...data, part:'2(b)(i)', what:'The topic tags are wrong', topics:'106, 107', credit:'The name below', name:'Tester'}).url).searchParams.get('part'), '2(b)(i)');
for (const bad of [{...data,answer:''},{...data,details:' '},{...data,what:'The topic tags are wrong',topics:''},{...data,credit:'The name below',name:''}]) assert.throws(() => makeCorrectionDraft(base,bad));
assert.throws(() => makeCorrectionDraft('https://example.com',data));
const contexts = [["wph11_2020_01"," 2 ",true],[" WCH14_2025_10_A ","12(B)(I)",true],["WBI11_2020_01","1",true],["bad","1",false],["WPH11_2020_01","",false],["WPH11_2020_01","0",false],["WPH11_2020_01","2\nQ: injected",false],["WPH11_2020_01","2(b)(i)",true],["WPH11_2020_01","1000",false]];
for (const [paper,part,ok] of contexts) {
  if (ok) assert.ok(normalizeCorrectionContext(paper,part));
  else assert.throws(()=>normalizeCorrectionContext(paper,part));
}
assert.deepEqual(normalizeCorrectionContext(' wch14_2025_10_a ','12(B)(I)'),{paper:'WCH14_2025_10_A',part:'12(b)(i)',question:12});
console.log('21 correction draft checks passed');
