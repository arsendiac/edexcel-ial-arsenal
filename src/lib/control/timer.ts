/* A countdown started from the control centre ("timer 25"). It sits in a corner of every page until it's closed, and
   carries on across pages in the same tab: only the finishing time is kept (sessionStorage), so nothing has to run
   while a page loads. Like the update notice, it's plain DOM outside <body>, which the soft navigation swaps. */
import { announce } from '../a11y';

interface Timer { total: number; end: number; left: number | null }   // left: milliseconds to go while paused
const KEY = 'arsenal-timer';
let t: Timer | null = null;
let box: HTMLElement | null = null;
let tick: ReturnType<typeof setInterval> | undefined;
let sound: AudioContext | null = null;
let rang = false;

const keep = () => { try { if (t) sessionStorage.setItem(KEY, JSON.stringify(t)); else sessionStorage.removeItem(KEY); } catch { /* storage blocked */ } };
const left = () => (t ? t.left ?? t.end - Date.now() : 0);
export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};
/** 'off', 'running', 'paused' or 'done', and the time left. */
export const timerState = () => ({ state: !t ? 'off' as const : t.left !== null ? 'paused' as const : left() <= 0 ? 'done' as const : 'running' as const, left: clock(left()) });

export function startTimer(ms: number) {
  // made now, while the student is pressing something: a browser won't let a page start making sound by itself later
  try { sound ??= new AudioContext(); void sound.resume(); } catch { /* no sound then */ }
  t = { total: ms, end: Date.now() + ms, left: null };
  rang = false;
  keep(); draw();
  announce(`Timer started: ${clock(ms)}`);
}
export function pauseTimer() {
  if (!t) return;
  t = t.left === null ? { ...t, left: Math.max(0, left()) } : { ...t, end: Date.now() + t.left, left: null };
  keep(); draw();
}
export function stopTimer() { t = null; keep(); draw(); }

/** Puts a timer from the page before back on this one. */
export function resumeTimer() {
  if (t) return;
  try { t = JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { /* nothing kept */ }
  if (!t || !Number.isFinite(t.end)) { t = null; return; }
  rang = t.left === null && Date.now() - t.end > 60_000;   // finished long ago: say so quietly
  draw();
}

function ring() {
  announce("Time's up");
  if (!sound) return;
  try {
    for (const [i, hz] of [660, 880, 660, 880].entries()) {
      const o = sound.createOscillator(), g = sound.createGain(), at = sound.currentTime + i * 0.28;
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.16, at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      o.connect(g).connect(sound.destination); o.start(at); o.stop(at + 0.26);
    }
  } catch { /* the words on the screen still say it */ }
}

function draw() {
  clearInterval(tick);
  if (!t) { box?.remove(); box = null; return; }
  if (!box) {
    box = document.createElement('div');
    box.className = 'ctl-timer';
    box.setAttribute('role', 'timer');
    box.setAttribute('aria-label', 'Timer');
    const btn = (cls: string, run: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.addEventListener('click', run); return b; };
    const close = btn('x', stopTimer);
    close.textContent = '✕'; close.setAttribute('aria-label', 'Close the timer');
    box.append(document.createElement('b'), btn('go', () => (left() <= 0 ? startTimer(t!.total) : pauseTimer())), close);
    document.documentElement.append(box);
  }
  const words = box.querySelector('b')!, go = box.querySelector<HTMLElement>('.go')!;
  const show = () => {
    const done = left() <= 0;
    words.textContent = done ? 'Time’s up' : clock(left());
    box!.classList.toggle('done', done);
    go.textContent = done ? 'Again' : t!.left !== null ? 'Resume' : 'Pause';
    if (done) { clearInterval(tick); if (!rang) { rang = true; ring(); } }
  };
  show();
  if (t.left === null && left() > 0) tick = setInterval(show, 250);
}
