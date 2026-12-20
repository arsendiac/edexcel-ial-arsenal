/* Quick answers in the control centre: sums, unit conversions and molar masses, worked out as a student types.
   A wrong answer here is worse than none, so anything that could be read two ways is either left alone or shown with
   how it was read ("1 ÷ (2 × π)", "angles in degrees"). Constants and relative atomic masses are the data booklet's. */
import { CONSTANTS, ELEMENTS } from '../../data/databooklet';

export interface Answer {
  /** the answer as shown, with its unit */
  text: string;
  /** how the question was read, and anything worth knowing about the answer */
  how: string;
  /** the plain number, to carry on calculating with */
  raw?: string;
}

/* ---------- numbers ---------- */

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const sup = (n: number) => String(n).replace(/\d/g, (d) => SUP[+d]).replace('-', '⁻');
const unsup = (s: string) => s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (d) => String(SUP.indexOf(d))).replace(/⁻/g, '-').replace(/⁺/g, '+');

/** A number as it's written by hand: 0.25, 1500, 2.5 × 10⁻⁷. */
export function show(n: number, sf = 10): string {
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e10 || a < 1e-3) {
    const [m, e] = n.toExponential(Math.min(sf, 10) - 1).split('e');
    const mant = m.includes('.') ? m.replace(/\.?0+$/, '') : m;
    return `${mant.replace('-', '−')} × 10${sup(Number(e))}`;
  }
  return String(Number(n.toPrecision(sf))).replace('-', '−');
}
const sf3 = (n: number) => {
  const t = Math.abs(n) >= 1e10 || Math.abs(n) < 1e-3 ? n.toExponential(2) : n.toPrecision(3);
  if (!t.includes('e')) return t.replace('-', '−');
  const [m, e] = t.split('e');
  return `${m.replace('-', '−')} × 10${sup(Number(e))}`;
};

/* ---------- sums ---------- */

type Node =
  | { k: 'num'; v: number; s: string }
  | { k: 'const'; v: number; s: string }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^' | 'i'; a: Node; b: Node }   // 'i': written side by side, as in 2π
  | { k: 'neg' | 'fact' | 'pct'; a: Node }
  | { k: 'fn'; f: string; a: Node }
  | { k: 'ncr'; n: number; r: number };

const FNS = ['arcsin', 'arccos', 'arctan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sqrt', 'cbrt', 'sin', 'cos', 'tan', 'exp', 'log', 'ln', '√'];
const TRIG = new Set(['sin', 'cos', 'tan']), ARC = new Set(['asin', 'acos', 'atan']);
/* The booklet's constants that have a letter of their own. Not e: it's the number 2.718… in maths and the charge on an
   electron in physics, so on its own it isn't guessed at. */
const LETTERS = ['g', 'c', 'h', 'G', 'R', 'F', 'k'];
const value = (val: string) => Number(unsup(val).replace(/\s*×\s*10/, 'e').replace(/\s/g, ''));
const constant = (sym: string) => CONSTANTS.find((c) => c.sym === sym)!;

class Reader {
  i = 0;
  used = new Set<string>();
  asked = false;      // an operator or a function was typed: without one it's just a number
  constructor(private s: string) {}
  private ws() { while (this.s[this.i] === ' ') this.i++; }
  private eat(re: RegExp): string | null {
    this.ws();
    const m = new RegExp(re.source, 'y' + re.flags); m.lastIndex = this.i;
    const r = m.exec(this.s);
    if (!r) return null;
    this.i += r[0].length;
    return r[0];
  }
  private peek(re: RegExp) { const i = this.i; const r = this.eat(re); this.i = i; return r !== null; }
  all(): Node { const n = this.sum(); this.ws(); if (this.i < this.s.length) throw new Error('left over'); return n; }
  private sum(): Node {
    let a = this.product();
    for (let op; (op = this.eat(/[+-]/)); ) { this.asked = true; a = { k: 'bin', op: op as '+', a, b: this.product() }; }
    return a;
  }
  private product(): Node {
    let a = this.beside();
    for (let op; (op = this.eat(/[*/]/)); ) { this.asked = true; a = { k: 'bin', op: op as '*', a, b: this.beside() }; }
    return a;
  }
  /* 2π, 3(4 + 1): binds tighter than ÷, as on the calculators students use in the exam. Shown back to them either way. */
  private beside(): Node {
    let a = this.unary();
    while (this.peek(/[(a-zA-Z√π]/)) a = { k: 'bin', op: 'i', a, b: this.power() };
    return a;
  }
  private unary(): Node {
    if (this.eat(/-/)) return { k: 'neg', a: this.unary() };
    if (this.eat(/\+/)) return this.unary();
    return this.power();
  }
  private power(): Node {
    const a = this.after();
    if (!this.eat(/\^/)) return a;
    this.asked = true;
    return { k: 'bin', op: '^', a, b: this.unary() };
  }
  private after(): Node {
    let a = this.one();
    for (let op; (op = this.eat(/[!%]/)); ) { this.asked = true; a = { k: op === '!' ? 'fact' : 'pct', a }; }
    return a;
  }
  private one(): Node {
    const c = this.eat(/\d+\s*C\s*\d+(?![\d.])/);
    if (c) { this.asked = true; const [n, r] = c.split('C').map(Number); return { k: 'ncr', n, r }; }
    const num = this.eat(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?/);
    if (num) { const v = Number(num.replace(/,/g, '')); return { k: 'num', v, s: show(v) }; }
    if (this.eat(/\(/)) { const a = this.sum(); if (!this.eat(/\)/)) throw new Error('bracket'); return a; }
    if (this.eat(/pi(?![a-z])|π/i)) return { k: 'const', v: Math.PI, s: 'π' };
    for (const f of FNS) {
      if (!this.eat(new RegExp(f, 'i'))) continue;
      this.asked = true;
      return this.fn(f === '√' ? 'sqrt' : f.replace('arc', 'a'));
    }
    if (this.eat(/e(?=\s*\^)/)) return { k: 'const', v: Math.E, s: 'e' };
    const l = this.eat(new RegExp(`(?:${LETTERS.join('|')})(?![a-zA-Z])`));
    if (l) { this.used.add(l); return { k: 'const', v: value(constant(l).val), s: l }; }
    throw new Error('not a sum');
  }
  private fn(f: string): Node {
    if (f === 'log' && this.eat(/_/)) {
      const b = this.eat(/\d+/);
      if (!b) throw new Error('base');
      const ln = (a: Node): Node => ({ k: 'fn', f: 'ln', a });
      return { k: 'bin', op: '/', a: ln(this.arg()), b: ln({ k: 'num', v: Number(b), s: b }) };
    }
    if (TRIG.has(f) && this.eat(/\^\s*\(?\s*-\s*1\s*\)?/)) return { k: 'fn', f: 'a' + f, a: this.arg() };
    const p = TRIG.has(f) && this.eat(/\^/) ? this.eat(/\d+/) : null;
    const n: Node = { k: 'fn', f, a: this.arg() };
    return p ? { k: 'bin', op: '^', a: n, b: { k: 'num', v: Number(p), s: p } } : n;
  }
  /* sin(30), sin 30 and sin 2π; "sin 30 cos 60" stops at the next function */
  private arg(): Node {
    if (this.peek(/\(/)) return this.one();
    if (this.eat(/-/)) return { k: 'neg', a: this.arg() };
    let a = this.power();
    while (this.peek(/π|pi(?![a-z])/i)) a = { k: 'bin', op: 'i', a, b: this.power() };
    return a;
  }
}

class NotDefined extends Error {}
function work(n: Node, rad: boolean): number {
  const go = (x: Node) => work(x, rad);
  const clean = (v: number) => (Math.abs(v) < 1e-15 ? 0 : v);   // sin 180° comes out as 1e-16 otherwise
  switch (n.k) {
    case 'num': case 'const': return n.v;
    case 'neg': return -go(n.a);
    case 'pct': return go(n.a) / 100;
    case 'fact': { const v = go(n.a); if (v < 0 || v > 170 || !Number.isInteger(v)) throw new NotDefined(); let r = 1; for (let i = 2; i <= v; i++) r *= i; return r; }
    case 'ncr': { if (n.r > n.n) return 0; let r = 1; for (let i = 1; i <= n.r; i++) r = (r * (n.n - n.r + i)) / i; return Math.round(r); }
    case 'bin': {
      const a = go(n.a), b = go(n.b);
      if (n.op === '/' && b === 0) throw new NotDefined();
      return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '/' ? a / b : n.op === '^' ? a ** b : a * b;
    }
    case 'fn': {
      const x = go(n.a), r = rad ? x : (x * Math.PI) / 180, back = (v: number) => (rad ? v : (v * 180) / Math.PI);
      switch (n.f) {
        case 'sin': return clean(Math.sin(r));
        case 'cos': return clean(Math.cos(r));
        case 'tan': if (Math.abs(Math.cos(r)) < 1e-14) throw new NotDefined(); return clean(Math.tan(r));
        case 'asin': return back(Math.asin(x));
        case 'acos': return back(Math.acos(x));
        case 'atan': return back(Math.atan(x));
        case 'sinh': return Math.sinh(x);
        case 'cosh': return Math.cosh(x);
        case 'tanh': return Math.tanh(x);
        case 'sqrt': return Math.sqrt(x);
        case 'cbrt': return Math.cbrt(x);
        case 'exp': return Math.exp(x);
        case 'log': if (x <= 0) throw new NotDefined(); return Math.log10(x);
        case 'ln': if (x <= 0) throw new NotDefined(); return Math.log(x);
      }
    }
  }
  throw new NotDefined();
}

/* the sum written back out, with a bracket wherever the order could be in doubt */
function write(n: Node): string {
  const level = (x: Node) => (x.k === 'neg' ? 1 : x.k !== 'bin' ? 9 : x.op === '+' || x.op === '-' ? 1 : x.op === '^' ? 5 : 2);
  const wrap = (x: Node, min: number) => (level(x) < min ? `(${write(x)})` : write(x));
  switch (n.k) {
    case 'num': return n.v && /×/.test(n.s) ? `(${n.s})` : n.s;
    case 'const': return n.s;
    case 'neg': return `−${wrap(n.a, 2)}`;
    case 'pct': return `${wrap(n.a, 9)}%`;
    case 'fact': return `${wrap(n.a, 9)}!`;
    case 'ncr': return `${n.n} choose ${n.r}`;
    case 'fn': {
      const f = n.f === 'sqrt' ? '√' : ARC.has(n.f) ? `${n.f.slice(1)}⁻¹` : n.f === 'cbrt' ? '∛' : n.f;
      return `${f}(${write(n.a)})`;
    }
    case 'bin': {
      if (n.op === '^') return `${wrap(n.a, 9)}^${wrap(n.b, 9)}`;
      const sign = { '+': '+', '-': '−', '*': '×', '/': '÷', i: '×' }[n.op];
      const p = n.op === '+' || n.op === '-' ? 1 : 2;
      // the right-hand side of ÷ keeps its bracket: 1 ÷ (2 × π) isn't 1 ÷ 2 × π
      return `${wrap(n.a, p)} ${sign} ${wrap(n.b, p + (n.op === '+' || n.op === '*' || n.op === 'i' ? 0 : 1))}`;
    }
  }
}
const uses = (n: Node, f: (x: Node) => boolean): boolean => f(n) || ('a' in n && uses(n.a, f)) || ('b' in n && uses(n.b, f));

/** Works out a sum, or null if what was typed isn't one. */
export function calculate(typed: string): Answer | null {
  let s = typed.trim().replace(/^(?:what(?:'|’)?s|what is|calculate|work out|=)\s+/i, '').replace(/[=?]\s*$/, '').trim();
  let unit: 'deg' | 'rad' | null = null;
  s = s.replace(/\s+(?:in\s+)?(deg|rad)(?:rees|ians)?$/i, (_, u) => { unit = u.toLowerCase(); return ''; });
  if (!/\d/.test(s) || s.length > 200 || /^\d{4}\s*[-/]\s*\d{1,2}$/.test(s)) return null;   // 2019-06 is a series
  s = s.replace(/(^|[^a-zA-Z])x(?=[\s\d(.-])/g, '$1*').replace(/[×∙·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/\*\*/g, '^')
    .replace(/°/g, '').replace(/[⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (x) => `^(${unsup(x)})`);
  const r = new Reader(s);
  let n: Node;
  try { n = r.all(); } catch { return null; }
  if (!r.asked || (r.used.size && !/[*/^(]/.test(s))) return null;   // c-12 is carbon, not a sum with the speed of light
  const trig = uses(n, (x) => x.k === 'fn' && (TRIG.has(x.f) || ARC.has(x.f)));
  // an angle with π in it is in radians; otherwise degrees, unless they said
  const rad = unit === 'rad' || (unit === null && uses(n, (x) => x.k === 'fn' && TRIG.has(x.f) && uses(x.a, (y) => y.k === 'const' && y.s === 'π')));
  const notes = [write(n)];
  if (trig) notes.push(`angles in ${rad ? 'radians' : 'degrees'}`);
  for (const l of r.used) { const c = constant(l); notes.push(`${l} = ${c.val} ${c.unit}`); }
  let v: number;
  try { v = work(n, rad); } catch { return { text: 'Not defined', how: notes.join(' · ') }; }
  if (Number.isNaN(v) || !Number.isFinite(v)) return { text: Number.isNaN(v) ? 'No real answer' : 'Too big to show', how: notes.join(' · ') };
  v = Number(v.toPrecision(13));   // 0.1 + 0.2 is 0.3
  const text = show(v);
  const digits = text.split(' ')[0].replace(/[−.]/g, '').replace(/^0+/, '').length;
  if (digits > 3 && !Number.isInteger(v)) notes.push(`${sf3(v)} to 3 s.f.`);
  return { text: `${text}${n.k === 'fn' && ARC.has(n.f) ? (rad ? ' rad' : '°') : ''}`, how: notes.join(' · '), raw: String(v) };
}

/* ---------- units ---------- */

interface Unit { dim: string; by: number; add?: number; name: string; about?: string }
const UNITS = new Map<string, Unit[]>();
const put = (keys: string[], u: Unit) => { for (const k of keys) UNITS.set(k, [...(UNITS.get(k) ?? []), u]); };
const PRE: Record<string, [string, string, number]> = {
  f: ['f', 'femto', 1e-15], p: ['p', 'pico', 1e-12], n: ['n', 'nano', 1e-9], u: ['µ', 'micro', 1e-6], m: ['m', 'milli', 1e-3],
  c: ['c', 'centi', 1e-2], k: ['k', 'kilo', 1e3], M: ['M', 'mega', 1e6], G: ['G', 'giga', 1e9],
};
/** A unit with its prefixes: 'u' in the list means micro. */
function family(sym: string, words: string[], dim: string, by: number, prefixes: string, about?: string) {
  put([sym, ...words.flatMap((w) => [w, `${w}s`])], { dim, by, name: sym, about });
  for (const p of prefixes) {
    const [s, word, x] = PRE[p];
    put([p + sym, ...words.flatMap((w) => [word + w, `${word}${w}s`])], { dim, by: by * x, name: s + sym, about });
  }
}
const EV = 'using 1 eV = 1.60 × 10⁻¹⁹ J';
family('m', ['metre', 'meter'], 'length', 1, 'fpnumck');
family('g', ['gram', 'gramme'], 'mass', 1e-3, 'numk');
family('s', ['second', 'sec'], 'time', 1, 'pnum');
family('J', ['joule'], 'energy', 1, 'umkMG');
family('eV', ['electronvolt'], 'energy', 1.6e-19, 'kMG', EV);
family('N', ['newton'], 'force', 1, 'umkM');
family('Pa', ['pascal'], 'pressure', 1, 'kMG');
family('W', ['watt'], 'power', 1, 'umkMG');
family('C', ['coulomb'], 'charge', 1, 'pnum');
family('A', ['amp', 'ampere'], 'current', 1, 'num');
family('V', ['volt'], 'voltage', 1, 'umkM');
family('Ω', ['ohm'], 'resistance', 1, 'mkM');
family('F', ['farad'], 'capacitance', 1, 'pnum');
family('Hz', ['hertz'], 'frequency', 1, 'kMG');
family('T', ['tesla'], 'flux density', 1, 'num');
family('mol', ['mole'], 'amount', 1, 'num');
family('L', ['litre', 'liter'], 'volume', 1e-3, 'umc');
put(['l'], { dim: 'volume', by: 1e-3, name: 'L' }); put(['ml'], { dim: 'volume', by: 1e-6, name: 'mL' });
for (const [p, x] of [['', 1], ['d', 0.1], ['c', 0.01], ['m', 1e-3], ['k', 1e3]] as const) {
  put([`${p}m2`], { dim: 'area', by: x * x, name: `${p}m²` });
  if (p !== 'k') put([`${p}m3`], { dim: 'volume', by: x ** 3, name: `${p}m³` });
  if (p !== 'd') put([`${p}m/s`, `${p}ms-1`, ...(p === 'k' ? ['kmps'] : [])], { dim: 'speed', by: x, name: `${p}m s⁻¹` });
}
put(['km/h', 'kmh-1', 'kmh', 'kph', 'km/hr', 'kilometres/hour', 'kilometers/hour'], { dim: 'speed', by: 1 / 3.6, name: 'km h⁻¹' });
put(['metres/second', 'meters/second'], { dim: 'speed', by: 1, name: 'm s⁻¹' });
put(['mph', 'miles/hour'], { dim: 'speed', by: 0.44704, name: 'mph' });
put(['mile', 'miles', 'mi'], { dim: 'length', by: 1609.344, name: 'miles' });
put(['ly', 'lightyear', 'lightyears'], { dim: 'length', by: 9.46e15, name: 'light years', about: 'using 1 light year = 9.46 × 10¹⁵ m' });
put(['pc', 'parsec', 'parsecs'], { dim: 'length', by: 3.09e16, name: 'pc', about: 'using 1 pc = 3.09 × 10¹⁶ m' });
put(['min', 'mins', 'minute', 'minutes'], { dim: 'time', by: 60, name: 'min' });
put(['h', 'hr', 'hrs', 'hour', 'hours'], { dim: 'time', by: 3600, name: 'hours' });
put(['day', 'days'], { dim: 'time', by: 86400, name: 'days' });
put(['week', 'weeks'], { dim: 'time', by: 604800, name: 'weeks' });
put(['t', 'tonne', 'tonnes'], { dim: 'mass', by: 1000, name: 'tonnes' });
put(['u', 'amu'], { dim: 'mass', by: 1.66e-27, name: 'u', about: 'using 1 u = 1.66 × 10⁻²⁷ kg' });
put(['kWh'], { dim: 'energy', by: 3.6e6, name: 'kWh' });
put(['atm', 'atmosphere', 'atmospheres'], { dim: 'pressure', by: 101325, name: 'atm' });
put(['bar', 'bars'], { dim: 'pressure', by: 1e5, name: 'bar' });
put(['N/m2', 'Nm-2'], { dim: 'pressure', by: 1, name: 'N m⁻²' });
put(['mol/dm3', 'moldm-3', 'mol/L', 'mol/l'], { dim: 'concentration', by: 1000, name: 'mol dm⁻³' });
put(['mol/m3', 'molm-3'], { dim: 'concentration', by: 1, name: 'mol m⁻³' });
put(['mol/cm3', 'molcm-3'], { dim: 'concentration', by: 1e6, name: 'mol cm⁻³' });
put(['kg/m3', 'kgm-3'], { dim: 'density', by: 1, name: 'kg m⁻³' });
put(['g/cm3', 'gcm-3'], { dim: 'density', by: 1000, name: 'g cm⁻³' });
put(['deg', 'degs', 'degree', 'degrees', '°'], { dim: 'angle', by: Math.PI / 180, name: '°' });
put(['rad', 'rads', 'radian', 'radians'], { dim: 'angle', by: 1, name: 'rad' });
put(['rev', 'revs', 'revolution', 'revolutions', 'turn', 'turns'], { dim: 'angle', by: 2 * Math.PI, name: 'revolutions' });
const K273 = 'using K = °C + 273';
put(['K', 'kelvin', 'kelvins'], { dim: 'temperature', by: 1, add: 0, name: 'K', about: K273 });
put(['C', '°C', 'celsius', 'degC', 'degreesC', 'degreescelsius'], { dim: 'temperature', by: 1, add: 273, name: '°C', about: K273 });

const tidy = (s: string) => unsup(s).replace(/\s+per\s+/gi, '/').replace(/[\s^.·*]/g, '').replace(/[µμ]/g, 'u').replace(/[−–]/g, '-');
const loose = new Map<string, Unit[]>();
for (const [k, us] of UNITS) { const l = k.toLowerCase(); loose.set(l, [...(loose.get(l) ?? []), ...us.filter((u) => !loose.get(l)?.includes(u))]); }
const exactUnit = (s: string) => UNITS.get(s) ?? [];
const anyUnit = (s: string) => loose.get(s.toLowerCase()) ?? [];

/** "5 km in m", "72 km/h to m/s", "how many seconds in 3 hours". Two answers when the capitals leave it open (mJ or MJ). */
export function convert(typed: string): Answer[] {
  let s = typed.trim().replace(/^(?:convert|what(?:'|’)?s|what is|how much is)\s+/i, '').replace(/\?$/, '');
  const many = /^how many (.+?) (?:are )?(?:there )?(?:are )?in (?:an? )?(.+)$/i.exec(s);
  if (many) s = `${many[2]} to ${many[1]}`;
  const m = /^(.+?)(?:\s+(?:to|in|into|as)\s+|\s*(?:->|→|=)\s*)(\S.*)$/i.exec(s);
  if (!m) return [];
  const left = /^([-−+]?\s*(?:\d{1,3}(?:,\d{3})+|\d+|(?=\.))(?:\.\d+)?)(?:e([-+]?\d+)|\s*[×x*]\s*10\s*\^?\s*([-−+⁻]?[\d⁰¹²³⁴⁵⁶⁷⁸⁹]+))?\s*(\S.*)$/i.exec(m[1].trim());
  const n = left ? Number(left[1].replace(/[\s,]/g, '').replace('−', '-')) * 10 ** Number(unsup(left[2] ?? left[3] ?? '0').replace('−', '-')) : 1;
  const from = tidy(left ? left[4] : m[1]), to = tidy(m[2]);
  const pairs = (a: Unit[], b: Unit[]) => a.flatMap((x) => b.filter((y) => y.dim === x.dim).map((y) => [x, y] as const));
  let found = pairs(exactUnit(from), exactUnit(to));
  if (!found.length) found = pairs(exactUnit(from), anyUnit(to));
  if (!found.length) found = pairs(anyUnit(from), exactUnit(to));
  if (!found.length) found = pairs(anyUnit(from), anyUnit(to));
  return found.filter(([a, b]) => a !== b).slice(0, 3).map(([a, b]) => {
    const v = Number(((n * a.by + (a.add ?? 0) - (b.add ?? 0)) / b.by).toPrecision(13));
    // a constant rounded to 3 s.f. can't give more than that; between units that share it (keV to MeV) it cancels
    const about = a.about === b.about && a.dim !== 'temperature' ? undefined : a.about ?? b.about;
    const rounded = about && a.dim !== 'temperature';
    const unit = (u: Unit) => (u.name === '°' ? '°' : ` ${u.name}`);
    const text = rounded ? sf3(v) : show(v);
    return { text: `${text}${unit(b)}`, how: [`${show(n)}${unit(a)}`, about, rounded ? 'to 3 s.f.' : ''].filter(Boolean).join(' · '), raw: String(v) };
  });
}

/* ---------- molar mass ---------- */

const AR = new Map(ELEMENTS.map((e) => [e.sym, Number(e.ar)]));
type Count = Map<string, number>;

/* Every way of reading a formula. Typed with its capitals there is one; "co2" could be CO₂ or Co₂. */
function readings(s: string, strict: boolean): { count: Count; text: string }[] {
  const out: { count: Count; text: string }[] = [];
  const add = (a: Count, b: Count, x = 1) => { const c = new Map(a); for (const [k, n] of b) c.set(k, (c.get(k) ?? 0) + n * x); return c; };
  const sub = (n: string) => n.replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[+d]);
  const step = (i: number, stack: { count: Count; by: number }[], text: string) => {
    if (out.length > 3) return;
    const top = stack[stack.length - 1];
    const put = (c: { count: Count; by: number }) => [...stack.slice(0, -1), c];
    if (i === s.length) { if (stack.length === 1) out.push({ count: top.count, text }); return; }
    if (s[i] === '(') return step(i + 1, [...stack, { count: new Map(), by: 1 }], `${text}(`);
    if (s[i] === ')') {
      if (stack.length < 2) return;
      const n = /^\d*/.exec(s.slice(i + 1))![0];
      const under = stack[stack.length - 2];
      return step(i + 1 + n.length, [...stack.slice(0, -2), { ...under, count: add(under.count, top.count, Number(n || 1)) }], `${text})${sub(n)}`);
    }
    for (const len of [1, 2]) {   // CO₂ before Co₂
      const raw = s.slice(i, i + len);
      if (raw.length < len || /[^a-zA-Z]/.test(raw)) continue;
      const sym = strict ? raw : raw[0].toUpperCase() + raw.slice(1).toLowerCase();
      if (!AR.has(sym)) continue;
      const n = /^\d*/.exec(s.slice(i + len))![0];
      step(i + len + n.length, put({ ...top, count: add(top.count, new Map([[sym, Number(n || 1)]])) }), text + sym + sub(n));
    }
  };
  step(0, [{ count: new Map(), by: 1 }], '');
  return out;
}

/** "mr of H2SO4", "molar mass CuSO4.5H2O". Relative atomic masses as in the booklet's periodic table. */
export function molarMass(typed: string): Answer[] {
  const m = /^(?:mr|rfm|rmm|molar mass|molecular mass|formula mass|relative (?:formula|molecular) mass)\s+(?:of\s+)?(\S+)$/i.exec(typed.trim());
  if (!m) return [];
  const bits = unsup(m[1]).replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (d) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(d))).replace(/\[/g, '(').replace(/\]/g, ')').split(/[.·•*]/);
  // a hydrate's water: CuSO4·5H2O
  const parts = bits.map((b, i) => { const x = i ? /^(\d*)(.*)$/.exec(b)! : ['', '', b]; return { by: Number(x[1] || 1), n: x[1], s: x[2] }; });
  if (parts.some((p) => !p.s)) return [];
  const read = (strict: boolean) => parts.reduce<{ count: Count; text: string }[]>((all, p, i) => {
    const r = readings(p.s, strict);
    return all.flatMap((a) => r.map((b) => {
      const count = new Map(a.count);
      for (const [k, n] of b.count) count.set(k, (count.get(k) ?? 0) + n * p.by);
      return { count, text: `${a.text}${i ? '·' : ''}${i ? p.n : ''}${b.text}` };
    }));
  }, [{ count: new Map(), text: '' }]);
  // only capitals tell Co from CO, so a formula typed all in small letters may have more than one answer
  const exact = /[A-Z]/.test(m[1]) ? read(true) : [];
  return (exact.length ? exact : read(false)).slice(0, 3).map(({ count, text }) => {
    const v = [...count].reduce((t, [k, n]) => t + AR.get(k)! * n, 0);
    return { text: `${v.toFixed(1)} g mol⁻¹`, how: `${text} · ${[...count].map(([k, n]) => `${k} ${AR.get(k)!.toFixed(1)}${n > 1 ? ` × ${n}` : ''}`).join(' + ')}`, raw: v.toFixed(1) };
  });
}
