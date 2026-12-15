/* Automated accessibility checks run as part of `pnpm run build`:
   1. Verifies WCAG 2.1 AA contrast (>= 4.5:1) for every palette in src/styles/palettes.css, and AAA (>= 7:1) for High Contrast.
   2. Runs axe-core over the built static HTML of key pages (home, subject hub, lab, past paper, mock builder, accessibility page)
      and fails on any serious or critical violation. */

import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import axe from 'axe-core';
import { checkContributionContext } from './check-contribution-context.mjs';

const ROOT = process.cwd();

function hexToRgb(h) {
  h = h.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lum([r, g, b]) {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function cr(a, b) {
  const l1 = lum(hexToRgb(a));
  const l2 = lum(hexToRgb(b));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function checkPalettes() {
  const css = fs.readFileSync(path.join(ROOT, 'src/styles/palettes.css'), 'utf8');
  const failures = [];
  let checked = 0;
  for (const line of css.split('\n')) {
    const m = line.match(/data-palette="([^"]+)"\]\[data-mode="([^"]+)"\]\{([^}]+)\}/);
    if (!m) continue;
    const [, pal, mode, body] = m;
    const vars = {};
    for (const kv of body.split(';')) {
      const [k, v] = kv.split(':');
      if (k && v && v.trim().startsWith('#') && v.trim().length === 7) vars[k.trim()] = v.trim();
    }
    if (!vars['--bg'] || !vars['--surf'] || !vars['--ink']) continue;
    checked++;
    const min = pal === 'hc' ? 7.0 : 4.5;
    const pairs = [
      ['--ink on --bg', vars['--ink'], vars['--bg']],
      ['--ink on --surf', vars['--ink'], vars['--surf']],
      ['--muted on --bg', vars['--muted'], vars['--bg']],
      ['--muted on --surf', vars['--muted'], vars['--surf']],
      ['--accent on --bg', vars['--accent'], vars['--bg']],
      ['--accent on --surf', vars['--accent'], vars['--surf']],
      ['--accent-ink on --accent', vars['--accent-ink'], vars['--accent']],
      ['--redox on --bg', vars['--redox'], vars['--bg']],
      ['--redox on --surf', vars['--redox'], vars['--surf']],
      ['--acidbase on --bg', vars['--acidbase'], vars['--bg']],
      ['--acidbase on --surf', vars['--acidbase'], vars['--surf']],
    ];
    for (const [label, a, b] of pairs) {
      if (!a || !b) continue;
      const ratio = cr(a, b);
      if (ratio < min) failures.push(`${pal} (${mode}) ${label}: ${ratio.toFixed(2)}:1 < ${min}:1`);
    }
  }
  if (checked === 0) throw new Error('No palettes found in src/styles/palettes.css');
  console.log(`a11y: checked contrast across ${checked} palette variants.`);
  return failures;
}

function findSamplePaper() {
  const dir = path.join(ROOT, 'dist/papers/physics');
  if (!fs.existsSync(dir)) return null;
  const skip = new Set(['topics', 'insights', 'resources', 'bank', 'mock']);
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isDirectory() || skip.has(ent.name)) continue;
    const p = path.join(dir, ent.name, 'index.html');
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function checkPages() {
  const dist = path.join(ROOT, 'dist');
  const pages = [
    path.join(dist, 'index.html'),
    path.join(dist, 'physics/index.html'),
    path.join(dist, 'physics/star-lab/index.html'),
    path.join(dist, 'papers/physics/index.html'),
    path.join(dist, 'accessibility/index.html'),
    path.join(dist, 'contribute/index.html'),
    path.join(dist, 'next/contribute/index.html'),
  ];
  const samplePaper = findSamplePaper();
  if (samplePaper) pages.push(samplePaper);
  // Check both navigation layouts and the shared contribution dialogs.
  pages.push(path.join(dist, 'next/index.html'));
  if (samplePaper) pages.push(path.join(dist, 'next/physics/papers', path.basename(path.dirname(samplePaper)), 'index.html'));

  const failures = [];
  for (const file of pages) {
    if (!fs.existsSync(file)) {
      failures.push(`Missing built page: ${path.relative(ROOT, file)}`);
      continue;
    }
    const html = fs.readFileSync(file, 'utf8');
    const dom = new JSDOM(html, { url: 'https://ial-arsenal.thecodeheist.is-a.dev/' });
    const { window } = dom;
    // Both guide routes must contain the same five form links, sixth tracker and exactly one of each dialog.
    if (file === path.join(dist, 'contribute/index.html') || file === path.join(dist, 'next/contribute/index.html')) {
      const doc = window.document;
      const cards = [...doc.querySelectorAll('.contrib-grid .contrib-card')];
      const templates = cards.map(a => new URL(a.href).searchParams.get('template')).filter(Boolean);
      const flat = file === path.join(dist, 'next/contribute/index.html');
      if (cards.length !== 6 || templates.join(',') !== 'correction.yml,mcq-explanation.yml,resource.yml,recall.yml,feedback.yml' ||
        cards.some(a => !a.querySelector('[data-card-icon]')) || doc.querySelectorAll('.contrib-detail').length !== 4 ||
        doc.querySelectorAll('#correction-dialog').length !== 1 || doc.querySelectorAll('#suggestion-dialog').length !== 1 ||
        (doc.documentElement.getAttribute('data-ui') === 'flat') !== flat ||
        !doc.querySelector('footer a[href="' + (flat ? '/next/contribute/' : '/contribute/') + '"]')) {
        failures.push(path.relative(ROOT, file) + ': shared contribution guide contract failed');
      }
    }
    // axe-core inspects the document inside jsdom; disable rules that require real CSS layout/paint.
    const results = await axe.run(window.document.documentElement, {
      rules: {
        'color-contrast': { enabled: false },
        region: { enabled: false },
      },
    });
    const bad = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    const rel = path.relative(ROOT, file);
    if (bad.length) {
      for (const v of bad) {
        failures.push(`${rel}: [${v.impact}] ${v.id} — ${v.help} (${v.nodes.length} node${v.nodes.length === 1 ? '' : 's'})`);
      }
    } else {
      console.log(`a11y: PASS ${rel} (0 serious/critical violations)`);
    }
    dom.window.close();
  }
  return failures;
}

function checkPhoneNavigationSource() {
  const css = fs.readFileSync(path.join(ROOT, 'src/styles/flat.css'), 'utf8');
  const shell = fs.readFileSync(path.join(ROOT, 'src/layouts/Shell.astro'), 'utf8');
  const errors = [];
  if (!/:root\[data-surface="phone"\]\s+\.flat\s+\.bar-nav\s*\{\s*display\s*:\s*none\s*;?\s*\}/.test(css)) {
    errors.push('Flat phone layout must hide redundant top subject navigation.');
  }
  if (!shell.includes('class="app-tabbar"') || !shell.includes('<PerfPicker client:load />') ||
      !shell.includes('<CommandPalette client:load />') || !shell.includes('<DataBooklet client:load />')) {
    errors.push('Flat shell must retain bottom navigation and header tools.');
  }
  return errors;
}

const paletteFails = checkPalettes();
const pageFails = await checkPages();
const contextFails = checkContributionContext(ROOT);
const all = [...paletteFails, ...pageFails, ...contextFails, ...checkPhoneNavigationSource()];

if (all.length) {
  console.error('\na11y check failed:');
  for (const f of all) console.error('  -', f);
  process.exit(1);
}
console.log('a11y: all palette contrast and axe-core checks passed.');
