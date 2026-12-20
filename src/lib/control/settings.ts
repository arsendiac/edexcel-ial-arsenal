/* Every setting as something to type: "dark", "nord", "bigger text", "eco", "reading guide off". Each one says whether
   it's on now, changes on the spot, and leaves the control centre open so the next one can be tried. */
import { PALETTES, type PaletteId } from '../../data/palettes';
import { getTheme, setTheme, type Mode } from '../theme';
import { getPerf, setPerf, setPreset, resetPerf, type PerfPreset } from '../perf';
import { getA11y, setA11y, resetA11y, TEXT_SIZES, type TextPct } from '../a11y';
import { getSurface, setSurfacePref, type SurfacePref } from '../surface';
import { getLayout, setLayout } from '../layoutChoice';
import { checkVersion, refresh } from '../update';
import { HELP, kernel, setHelp } from '../kernel/store.svelte';
import type { CmdItem } from '../searchIndex';

const base = { tag: 'Setting', changes: true, keep: true, boost: 0.4 } as const;
/** An on/off switch. */
const sw = (id: string, title: string, sub: string, keywords: string, on: () => boolean, set: (v: boolean) => void): CmdItem =>
  ({ ...base, id: `set-${id}`, title, sub, keywords: `${keywords} setting switch toggle`, on, run: (want) => { const v = want ?? !on(); if (v !== on()) set(v); } });
/** One of a set: picking it when it's on already does nothing. `off`: what "… off" means, where that's clear. */
const one = (id: string, title: string, sub: string, keywords: string, on: () => boolean, set: () => void, off?: () => void): CmdItem =>
  ({ ...base, id: `set-${id}`, title, sub, keywords: `${keywords} setting`, on, run: (want) => { if (want === false) { if (off && on()) off(); } else if (!on()) set(); } });

export function settings(): CmdItem[] {
  const d = document.documentElement.dataset;
  const flat = d.ui === 'flat' || d.labUi === 'flat';
  const mode = (m: Mode, title: string, sub: string, kw: string, off?: Mode) =>
    one(`mode-${m}`, title, sub, `${kw} theme appearance colours`, () => getTheme().mode === m, () => setTheme({ mode: m }), off && (() => setTheme({ mode: off })));
  const preset = (p: Exclude<PerfPreset, 'custom'>, title: string, sub: string, kw: string) =>
    one(`perf-${p}`, title, sub, `${kw} performance graphics quality`, () => getPerf().preset === p, () => setPreset(p), p === 'full' ? undefined : () => setPreset('full'));
  const text = (by: 1 | -1) => () => {
    const i = TEXT_SIZES.indexOf(getA11y().textSize) + by;
    if (i < 0 || i >= TEXT_SIZES.length) throw new Error(`The text is already as ${by > 0 ? 'big' : 'small'} as it goes.`);
    setA11y({ textSize: TEXT_SIZES[i] });
    return `Text size ${TEXT_SIZES[i]}%`;
  };
  const surf = (p: SurfacePref, title: string, sub: string, kw: string) =>
    one(`surface-${p}`, title, sub, `${kw} layout view screen`, () => getSurface().pref === p, () => setSurfacePref(p), p === 'auto' ? undefined : () => setSurfacePref('auto'));

  return [
    mode('dark', 'Dark mode', 'Dark background, light text', 'night black', 'light'),
    mode('light', 'Light mode', 'Light background, dark text', 'day white bright', 'dark'),
    mode('auto', 'Match my device’s light or dark', 'Follows your phone or computer', 'auto automatic system mode'),
    ...(Object.keys(PALETTES) as PaletteId[]).map((p) => one(`pal-${p}`, `${PALETTES[p].name} colours`,
      p === 'hc' ? 'The strongest contrast, for low vision' : `${PALETTES[p].light.v} in light mode, ${PALETTES[p].dark.v} in dark`,
      `palette theme colour color scheme ${PALETTES[p].light.v} ${PALETTES[p].dark.v} ${p === 'hc' ? 'aaa accessibility low vision' : p === 'mono' ? 'black white grey gray' : p === 'catppuccin' ? 'default' : ''}`,
      () => getTheme().palette === p, () => setTheme({ palette: p }), () => setTheme({ palette: 'catppuccin' }))),

    { ...base, id: 'set-text-up', title: 'Bigger text', sub: 'One size up', keywords: 'text size larger increase zoom font big', run: text(1) },
    { ...base, id: 'set-text-down', title: 'Smaller text', sub: 'One size down', keywords: 'text size decrease font small', run: text(-1) },
    ...TEXT_SIZES.map((n: TextPct) => one(`text-${n}`, `Text size ${n}%`, n === 100 ? 'The normal size' : n < 100 ? 'Smaller than normal' : 'Bigger than normal',
      `font ${n} ${n === 100 ? 'normal default reset' : ''}`, () => getA11y().textSize === n, () => setA11y({ textSize: n }))),
    sw('dyslexia', 'Dyslexia-friendly font', 'Atkinson Hyperlegible everywhere', 'dyslexic accessibility reading letters', () => getA11y().font === 'dyslexia', (v) => setA11y({ font: v ? 'dyslexia' : 'default' })),
    sw('spacing', 'Relaxed text spacing', 'More room between lines and letters', 'line letter wide accessibility', () => getA11y().spacing === 'relaxed', (v) => setA11y({ spacing: v ? 'relaxed' : 'default' })),
    sw('cb', 'Colour-blind mode', 'Blue and orange for right and wrong', 'colorblind color deuteranopia protanopia okabe ito accessibility', () => getA11y().colorBlind, (v) => setA11y({ colorBlind: v })),
    sw('guide', 'Reading guide', 'A band that follows your pointer', 'ruler line focus dyslexia accessibility', () => getA11y().readingGuide, (v) => setA11y({ readingGuide: v })),
    sw('astext', 'Read questions as text', 'Shows the words pulled from the paper, for screen readers', 'accessibility screen reader', () => getA11y().readAsText, (v) => setA11y({ readAsText: v })),

    preset('full', 'Full graphics', 'Background glow, 3D glow, 60 fps', 'high best'),
    preset('balanced', 'Balanced graphics', 'Plain backgrounds, 3D glow', 'medium middle'),
    preset('eco', 'Eco mode', 'Plain backgrounds, simpler 3D, 30 fps. Saves battery', 'battery saver lag slow smooth fast low potato'),
    sw('motion', 'Reduce motion', 'Stops animations and spinning', 'reduced animation transitions still accessibility', () => getPerf().reducedMotion, (v) => setPerf({ reducedMotion: v })),
    ...(flat ? [] : [sw('glass', 'See-through panels', 'Blurred glass behind panels', 'transparency blur glass', () => getPerf().glass, (v) => setPerf({ glass: v }))]),
    ...(d.labUi === 'flat' ? [] : [sw('glow', 'Background glow', 'Soft colour behind the page', 'aurora background bloom', () => getPerf().aurora, (v) => setPerf({ aurora: v }))]),
    sw('bloom', '3D glow', 'Glow on the 3D labs', 'bloom shine', () => getPerf().bloom, (v) => setPerf({ bloom: v })),
    sw('fps', 'FPS counter', 'Shows how smoothly the page is running', 'frames per second speed', () => getPerf().showFps, (v) => setPerf({ showFps: v })),

    surf('auto', 'Pick the layout for me', 'Phone or desktop layout, by your screen', 'automatic'),
    surf('app', 'Phone app layout', 'Tabs along the bottom, as on a phone', 'mobile tablet'),
    surf('desktop', 'Desktop layout', 'The full page, even on a small screen', 'computer'),
    { ...one('next', 'New site design (Beta)', 'The redesign', 'redesign layout switch version', () => getLayout() === 'next', () => { setLayout('next'); }, () => { setLayout('classic'); }), keep: false },
    { ...one('classic', 'Classic site design', 'The original look', 'old layout switch version', () => getLayout() === 'classic', () => { setLayout('classic'); }, () => { setLayout('next'); }), keep: false },

    ...HELP.map((h) => one(`help-${h.id}`, `Kernel: ${h.label.toLowerCase()}`, h.about, 'ai help level how much answers', () => kernel.help === h.id, () => setHelp(h.id), () => setHelp('steps'))),

    { ...base, id: 'set-all', title: 'Open Settings', sub: 'Everything in one place', keywords: 'settings preferences options theme configure', changes: false, keep: false, boost: 1,
      run: () => { setTimeout(() => dispatchEvent(new CustomEvent('arsenal-settings')), 0); } },
    { ...base, id: 'set-a11y', title: 'Open Accessibility settings', sub: 'Contrast, text size, fonts, reading guide', keywords: 'accessibility a11y settings', changes: false, keep: false,
      run: () => { setTimeout(() => dispatchEvent(new CustomEvent('arsenal-a11y')), 0); } },
    { ...base, id: 'set-reset', title: 'Reset all settings', sub: 'Colours, text, graphics and layout back to normal', keywords: 'default defaults undo clear settings', danger: 'Press again to reset every setting',
      run: () => { resetPerf(); resetA11y(); setSurfacePref('auto'); setTheme({ palette: 'catppuccin', mode: 'auto' }); return 'Settings are back to normal'; } },
    { ...base, id: 'set-update', title: 'Check for updates', sub: 'Is this tab on the newest version of the site?', keywords: 'update version new refresh latest', changes: false,
      run: async () => {
        const { state } = await checkVersion();
        return state === 'same' ? 'You have the newest version.' : state === 'new' ? 'A newer version is out. Choose “Reload everything” to get it.' : 'Couldn’t check. Are you online?';
      } },
    { ...base, id: 'set-reload', title: 'Reload everything', sub: 'Gets every file again. Your answers, chats and scores stay', keywords: 'refresh update refetch cache broken fix', keep: false, run: () => refresh(true) },
  ];
}
