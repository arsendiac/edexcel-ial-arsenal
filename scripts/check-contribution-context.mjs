/* Built-HTML checks: run after Astro builds, with no network, submissions or browser credentials. */
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';

const SITE = 'https://ial-arsenal.thecodeheist.is-a.dev';
const FORM = SITE+'/contribute/';
const OLD_FORM = /github\.com\/[^"'\s]*\/issues\/new/;   // every way to contribute starts on the site
export function checkContributionContext(root) {
  const failures = [];
  let passed = 0;
  for (const [subject, name] of Object.entries({physics:'Physics',chemistry:'Chemistry',biology:'Biology',maths:'Maths'})) {
    const registry = path.join(root, 'registry', subject);
    const {units} = JSON.parse(fs.readFileSync(path.join(registry, 'topics.json'), 'utf8'));
    const valid = new Set(units.flatMap(u=>[u.code,...u.groups.flatMap(g=>g.points.map(p=>p.id))]));
    const resourceFile = path.join(registry, 'resources.json');
    const ids = new Set(fs.existsSync(resourceFile) ? JSON.parse(fs.readFileSync(resourceFile,'utf8')).resources.map(r=>r.id) : []);
    for (const route of ['papers/'+subject+'/resources/', 'next/'+subject+'/resources/']) {
      const file = path.join(root,'dist',route,'index.html');
      const errors = [];
      if (!fs.existsSync(file)) { failures.push('Missing '+route); continue; }
      const dom = new JSDOM(fs.readFileSync(file,'utf8'), {url:SITE+'/'+route});
      try {
        const doc = dom.window.document;
        const links = [...doc.querySelectorAll('a[href]')].map(a=>new URL(a.href)).filter(u=>u.origin+u.pathname===FORM && u.searchParams.get('do'));
        const res = links.filter(u=>u.searchParams.get('do')==='resource');
        const recall = links.filter(u=>u.searchParams.get('do')==='recall');
        const feedback = links.filter(u=>u.searchParams.get('do')==='feedback');
        if (!res.some(u=>!u.searchParams.get('points'))) errors.push('missing subject-wide suggestion');
        for (const u of res) {
          const point = u.searchParams.get('points');
          if (u.searchParams.get('subject')!==name || (point && !valid.has(point))) errors.push('invalid subject or spec point: '+u.href);
        }
        for (const unit of units) if (!res.some(u=>u.searchParams.get('points')===unit.code)) errors.push('missing whole-unit suggestion: '+unit.code);
        for (const u of recall) if (!ids.has(u.searchParams.get('resource'))) errors.push('invalid recall resource: '+u.href);
        if (ids.size && !recall.length) errors.push('missing recall suggestion');
        if (!feedback.some(u=>u.searchParams.get('page')===SITE+'/'+route)) errors.push('missing contextual feedback');
        if (doc.querySelectorAll('#contribution-dialog').length!==1) errors.push('expected one shared contribution form');
      } finally { dom.window.close(); }
      if (errors.length) failures.push(...errors.map(e=>route+': '+e));
      else { passed++; console.log('contribution context: PASS '+route); }
    }
  }
  // Built pages, not just these eight: a link straight to GitHub's own form skips the site's one.
  const walk = (dir) => fs.readdirSync(dir, {withFileTypes:true}).flatMap(e=>e.isDirectory() ? walk(path.join(dir,e.name)) : e.name.endsWith('.html') ? [path.join(dir,e.name)] : []);
  for (const file of walk(path.join(root,'dist'))) {
    if (OLD_FORM.test(fs.readFileSync(file,'utf8'))) failures.push(path.relative(root,file)+': links straight to a GitHub issue form; use suggestUrl()');
  }
  console.log('contribution context: '+passed+'/8 resource routes passed');
  return failures;
}
