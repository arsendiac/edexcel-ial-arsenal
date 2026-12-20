// Load the real registry module with synthetic glob results; no registry files or network are touched.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
const source = await readFile(new URL('../src/lib/papers/registry.ts', import.meta.url), 'utf8');
const js = stripTypeScriptTypes(source).replace(/import\.meta\.glob\s*\(/g, 'fixtureGlob(');
const resource = url => ({ id: 'fixture', url, title: 'Synthetic resource', preview: true });
let serial = 0;
async function load(url) {
  const fixture = { '/registry/physics/resources.json': { resources: [resource(url)] } };
  const preamble = `const fixtureGlob = pattern => pattern.endsWith('/resources.json') ? ${JSON.stringify(fixture)} : {};\n`;
  return import('data:text/javascript;base64,' + Buffer.from(preamble + js + '\n// ' + serial++).toString('base64'));
}
let count = 0;
for (const url of ['https://example.org/file.pdf', 'http://example.org/notes', 'https://example.org:443/a',
  'https://drive.google.com/file/d/abc_123/view', 'https://www.youtube.com/watch?v=abcdefghijk']) {
  const m = await load(url);
  assert.equal(m.resourcesFor('physics').length, 1); count++;
}
for (const url of ['javascript:alert(1)', 'data:text/html,x', 'http://127.0.0.1/a', 'https://localhost/a',
  'http://[::1]/a', 'http://2130706433/a', 'http://0x7f000001/a', 'https://service.internal/a',
  'https://user@example.org/a', 'https://example.org:8080/a', 'https://example.org\\a',
  'https://example.org/a\nb', 'https://@example.org/a', 'https://example.org/' + 'x'.repeat(500)]) {
  await assert.rejects(load(url), /invalid public HTTP\(S\) resource URL/); count++;
}
const m = await load('https://example.org/file.pdf');
assert.deepEqual(m.previewOf(resource('https://example.org/file.pdf')), { src: 'https://example.org/file.pdf', drive: false }); count++;
assert.equal(m.previewOf({ ...resource('https://example.org/file.pdf'), preview: false }), undefined); count++;
assert.equal(m.previewOf(resource('http://example.org/file.pdf')), undefined); count++;
assert.deepEqual(m.previewOf(resource('https://drive.google.com/file/d/abc_123/view')), { src: 'https://drive.google.com/file/d/abc_123/preview', drive: true }); count++;
assert.equal(m.youtubeId('https://www.youtube.com/watch?v=abcdefghijk'), 'abcdefghijk'); count++;
assert.equal(m.youtubeId('https://youtube.example.org/watch?v=abcdefghijk'), undefined); count++;
console.log(`${count} resource registry and preview assertions passed`);
