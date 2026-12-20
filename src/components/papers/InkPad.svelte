<script module lang="ts">
  // ?pendebug: one panel for the page, fed by every pad
  let dbg: string[] = [];
  let dbgOn = false, dbgT = 0, dbgEl: HTMLPreElement | null = null;
  // the side button's switch (shared by every pad): when it last switched, and the tool to go back to
  let sideAt = -1e9;
  let sideBack: import('../../lib/papers/solve.svelte').PadTool = 'pen';
</script>

<script lang="ts">
  /* A rough-work pad for past-paper answers: a sheet of paper as wide as the card that grows as the student writes,
     with pressure ink (perfect-freehand), highlighter, straight lines, arrows, boxes, circles, an area or stroke eraser and a lasso to
     move or delete working, undo/redo, plain/squared/lined paper, and "write on the question" (the question's own
     crops under the ink, for sketching on its graph or labelling its diagram).
     Focus mode takes the whole screen for long working, with the question pinned above the sheet.
     With a stylus, fingers scroll instead of drawing (palm rejection); that switches on by itself once a pen is seen.
     The pen's eraser end erases while held; so does a side button where the browser reports it (Windows). On Android, a tap with the S Pen's side button held switches to the eraser and back. Pinch (or Ctrl+scroll, or the zoom buttons) zooms in.

     Only the part of the sheet on screen is drawn: the two canvases cover what's visible plus a margin and move as
     the page scrolls. A long pad, zoomed in, would otherwise need a canvas bigger than phones allow.

     The drawing lives in `doc`, a plain object in pad units (see ink.ts); every finished change is handed to
     `onchange` as a fresh copy to be saved. The parent remounts the pad to load different ink. */
  import { onMount, tick } from 'svelte';
  import {
    W, INKS, HIGHLIGHTS, SHAPES, blank, bounds, cropHeights, drawPaper, drawStroke, eraseArea, inkBottom, lassoed, strokeBox, touches,
    type BgCrop, type Ink, type InkTool, type Paper, type Stroke,
  } from '../../lib/papers/ink';
  import { inkPrefs, loadInkPrefs, setInkPrefs, type PadTool } from '../../lib/papers/solve.svelte';

  let { ink, over = [], refs = [], label, height = 420, startOver = false, onchange }: {
    ink?: Ink; over?: BgCrop[]; refs?: string[]; label: string; height?: number; startOver?: boolean;
    onchange: (ink: Ink) => void;
  } = $props();

  const MAX_H = 9000, GROW = 320;

  // svelte-ignore state_referenced_locally
  const doc: Ink = ink ? { ...ink, strokes: [...ink.strokes] } : blank(height, 'plain', startOver && over.length > 0);
  // writing on the question: the sheet is at least the question's height plus room to write under it
  // svelte-ignore state_referenced_locally
  if (doc.over && over.length) doc.h = Math.max(doc.h, cropHeights(over).reduce((a, b) => a + b, 0) + 260);
  let past: Stroke[][] = [], future: Stroke[][] = [];
  let canUndo = $state(false), canRedo = $state(false);

  let focus = $state(false);
  let showRef = $state(true);
  let shapesOpen = $state(false);
  let eraserOpen = $state(false);
  let barOpen = $state(false);
  let toast = $state('');
  let selection = $state<number[]>([]);

  let wrap: HTMLDivElement | undefined = $state();
  let pan: HTMLDivElement | undefined = $state();      // scrolls sideways when zoomed in
  let sheet: HTMLDivElement | undefined = $state();
  let base: HTMLCanvasElement | undefined = $state();
  let live: HTMLCanvasElement | undefined = $state();
  let cssW = $state(0);
  const scale = $derived(cssW / W);
  let zoom = $state(1);
  const ZOOMS = [1, 1.5, 2, 3];

  const overH = $derived(cropHeights(over).reduce((a, b) => a + b, 0));
  const isOver = () => !!doc.over && over.length > 0;
  let docH = $state(doc.h);
  // svelte-ignore state_referenced_locally
  let docOver = $state(!!doc.over && over.length > 0);
  let docBg = $state<Paper>(doc.bg ?? 'plain');
  let count = $state(doc.strokes.length);
  function sync() {
    docH = doc.h; docOver = isOver(); docBg = doc.bg ?? 'plain'; count = doc.strokes.length;
    canUndo = past.length > 0; canRedo = future.length > 0;
  }

  const dark = () => document.documentElement.dataset.mode === 'dark';
  /* Thickness: one slider (pad units; the pad is 1000 across), with a live preview, as in Samsung Notes. The keys
     1-3 jump to fine, medium and bold. The eraser has a slider of its own. */
  const W_MIN = 0.5, W_MAX = 12, E_MIN = 5, E_MAX = 60;
  const WIDTHS = [1.5, 3, 6];
  const penW = () => Math.min(W_MAX, Math.max(W_MIN, inkPrefs.width || 2.5));
  let sizeOpen = $state(false);
  let sizeBtn = $state<HTMLButtonElement>();
  let thickCv = $state<HTMLCanvasElement>();
  let thickEl = $state<HTMLDivElement>();
  let sizePos = $state<[number, number]>([0, 0]);
  const THICK_W = 280;
  /** Opens the slider next to the thickness button, on the side away from the toolbar's edge. */
  function openSize() {
    if (!sizeBtn || !wrap) return;
    shapesOpen = eraserOpen = barOpen = false;
    const b = sizeBtn.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    const side = inkPrefs.bar, H = 250;
    let x = b.left - w.left + b.width / 2 - THICK_W / 2, y = b.bottom - w.top + 8;
    if (side === 'bottom') y = b.top - w.top - H - 8;
    if (side === 'left') { x = b.right - w.left + 8; y = b.top - w.top - 40; }
    if (side === 'right') { x = b.left - w.left - THICK_W - 8; y = b.top - w.top - 40; }
    sizePos = [Math.max(4, Math.min(x, w.width - THICK_W - 4)), Math.max(4, y)];
    sizeOpen = true;
  }
  // the live preview: a squiggle in the pen (or highlighter) as it will come out, at the pad's own scale
  $effect(() => {
    if (!sizeOpen || !thickCv) return;
    const wd = penW(), hi = inkPrefs.tool === 'hi', c = hi ? inkPrefs.hi : inkPrefs.color;
    void inkPrefs.color; void inkPrefs.hi;
    const dpr = devicePixelRatio || 1, cw = thickCv.clientWidth, ch = thickCv.clientHeight;
    thickCv.width = Math.round(cw * dpr); thickCv.height = Math.round(ch * dpr);
    const g = thickCv.getContext('2d')!, k = scale || 1;
    g.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
    g.clearRect(0, 0, cw / k, ch / k);
    const U = cw / k, V = ch / k, p: number[] = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      p.push(Math.round((18 / k + t * (U - 36 / k)) * 10) / 10, Math.round((V / 2 + Math.sin(t * Math.PI * 2) * V * 0.22) * 10) / 10, Math.round(40 + 25 * Math.sin(t * Math.PI)));
    }
    drawStroke(g, hi ? { t: 'hi', c, s: wd, p } : { t: 'pen', c, s: wd, p }, which(), true);
  });
  $effect(() => {
    if (!sizeOpen) return;
    // a tap away closes it; on the sheet, that tap only closes it (it doesn't leave a dot)
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (thickEl?.contains(t) || sizeBtn?.contains(t)) return;
      sizeOpen = false;
      if (t === live) { e.stopPropagation(); e.preventDefault(); }
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { sizeOpen = false; sizeBtn?.focus(); } };
    addEventListener('pointerdown', away, true); addEventListener('keydown', esc);
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc); };
  });
  const which = (): 1 | 2 => (dark() ? 2 : 1);

  /* ---------- drawing ---------- */

  /* Where the canvases sit on the sheet (CSS px): what's on screen plus a margin, so a short scroll needs no redraw. */
  let region = { x: 0, y: 0, w: 0, h: 0 };
  let placedFor = '';
  function visible() {
    const r = sheet!.getBoundingClientRect();
    const vv = window.visualViewport;
    let top = vv ? vv.offsetTop : 0, left = vv ? vv.offsetLeft : 0;
    let bottom = top + (vv ? vv.height : innerHeight), right = left + (vv ? vv.width : innerWidth);
    for (const el of [pan, focus ? scroller() : null]) {
      if (!el) continue;
      const b = el.getBoundingClientRect();
      top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); left = Math.max(left, b.left); right = Math.min(right, b.right);
    }
    return { x: left - r.left, y: top - r.top, w: right - left, h: bottom - top, sw: r.width, sh: r.height };
  }
  function place(force = false): boolean {
    if (!sheet || !cssW) return false;
    const v = visible();
    const sh = doc.h * scale;
    const key = `${cssW}x${sh}`;
    const inside = v.x >= region.x - 1 && v.y >= region.y - 1 && v.x + v.w <= region.x + region.w + 1 && v.y + v.h <= region.y + region.h + 1;
    if (!force && key === placedFor && region.w > 0 && (inside || v.w <= 0 || v.h <= 0)) return false;
    placedFor = key;
    const vw = Math.max(1, Math.min(v.w, innerWidth)), vh = Math.max(1, Math.min(v.h, innerHeight));
    const mx = vw * 0.25, my = Math.max(200, vh * 0.6);
    // off screen: get the top of the sheet ready (or the bottom, if it is above the screen)
    const cx = v.w > 0 && v.h > 0 ? v.x : 0;
    const cy = v.w > 0 && v.h > 0 ? v.y : v.y < 0 ? sh - vh : 0;
    const x = Math.max(0, Math.min(cx - mx, cssW - vw - 2 * mx)), y = Math.max(0, Math.min(cy - my, sh - vh - 2 * my));
    region = { x: Math.floor(x), y: Math.floor(y), w: Math.ceil(Math.min(cssW - x, vw + 2 * mx)), h: Math.ceil(Math.min(sh - y, vh + 2 * my)) };
    for (const c of [base, live]) {
      if (!c) continue;
      Object.assign(c.style, { left: `${region.x}px`, top: `${region.y}px`, width: `${region.w}px`, height: `${region.h}px` });
    }
    return true;
  }

  function size(c: HTMLCanvasElement) {
    const dpr = Math.min(devicePixelRatio || 1, Math.sqrt(16e6 / Math.max(1, region.w * region.h)), 3);
    const pw = Math.max(1, Math.round(region.w * dpr)), ph = Math.max(1, Math.round(region.h * dpr));
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; if (c === live) liveBox = null; }
    // the live layer asks for low latency: Chrome then draws it straight to the screen, a frame sooner
    const g = c.getContext('2d', c === live ? { desynchronized: true } : undefined)!;
    g.setTransform(dpr * scale, 0, 0, dpr * scale, -region.x * dpr, -region.y * dpr);
    return g;
  }
  /* the region in pad units, for skipping strokes outside it */
  const padRegion = () => [region.x / scale, region.y / scale, (region.x + region.w) / scale, (region.y + region.h) / scale];

  let hidden = new Set<number>();   // strokes being moved: drawn on the live layer instead
  function redraw() {
    if (!base || !cssW) return;
    place();
    const g = size(base);
    g.clearRect(0, 0, W, doc.h);
    drawPaper(g, doc.bg, doc.h, dark() ? '#363d4c' : '#dde1ea', isOver() ? overH : 0);
    const w = which();
    const [l, t, r, b] = padRegion();
    doc.strokes.forEach((s, i) => {
      if (hidden.has(i)) return;
      const [sl, st, sr, sb] = strokeBox(s);
      if (sr >= l && sl <= r && sb >= t && st <= b) drawStroke(g, s, w);
    });
    liveBox = null;
    drawLive();
  }
  /* Many things ask for a redraw in one frame (a zoom resizes the sheet, which the observer and the effect both see;
     the eraser rubs on every pointer event): draw once, on the next frame. */
  let redrawFrame = 0;
  let full = false;
  let dirty: [number, number, number, number] | null = null;   // pad units: only this patch changed (the eraser)
  function redrawSoon(box?: [number, number, number, number]) {
    if (box && !full) dirty = dirty ? [Math.min(dirty[0], box[0]), Math.min(dirty[1], box[1]), Math.max(dirty[2], box[2]), Math.max(dirty[3], box[3])] : box;
    else full = true;
    if (!redrawFrame) redrawFrame = requestAnimationFrame(() => {
      redrawFrame = 0;
      const d = dirty; dirty = null;
      if (full) { full = false; redraw(); } else if (d) redrawPatch(d);
    });
  }
  /* redraw one patch of the sheet: the paper and the strokes crossing it, clipped to it */
  function redrawPatch([l, t, r, b]: [number, number, number, number]) {
    if (!base || !cssW) return;
    const g = size(base);
    g.save();
    g.beginPath(); g.rect(l, t, r - l, b - t); g.clip();
    g.clearRect(l, t, r - l, b - t);
    drawPaper(g, doc.bg, doc.h, dark() ? '#363d4c' : '#dde1ea', isOver() ? overH : 0);
    const w = which();
    doc.strokes.forEach((s, i) => {
      if (hidden.has(i)) return;
      const [sl, st, sr, sb] = strokeBox(s);
      if (sr >= l && sl <= r && sb >= t && st <= b) drawStroke(g, s, w);
    });
    g.restore();
  }

  /* a stroke just added: drawn on top, no need to redraw the rest */
  function drawOne(s: Stroke) {
    if (!base || !cssW) return;
    drawStroke(size(base), s, which());
  }

  /* the live layer: the stroke being drawn, the lasso, the selection */
  let cur: Stroke | null = null;
  let predicted: number[] = [];   // where the browser expects the pen to be next: drawn, never kept
  let ring: [number, number, number] | null = null;   // the area eraser, while rubbing
  let hover: [number, number] | null = null;          // a pen (or mouse) over the sheet, not touching it
  let hovering = $state(false);                       // (the same, for the markup: hides the cursor under the preview)
  let liveBox: [number, number, number, number] | null = null;   // what the live layer last drew, to clear just that
  let lasso: number[] = [];
  let shift = [0, 0];
  let frame = 0;
  function drawLive() {
    if (!live || !cssW) return;
    const g = size(live);
    // clear only what was drawn last frame: on a long pad, wiping the whole layer 120 times a second is the cost
    if (liveBox) g.clearRect(liveBox[0], liveBox[1], liveBox[2] - liveBox[0], liveBox[3] - liveBox[1]);
    else g.clearRect(0, 0, W, doc.h);
    liveBox = null;
    const add = (l: number, t: number, r: number, b: number) => {
      liveBox = liveBox ? [Math.min(liveBox[0], l), Math.min(liveBox[1], t), Math.max(liveBox[2], r), Math.max(liveBox[3], b)] : [l, t, r, b];
    };
    const w = which();
    if (cur) {
      const s = predicted.length ? { ...cur, p: cur.p.concat(predicted) } : cur;
      drawStroke(g, s, w, true);
      const [l, t, r, b] = bounds([s]); const k = s.s * 3 + 34;
      add(l - k, t - k, r + k, b + k);
    }
    if (hovering !== !!hover) hovering = !!hover;
    if (hover && !gesture) {
      g.save();
      const t = inkPrefs.tool;
      if (t === 'erase') {
        const r = eraserR();
        g.lineWidth = 1.5; g.strokeStyle = dark() ? 'rgba(255,255,255,.7)' : 'rgba(0,0,0,.55)';
        g.beginPath(); g.arc(hover[0], hover[1], r, 0, Math.PI * 2); g.stroke();
        add(hover[0] - r - 4, hover[1] - r - 4, hover[0] + r + 4, hover[1] + r + 4);
      } else if (t === 'pen' || t === 'hi') {
        const r = t === 'hi' ? penW() * 2 : Math.max(1, penW());
        g.globalAlpha = t === 'hi' ? 0.45 : 0.8;
        g.fillStyle = t === 'hi' ? HIGHLIGHTS[inkPrefs.hi]?.[1] ?? HIGHLIGHTS[0][1] : (INKS[inkPrefs.color] ?? INKS[0])[w];
        g.beginPath(); g.arc(hover[0], hover[1], r, 0, Math.PI * 2); g.fill();
        add(hover[0] - r - 3, hover[1] - r - 3, hover[0] + r + 3, hover[1] + r + 3);
      }
      g.restore();
    }
    if (ring) {
      add(ring[0] - ring[2] - 4, ring[1] - ring[2] - 4, ring[0] + ring[2] + 4, ring[1] + ring[2] + 4);
      g.save(); g.lineWidth = 1.5; g.strokeStyle = dark() ? 'rgba(255,255,255,.7)' : 'rgba(0,0,0,.55)';
      g.fillStyle = dark() ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.05)';
      g.beginPath(); g.arc(ring[0], ring[1], ring[2], 0, Math.PI * 2); g.fill(); g.stroke(); g.restore();
    }
    if (lasso.length > 2) {
      let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < lasso.length; i += 2) { l = Math.min(l, lasso[i]); r = Math.max(r, lasso[i]); t = Math.min(t, lasso[i + 1]); b = Math.max(b, lasso[i + 1]); }
      add(l - 6, t - 6, r + 6, b + 6);
      g.save(); g.setLineDash([8, 6]); g.lineWidth = 2; g.strokeStyle = dark() ? '#9fb7ff' : '#3a62d8';
      g.beginPath(); g.moveTo(lasso[0], lasso[1]); for (let i = 2; i < lasso.length; i += 2) g.lineTo(lasso[i], lasso[i + 1]);
      g.closePath(); g.stroke(); g.restore();
    }
    if (selection.length) {
      const sel = selection.map((i) => doc.strokes[i]).filter(Boolean);
      g.save(); g.translate(shift[0], shift[1]);
      if (hidden.size) for (const s of sel) drawStroke(g, s, w);
      const [l, t, r, b] = bounds(sel);
      add(l + shift[0] - 40, t + shift[1] - 40, r + shift[0] + 40, b + shift[1] + 40);
      g.setLineDash([6, 5]); g.lineWidth = 1.5; g.strokeStyle = dark() ? '#9fb7ff' : '#3a62d8';
      g.strokeRect(l - 6, t - 6, r - l + 12, b - t + 12);
      g.restore();
    }
  }
  const liveSoon = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; drawLive(); }); };

  /* ---------- changes ---------- */

  function change(next: Stroke[], added?: Stroke) {
    past.push(doc.strokes); if (past.length > 120) past.shift();
    future = [];
    doc.strokes = next;
    commit(added);
  }
  function commit(added?: Stroke) {
    const h = doc.h;
    grow();
    sync();
    if (added && h === doc.h) { drawOne(added); drawLive(); } else redraw();
    onchange({ ...doc, strokes: [...doc.strokes] });
  }
  function grow() {
    const need = inkBottom(doc) + 160;
    if (need > doc.h && doc.h < MAX_H) doc.h = Math.min(MAX_H, Math.max(need, doc.h + GROW));
  }
  function undo() {
    if (!past.length) return;
    future.push(doc.strokes); doc.strokes = past.pop()!; selection = []; commit();
  }
  function redo() {
    if (!future.length) return;
    past.push(doc.strokes); doc.strokes = future.pop()!; selection = []; commit();
  }
  function moreSpace() { doc.h = Math.min(MAX_H, doc.h + GROW); sync(); redraw(); onchange({ ...doc, strokes: [...doc.strokes] }); }
  function clearAll() {
    if (!doc.strokes.length || !confirm('Clear everything on this pad? (You can undo.)')) return;
    selection = [];
    change([]);
  }
  function deleteSelection() {
    if (!selection.length) return;
    const drop = new Set(selection);
    selection = [];
    change(doc.strokes.filter((_, i) => !drop.has(i)));
  }
  function cyclePaper() {
    const order: Paper[] = ['plain', 'squared', 'lined'];
    doc.bg = order[(order.indexOf(doc.bg ?? 'plain') + 1) % order.length];
    commit();
  }
  /* Writing on the question puts its crops at the top of the sheet; working already there moves down with them
     (and back up when it's turned off), so nothing ends up on top of the question by accident. */
  function toggleOver() {
    const on = !isOver();
    const dy = on ? overH : -overH;
    let strokes = doc.strokes;
    if (!on) {
      const onQ = strokes.filter((s) => { for (let i = 1; i < s.p.length; i += 3) if (s.p[i] >= overH) return false; return true; });
      if (onQ.length && !confirm('Remove what you drew on the question? (You can undo.)')) return;
      strokes = strokes.filter((s) => !onQ.includes(s));
    }
    past.push(doc.strokes); future = [];
    doc.strokes = strokes.map((s) => ({ ...s, p: s.p.map((v, i) => (i % 3 === 1 ? v + dy : v)) }));
    doc.over = on;
    doc.h = Math.max(on ? overH + 300 : height, doc.h + dy);
    selection = [];
    commit();
  }

  /* ---------- pointer ---------- */

  type Gesture = 'draw' | 'shape' | 'erase' | 'lasso' | 'move' | 'scroll' | 'pinch' | null;
  let gesture: Gesture = null;
  let pid = -1;
  let erased = false;
  let before: Stroke[] = [];
  let moveFrom = [0, 0];
  let lastY = 0, lastX = 0;
  const touches_ = new Map<number, [number, number]>();   // fingers down, where (client px)
  let pinch0 = { d: 1, z: 1, at: [0, 0] as [number, number] };

  function at(e: PointerEvent): [number, number] {
    const r = sheet!.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) / scale), Math.round((e.clientY - r.top) / scale)];
  }
  /* Pens report pressure on very different scales: an Apple Pencil in Safari gives 0.3–1 for ordinary writing (so
     every stroke came out at the thickest), an S Pen in Chrome on Android about 0.01–0.1. So pressure is taken
     relative to the firmest this pen has pressed this visit, and kept to the middle of the range: the chosen size
     decides the thickness, and pressure only shades it (about ±20%). */
  let penMax = 0.15;
  const pressure = (e: PointerEvent) => {
    if (e.pointerType !== 'pen') return 50;
    const p = e.pressure || 0.5;
    if (p > penMax) penMax = Math.min(1, p);
    return Math.round((0.35 + 0.3 * Math.min(1, p / penMax)) * 100);
  };
  const scroller = () => (focus ? wrap!.querySelector<HTMLElement>('.ip-scroll') : null);

  function capture(e: PointerEvent) { try { live!.setPointerCapture(e.pointerId); } catch { /* not an active pointer */ } }

  /* Two fingers: pinch to zoom, the point between them staying under them (and moving with them, to pan). */
  function startPinch() {
    if (gesture && gesture !== 'scroll' && gesture !== 'pinch') cancel();
    const [[ax, ay], [bx, by]] = [...touches_.values()];
    const mid: [number, number] = [(ax + bx) / 2, (ay + by) / 2];
    const r = sheet!.getBoundingClientRect();
    pinch0 = { d: Math.max(20, Math.hypot(bx - ax, by - ay)), z: zoom, at: [(mid[0] - r.left) / scale, (mid[1] - r.top) / scale] };
    gesture = 'pinch'; pid = -1; hover = null;
  }
  function movePinch() {
    const [[ax, ay], [bx, by]] = [...touches_.values()];
    const z = pinch0.z * Math.hypot(bx - ax, by - ay) / pinch0.d;
    setZoom(z, pinch0.at, [(ax + bx) / 2, (ay + by) / 2]);
  }

  function down(e: PointerEvent) {
    hover = null;
    if (e.pointerType === 'touch') {
      touches_.set(e.pointerId, [e.clientX, e.clientY]);
      capture(e);
      if (touches_.size === 2) { startPinch(); return; }
      if (touches_.size > 2 || gesture === 'pinch') return;
    }
    if (e.pointerType === 'pen' && !inkPrefs.penSeen) {
      setInkPrefs({ penSeen: true, penOnly: true });
      say('Pen found: fingers now scroll.');   // how to rub out is in the tip under the toolbar
    }
    // palm rejection: with a pen, fingers (and a resting palm) scroll the page or the focus sheet, never draw
    if (e.pointerType === 'touch' && inkPrefs.penOnly) {
      if (gesture) return;
      gesture = 'scroll'; pid = e.pointerId; lastY = e.clientY; lastX = e.clientX;
      return;
    }
    // the pen always wins over a palm that landed first
    if (gesture === 'scroll' && e.pointerType === 'pen') { gesture = null; pid = -1; }
    if (gesture) return;
    // a mouse's right button erases too. Chrome on Android also sends an S Pen with its button held as a right-button mouse
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2 && !(e.button === -1 && e.buttons & 2)) return;
    /* the pen's other end (Surface, Wacom) or its side button held down (S Pen, most styluses: the "barrel" button)
       erases, whatever tool is picked, without a trip to the toolbar */
    const pen = e.pointerType === 'pen';
    const rubber = pen && (e.button === 5 || (e.buttons & 32) !== 0);
    /* Chrome on Android reports an S Pen touching with its button held as the right button alone (buttons 2, no
       contact bit), where Windows reports contact + barrel (3): either is the side button. The button pressed while
       the pen only hovers (Air Command) has no pressure: that isn't the pen touching, so it's ignored */
    const barrel = (pen || e.pointerType === 'mouse') && (e.buttons & 2) !== 0;
    if (pen && !rubber && (e.buttons & 1) === 0 && !((e.buttons & 2) && e.pressure > 0)) return;
    const tool: PadTool = rubber || barrel ? 'erase' : inkPrefs.tool;
    byButton = rubber || barrel;
    if (pen) note(`  pen down: ${tool}${byButton ? ' (button)' : ''}`);
    e.preventDefault();
    if (wrap && !wrap.contains(document.activeElement)) wrap.focus({ preventScroll: true });
    shapesOpen = false; eraserOpen = false; barOpen = false; sizeOpen = false;
    capture(e);
    pid = e.pointerId;
    const [x, y] = at(e);

    if (tool === 'lasso') {
      if (selection.length) {
        const [l, t, r, b] = bounds(selection.map((i) => doc.strokes[i]));
        if (x >= l - 12 && x <= r + 12 && y >= t - 12 && y <= b + 12) {
          gesture = 'move'; moveFrom = [x, y]; shift = [0, 0]; hidden = new Set(selection); redraw(); return;
        }
      }
      selection = []; gesture = 'lasso'; lasso = [x, y]; liveSoon(); return;
    }
    selection = [];
    if (tool === 'erase') { gesture = 'erase'; erased = false; before = doc.strokes; lastErase = null; eraseAt(x, y); return; }
    const sim = e.pointerType === 'pen' ? undefined : (1 as const);
    if (SHAPES.includes(tool as InkTool)) {
      gesture = 'shape';
      cur = { t: tool as InkTool, c: inkPrefs.color, s: penW(), p: [x, y, 50, x, y, 50] };
    } else {
      gesture = 'draw';
      cur = tool === 'hi'
        ? { t: 'hi', c: inkPrefs.hi, s: penW(), p: [x, y, 50] }
        : { t: 'pen', c: inkPrefs.color, s: penW(), p: [x, y, pressure(e)], ...(sim ? { sim } : {}) };
    }
    liveSoon();
  }

  /* The pen's button can change while it's on the page, and Android doesn't always send a new pointerdown when it
     does: pressed mid-stroke, the stroke ends and erasing starts; let go, and writing carries on. A pen that comes
     down with the button already held may also arrive as moves only. */
  let byButton = false;
  /* An S Pen's side button in Chromium browsers on Android (tested on a Tab S9 in Vivaldi): the page never sees it
     held: pen events carry no sign of it. A tap with the button held arrives as a right-click (contextmenu) and
     nothing else. So that tap switches between the eraser and the tool in use before it. The
     browser's menu is swallowed. (Pens that do report the button held, as on Windows, rub out while it's held.) */
  // Android browsers never report the side button held, only a tap made with it (see below): the tip says which
  const android = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  /* iPad (which calls itself a Mac) and iPhone: Safari doesn't pass the Apple Pencil's double-tap or squeeze to web
     pages at all, so there's no switch to offer; the tip points at the eraser button instead */
  const apple = typeof navigator !== 'undefined' && (/iPad|iPhone/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 0);
  function sideButton(e: MouseEvent) {
    e.preventDefault();
    if ((e as PointerEvent).pointerType === 'touch') return;
    const now = performance.now();
    if (now - sideAt < 300) return;          // every pad hears the same right-click: switch once
    sideAt = now;
    if (inkPrefs.tool === 'erase') { pick(sideBack === 'erase' ? 'pen' : sideBack); say(`Back to the ${(NAMES[sideBack] ?? 'pen').toLowerCase()}`); }
    else { sideBack = inkPrefs.tool; pick('erase'); say('Eraser. Hold the side button and tap again to go back.'); }
    note(`  -> side button: now ${inkPrefs.tool}`);
    liveSoon();
  }
  function penSwitch(e: PointerEvent): boolean {
    const held = (e.buttons & 2) !== 0 || (e.buttons & 32) !== 0;
    const touching = e.buttons !== 0 && e.pressure > 0;
    if (!gesture && touching) { down(e); return true; }
    if (e.pointerId !== pid) return false;
    if (held && (gesture === 'draw' || gesture === 'shape')) { up(e); down(e); return true; }
    if (!held && byButton && gesture === 'erase' && touching) { up(e); down(e); return true; }
    return false;
  }

  function move(e: PointerEvent) {
    if (e.pointerType === 'touch' && touches_.has(e.pointerId)) touches_.set(e.pointerId, [e.clientX, e.clientY]);
    if (gesture === 'pinch') { if (touches_.size === 2) movePinch(); return; }
    if (e.pointerType === 'pen' && penSwitch(e)) return;
    if (e.pointerType === 'mouse' && !gesture && (e.buttons & 2)) { down(e); return; }
    if (!gesture && (e.pointerType === 'pen' || e.pointerType === 'mouse')) { hover = at(e); liveSoon(); return; }
    if (e.pointerId !== pid || !gesture) return;
    if (gesture === 'scroll') {
      const dy = lastY - e.clientY, dx = lastX - e.clientX; lastY = e.clientY; lastX = e.clientX;
      const s = scroller();
      if (s) s.scrollTop += dy; else window.scrollBy(0, dy);
      if (pan && zoom > 1) pan.scrollLeft += dx;
      return;
    }
    e.preventDefault();
    const evs = gesture === 'draw' && typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      const [x, y] = at(ev);
      if (gesture === 'draw' && cur) {
        const n = cur.p.length;
        if (Math.abs(cur.p[n - 3] - x) + Math.abs(cur.p[n - 2] - y) >= 1) cur.p.push(x, y, pressure(ev));
      } else if (gesture === 'shape' && cur) {
        let [ex, ey] = [x, y];
        if (e.shiftKey && (cur.t === 'line' || cur.t === 'arrow')) {   // shift: snap to 15° steps
          const a = Math.round(Math.atan2(y - cur.p[1], x - cur.p[0]) / (Math.PI / 12)) * (Math.PI / 12);
          const L = Math.hypot(x - cur.p[0], y - cur.p[1]);
          [ex, ey] = [Math.round(cur.p[0] + L * Math.cos(a)), Math.round(cur.p[1] + L * Math.sin(a))];
        }
        cur.p[3] = ex; cur.p[4] = ey;
      } else if (gesture === 'erase') eraseAt(x, y);
      else if (gesture === 'lasso') lasso.push(x, y);
      else if (gesture === 'move') shift = [x - moveFrom[0], y - moveFrom[1]];
    }
    predicted = [];
    if (gesture === 'draw' && cur && typeof e.getPredictedEvents === 'function') {
      for (const pe of e.getPredictedEvents()) { const [x, y] = at(pe); predicted.push(x, y, pressure(pe)); }
    }
    liveSoon();
  }

  function up(e: PointerEvent) {
    touches_.delete(e.pointerId);
    if (gesture === 'pinch') { if (!touches_.size) gesture = null; return; }
    if (e.pointerId !== pid || !gesture) return;
    const g = gesture;
    gesture = null; pid = -1;
    if (g === 'scroll') return;
    if ((g === 'draw' || g === 'shape') && cur) {
      const s = cur; cur = null;
      const n = s.p.length;
      const tiny = g === 'shape' && Math.hypot(s.p[n - 3] - s.p[0], s.p[n - 2] - s.p[1]) < 4;
      predicted = [];
      if (!tiny) change([...doc.strokes, s], s); else drawLive();
      note(`  stroke kept: ${s.p.length / 3} points`);
    } else if (g === 'erase') {
      ring = null;
      if (erased) { past.push(before); if (past.length > 120) past.shift(); future = []; commit(); } else drawLive();
    } else if (g === 'lasso') {
      const poly = lasso; lasso = [];
      selection = poly.length >= 6 ? doc.strokes.map((s, i) => (lassoed(s, poly) ? i : -1)).filter((i) => i >= 0) : [];
      drawLive();
    } else if (g === 'move') {
      const [dx, dy] = shift;
      hidden = new Set(); shift = [0, 0];
      if (Math.abs(dx) + Math.abs(dy) > 1) {
        const sel = new Set(selection);
        change(doc.strokes.map((s, i) => (sel.has(i) ? { ...s, p: s.p.map((v, k) => Math.round(v + (k % 3 === 0 ? dx : k % 3 === 1 ? dy : 0))) } : s)));
      } else redraw();
    }
  }

  function cancel() {
    if (gesture === 'erase' && erased) { doc.strokes = before; redraw(); }
    gesture = null; pid = -1; cur = null; predicted = []; lasso = []; ring = null; hidden = new Set(); shift = [0, 0];
    drawLive();
  }

  /* Two erasers. Stroke: anything it touches goes, whole. Area: only the ink under it, like a real rubber, splitting
     strokes it cuts through (ink.ts eraseArea). Both sweep the whole path between two pointer events (a quick
     swipe reports few of them). The pen-size dots set the area eraser's size. */
  const eraserR = () => Math.min(E_MAX, Math.max(E_MIN, inkPrefs.eraserW || 18));
  let lastErase: [number, number] | null = null;
  function eraseAt(x: number, y: number) {
    const area = inkPrefs.eraser === 'area';
    const r = eraserR();
    const [px, py] = lastErase ?? [x, y];
    lastErase = [x, y];
    const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / (r / 2)));
    if (area) {
      ring = [x, y, r];
      const path: number[] = [];
      for (let k = 0; k <= n; k++) path.push(px + ((x - px) * k) / n, py + ((y - py) * k) / n);
      const next = eraseArea(doc.strokes, path, r);
      // the ink that went was under the eraser's sweep (plus a pen's width either side)
      const k = r + 30;
      if (next) { doc.strokes = next; erased = true; redrawSoon([Math.min(px, x) - k, Math.min(py, y) - k, Math.max(px, x) + k, Math.max(py, y) + k]); } else liveSoon();
      return;
    }
    const hit = (s: Stroke) => { for (let k = 1; k <= n; k++) if (touches(s, px + ((x - px) * k) / n, py + ((y - py) * k) / n, r)) return true; return false; };
    const gone = doc.strokes.filter(hit);
    if (gone.length) {
      doc.strokes = doc.strokes.filter((s) => !gone.includes(s)); erased = true;
      const [l, t, r2, b] = gone.map(strokeBox).reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[2]), Math.max(a[3], c[3])]);
      redrawSoon([l, t, r2, b]);
    }
  }

  /* ---------- zoom ---------- */

  /** Zoom to `z`, keeping the pad point `at` (pad units) under the screen point `to` (client px). */
  async function setZoom(z: number, at?: [number, number], to?: [number, number]) {
    z = Math.min(3, Math.max(1, Math.round(z * 100) / 100));
    if (!sheet || !pan) return;
    if (!at || !to) {
      // the buttons: keep the middle of what's on screen in the middle
      const r = sheet.getBoundingClientRect(), p = pan.getBoundingClientRect();
      const cy = Math.min(Math.max(innerHeight / 2, r.top), r.bottom);
      to = [p.left + p.width / 2, cy];
      at = [(to[0] - r.left) / scale, (to[1] - r.top) / scale];
    }
    if (z !== zoom) {
      zoom = z;
      await tick();
      cssW = sheet.clientWidth;
    }
    const r = sheet.getBoundingClientRect(), k = cssW / W;
    pan.scrollLeft += r.left + at[0] * k - to[0];
    const dy = r.top + at[1] * k - to[1];
    const s = scroller();
    if (s) s.scrollTop += dy; else window.scrollBy(0, dy);
    redrawSoon();
  }
  const zoomStep = (dir: 1 | -1) => {
    const next = dir > 0 ? ZOOMS.find((z) => z > zoom + 0.01) ?? 3 : [...ZOOMS].reverse().find((z) => z < zoom - 0.01) ?? 1;
    void setZoom(next);
  };
  /* Ctrl + scroll wheel, and a trackpad pinch (which browsers report as Ctrl + wheel) */
  function wheel(e: WheelEvent) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const r = sheet!.getBoundingClientRect();
    void setZoom(zoom * Math.exp(-e.deltaY * 0.01), [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale], [e.clientX, e.clientY]);
  }

  /* ---------- toolbar ---------- */

  function pick(tool: PadTool) {
    setInkPrefs({ tool });
    if (tool !== 'lasso' && selection.length) { selection = []; drawLive(); }
  }
  const shapeTool = $derived(SHAPES.includes(inkPrefs.tool as InkTool) ? inkPrefs.tool : 'line');

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function say(t: string) { toast = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => (toast = ''), 3500); }

  function keys(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length) { e.preventDefault(); deleteSelection(); }
    else if (e.key === 'Escape') {
      if (selection.length) { selection = []; drawLive(); } else if (focus) setFocus(false);
    } else if (!mod && !e.altKey) {
      // one-key tools, as in most drawing apps; pressing a tool's key again switches its kind
      const k = e.key.toLowerCase();
      const act: Record<string, () => void> = {
        p: () => pick('pen'),
        h: () => pick('hi'),
        s: () => pick(SHAPES.includes(inkPrefs.tool as InkTool) ? SHAPES[(SHAPES.indexOf(inkPrefs.tool as InkTool) + 1) % SHAPES.length] as PadTool : shapeTool),
        e: () => { if (inkPrefs.tool === 'erase') setInkPrefs({ eraser: inkPrefs.eraser === 'area' ? 'stroke' : 'area' }); else pick('erase'); say(ERASERS[inkPrefs.eraser] + '.'); },
        l: () => pick('lasso'),
        f: () => setFocus(!focus),
        '+': () => zoomStep(1), '=': () => zoomStep(1), '-': () => zoomStep(-1), '0': () => setZoom(1),
        '1': () => setInkPrefs({ width: WIDTHS[0] }), '2': () => setInkPrefs({ width: WIDTHS[1] }), '3': () => setInkPrefs({ width: WIDTHS[2] }),
      };
      if (act[k]) { e.preventDefault(); act[k](); }
    }
  }

  /* Focus mode: the pad moves to <body> (cards are glass panels, and a backdrop filter would trap a fixed child). */
  let anchor: Comment | null = null;
  async function setFocus(on: boolean) {
    if (!wrap || on === focus) return;
    if (on) {
      anchor = document.createComment('ink-pad');
      wrap.before(anchor);
      document.body.append(wrap);
      document.documentElement.classList.add('ip-locked');
    } else {
      anchor?.replaceWith(wrap);
      anchor = null;
      document.documentElement.classList.remove('ip-locked');
    }
    focus = on;
    await tick();
    if (on) wrap.focus(); else wrap.scrollIntoView({ block: 'nearest' });
  }

  /* ?pendebug on the address: a panel listing what the browser reports for each pen, mouse and finger event, so a
     stylus that behaves oddly (a side button that arrives as something else) can be read off the screen */
  /* the panel hangs off <body>: inside the pad, a card's backdrop blur would pin it to that card, off screen once
     the page scrolls on */

  /** A line on the ?pendebug panel, with the time since the one before. */
  function note(line: string) {
    if (!dbgOn) return;
    const now = performance.now();
    if (now - dbgT < 5 && dbg.at(-1)?.endsWith(line)) return;   // the same note from another pad
    dbg = [...dbg.slice(-17), `+${String(Math.round(now - (dbgT || now))).padStart(4)}ms ${line}`];
    dbgT = now;
    if (!dbgEl) {
      dbgEl = document.createElement('pre');
      dbgEl.setAttribute('style', 'position:fixed;top:8px;left:8px;right:8px;z-index:2147483647;margin:0;padding:8px 10px;max-height:45vh;overflow:hidden;'
        + 'font:12px/1.4 ui-monospace,monospace;white-space:pre-wrap;color:#fff;background:rgb(0 0 0/.82);border-radius:10px;pointer-events:none');
      dbgEl.className = 'ip-debug';
      document.body.append(dbgEl);
    }
    dbgEl.textContent = dbg.join('\n');
  }
  function penDebug(): () => void {
    if (!/[?&]pendebug\b/.test(location.search) || document.querySelector('.ip-debug-on')) return () => {};
    wrap?.classList.add('ip-debug-on');
    dbgOn = true;
    let last = '';
    const log = (e: Event) => {
      const t = e.target as Element | null;
      const where = t === live ? 'pad' : (t?.tagName?.toLowerCase() ?? '?') + (t?.classList?.[0] ? '.' + t.classList[0] : '');
      let line = `${e.type} ${where}`;
      const xy = e instanceof MouseEvent ? ` @${Math.round(e.clientX)},${Math.round(e.clientY)}` : '';
      if (e instanceof PointerEvent) line = `${e.type.replace('pointer', 'p:')} ${e.pointerType} b=${e.button} bs=${e.buttons} p=${e.pressure.toFixed(2)} ${where}`;
      else if (e instanceof MouseEvent) line += ` b=${e.button} bs=${e.buttons}`;
      const sig = line.replace(/p=\S+/, (m) => (m === 'p=0.00' ? m : 'p>0'));
      line += xy;
      if (e.type.endsWith('move') && sig === last) return;
      last = sig;
      note(line);
    };
    const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'contextmenu', 'mousedown', 'mouseup', 'auxclick', 'click', 'touchstart', 'touchend', 'selectstart', 'dragstart'];
    for (const t of types) addEventListener(t, log, { capture: true, passive: true });
    return () => { for (const t of types) removeEventListener(t, log, { capture: true }); dbgEl?.remove(); dbgEl = null; };
  }

  onMount(() => {
    loadInkPrefs();
    const undebug = penDebug();
    sync();
    const ro = new ResizeObserver(() => { cssW = sheet?.clientWidth ?? 0; redrawSoon(); });
    if (sheet) ro.observe(sheet);
    const mo = new MutationObserver(() => redrawSoon());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode', 'data-palette'] });
    // scrolling (the page, the focus sheet, sideways when zoomed): move the canvases along when they run out
    let sf = 0;
    const onScroll = () => { if (!sf) sf = requestAnimationFrame(() => { sf = 0; if (place()) redraw(); }); };
    addEventListener('scroll', onScroll, { capture: true, passive: true });
    addEventListener('resize', onScroll, { passive: true });
    visualViewport?.addEventListener('resize', onScroll);
    visualViewport?.addEventListener('scroll', onScroll);
    live?.addEventListener('wheel', wheel, { passive: false });
    /* The toolbar floats (sticks) while the pad scrolls past, clear of the site's own sticky header, question
       strip and phone tab bar: how much of the screen's top and bottom they cover, kept as CSS variables */
    const edges = () => {
      if (!wrap) return;
      let head = 0;
      for (const el of document.querySelectorAll<HTMLElement>('header.top, nav.q-jump')) {
        const st = getComputedStyle(el);
        if ((st.position === 'sticky' || st.position === 'fixed') && st.display !== 'none') head = Math.max(head, el.getBoundingClientRect().bottom);
      }
      const tab = document.querySelector<HTMLElement>('.app-tabbar');
      const foot = tab && getComputedStyle(tab).display !== 'none' ? Math.max(0, innerHeight - tab.getBoundingClientRect().top) : 0;
      wrap.style.setProperty('--ip-head', `${Math.max(0, Math.round(head))}px`);
      wrap.style.setProperty('--ip-foot', `${Math.round(foot)}px`);
    };
    edges();
    let ef = 0;
    const onEdges = () => { if (!ef) ef = requestAnimationFrame(() => { ef = 0; edges(); }); };
    addEventListener('scroll', onEdges, { passive: true });
    addEventListener('resize', onEdges, { passive: true });
    /* The pen's right-click can land off the pad, on the page around it. A real mouse moves before it right-clicks
       (pointer events from a "mouse"); an S Pen's side button sends nothing else. So a right-click with no mouse
       moving just before is the pen: no browser menu, and if it's over this pad's sheet it rubs out. */
    let mouseAt = -1e9;
    const mouseSeen = (e: PointerEvent) => { if (e.pointerType === 'mouse') mouseAt = performance.now(); };
    const menu = (e: MouseEvent) => {
      if ((e as PointerEvent).pointerType === 'touch' || wrap?.contains(e.target as Node)) return;
      if (!inkPrefs.penSeen || performance.now() - mouseAt < 3000) return;
      sideButton(e);
    };
    addEventListener('pointermove', mouseSeen, { capture: true, passive: true });
    addEventListener('contextmenu', menu, { capture: true });
    return () => {
      removeEventListener('scroll', onScroll, { capture: true });
      removeEventListener('resize', onScroll);
      visualViewport?.removeEventListener('resize', onScroll);
      visualViewport?.removeEventListener('scroll', onScroll);
      live?.removeEventListener('wheel', wheel);
      removeEventListener('pointermove', mouseSeen, { capture: true });
      removeEventListener('scroll', onEdges); removeEventListener('resize', onEdges); cancelAnimationFrame(ef);
      removeEventListener('contextmenu', menu, { capture: true });
      undebug();
      cancelAnimationFrame(sf);
      ro.disconnect(); mo.disconnect(); cancelAnimationFrame(frame); cancelAnimationFrame(redrawFrame);
      if (focus) { anchor?.remove(); wrap?.remove(); document.documentElement.classList.remove('ip-locked'); }
    };
  });

  $effect(() => { void scale; void docH; redrawSoon(); });

  const ICON: Record<string, string> = {
    bar_top: 'M4 4h16v16H4zM4 9h16', bar_bottom: 'M4 4h16v16H4zM4 15h16', bar_left: 'M4 4h16v16H4zM9 4v16', bar_right: 'M4 4h16v16H4zM15 4v16',
    pen: 'M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3',
    hi: 'M9 15l-3 3h5l1-1M9 15l7-11 4 3-7 11-4-3zM4 21h16',
    line: 'M5 19L19 5',
    arrow: 'M5 19L19 5M10 5h9v9',
    rect: 'M4 6h16v12H4z',
    ellipse: 'M12 6c4.4 0 8 2.7 8 6s-3.6 6-8 6-8-2.7-8-6 3.6-6 8-6z',
    erase: 'M16 3l5 5-11 11H5l-2-2 13-14zM9 9l6 6M10 19h11',
    eraseStroke: 'M3 14c2.5-5 5 3 7.5-2s5 3 7.5-2M5 20L19 6',
    lasso: 'M12 4c5 0 8 2.5 8 5.5S16.5 15 12 15s-8-2.5-8-5.5S7 4 12 4zM7 14c-1 2 0 4 2 4s2 2 0 3',
    undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
    redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
    focus: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    done: 'M5 12l5 5L20 7',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    paper: 'M5 3h14v18H5zM5 9h14M5 15h14M11 3v18',
    q: 'M4 5h16v14H4zM8 15l3-4 2 2 3-4',
    zoomIn: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4M11 8v6M8 11h6',
    zoomOut: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4M8 11h6',
    hand: 'M8 13V5a1.5 1.5 0 013 0v6M11 11V4a1.5 1.5 0 013 0v7M14 11V6a1.5 1.5 0 013 0v8a6 6 0 01-6 6h-1a6 6 0 01-5-3l-2-4a1.5 1.5 0 012.5-1.5L8 13',
  };
  const NAMES: Record<string, string> = { pen: 'Pen', hi: 'Highlighter', line: 'Straight line', arrow: 'Arrow', rect: 'Box', ellipse: 'Circle', erase: 'Eraser', lasso: 'Lasso: select to move or delete' };
  const KEYS: Record<string, string> = { pen: 'P', hi: 'H', line: 'S', arrow: 'S', rect: 'S', ellipse: 'S', erase: 'E', lasso: 'L' };
  const tip = (t: string) => `${NAMES[t]} (${KEYS[t]})`;
  const ERASERS = { area: 'Area eraser: rubs out only what it touches', stroke: 'Stroke eraser: removes whole strokes' } as const;
  const PAPER_NAME: Record<Paper, string> = { plain: 'Plain', squared: 'Squared', lined: 'Lined' };
</script>

{#snippet icon(d: string)}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path {d} /></svg>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="ip side-{inkPrefs.bar}" class:focus class:upright={inkPrefs.bar === 'left' || inkPrefs.bar === 'right'} bind:this={wrap} tabindex="-1" onkeydown={keys} oncontextmenu={sideButton} role="group" aria-label={`Working for ${label}`}>
  <div class="ip-side">
  <div class="ip-bar" role="toolbar" aria-label="Pen tools">
    <div class="ip-group">
      {#each ['pen', 'hi'] as t (t)}
        <button type="button" class="ip-btn" aria-pressed={inkPrefs.tool === t} title={tip(t)} aria-label={NAMES[t]} aria-keyshortcuts={KEYS[t]} onclick={() => pick(t as PadTool)}>{@render icon(ICON[t])}</button>
      {/each}
      <span class="ip-shapes">
        <button type="button" class="ip-btn" aria-pressed={SHAPES.includes(inkPrefs.tool as InkTool)} title={`${NAMES[shapeTool]} (S; press again for more shapes)`} aria-keyshortcuts="S"
          aria-label={NAMES[shapeTool]} aria-haspopup="true" aria-expanded={shapesOpen}
          onclick={() => { if (SHAPES.includes(inkPrefs.tool as InkTool)) shapesOpen = !shapesOpen; else pick(shapeTool); }}>
          {@render icon(ICON[shapeTool])}<span class="ip-more" aria-hidden="true">▾</span></button>
        {#if shapesOpen}
          <span class="ip-menu" role="menu">
            {#each SHAPES as t (t)}
              <button type="button" role="menuitemradio" aria-checked={inkPrefs.tool === t} class="ip-btn" title={NAMES[t]} aria-label={NAMES[t]}
                onclick={() => { pick(t as PadTool); shapesOpen = false; }}>{@render icon(ICON[t])}</button>
            {/each}
          </span>
        {/if}
      </span>
      <span class="ip-shapes">
        <button type="button" class="ip-btn" aria-pressed={inkPrefs.tool === 'erase'} title={`${ERASERS[inkPrefs.eraser]} (E; press again to switch eraser)`} aria-keyshortcuts="E"
          aria-label={ERASERS[inkPrefs.eraser]} aria-haspopup="true" aria-expanded={eraserOpen}
          onclick={() => { if (inkPrefs.tool === 'erase') eraserOpen = !eraserOpen; else pick('erase'); }}>
          {@render icon(inkPrefs.eraser === 'area' ? ICON.erase : ICON.eraseStroke)}<span class="ip-more" aria-hidden="true">▾</span></button>
        {#if eraserOpen}
          <span class="ip-menu" role="menu">
            {#each ['area', 'stroke'] as const as m (m)}
              <button type="button" role="menuitemradio" aria-checked={inkPrefs.eraser === m} class="ip-btn" title={ERASERS[m]} aria-label={ERASERS[m]}
                onclick={() => { setInkPrefs({ eraser: m }); eraserOpen = false; say(m === 'area' ? 'Area eraser: rubs out only what it touches.' : 'Stroke eraser: removes whole strokes.'); }}>
                {@render icon(m === 'area' ? ICON.erase : ICON.eraseStroke)}</button>
            {/each}
          </span>
        {/if}
      </span>
      <button type="button" class="ip-btn" aria-pressed={inkPrefs.tool === 'lasso'} title={tip('lasso')} aria-label={NAMES.lasso} aria-keyshortcuts="L" onclick={() => pick('lasso')}>{@render icon(ICON.lasso)}</button>
    </div>

    <div class="ip-group">
      {#if inkPrefs.tool === 'hi'}
        {#each HIGHLIGHTS as [name, c], i (name)}
          <button type="button" class="ip-dot" style:--c={c} aria-pressed={inkPrefs.hi === i} title={name} aria-label={`${name} highlighter`} onclick={() => setInkPrefs({ hi: i })}></button>
        {/each}
      {:else}
        {#each INKS as [name, light, darkC], i (name)}
          <button type="button" class="ip-dot" style:--c={light} style:--cd={darkC} aria-pressed={inkPrefs.color === i} title={name} aria-label={`${name} ink`} onclick={() => setInkPrefs({ color: i })}></button>
        {/each}
      {/if}
      <span class="ip-sep"></span>
      <button type="button" class="ip-size" bind:this={sizeBtn} aria-haspopup="dialog" aria-expanded={sizeOpen}
        title={`Thickness of the pen and the eraser (1, 2, 3: fine, medium, bold pen)`} aria-label={`Thickness: pen ${penW()}, eraser ${Math.round(eraserR())}`}
        onclick={() => (sizeOpen ? (sizeOpen = false) : openSize())}><i style:--s={`${Math.max(3, Math.min(18, 2 + penW() * 1.4))}px`}></i></button>
    </div>

    <div class="ip-group">
      <button type="button" class="ip-btn" disabled={zoom <= 1} title="Zoom out (−)" aria-label="Zoom out" aria-keyshortcuts="-" onclick={() => zoomStep(-1)}>{@render icon(ICON.zoomOut)}</button>
      <button type="button" class="ip-btn ip-zoom" title="Back to 100% (0)" aria-label={`Zoom ${Math.round(zoom * 100)}%: back to 100%`} disabled={zoom === 1} onclick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
      <button type="button" class="ip-btn" disabled={zoom >= 3} title="Zoom in (+, or pinch, or Ctrl+scroll)" aria-label="Zoom in" aria-keyshortcuts="+" onclick={() => zoomStep(1)}>{@render icon(ICON.zoomIn)}</button>
    </div>

    <div class="ip-group">
      <button type="button" class="ip-btn" disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo" onclick={undo}>{@render icon(ICON.undo)}</button>
      <button type="button" class="ip-btn" disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" onclick={redo}>{@render icon(ICON.redo)}</button>
    </div>

    <div class="ip-group ip-end">
      {#if selection.length}
        <button type="button" class="ip-btn wide" onclick={deleteSelection} aria-label="Delete selection">{@render icon(ICON.trash)}<span class="ip-lbl">Delete selection</span></button>
      {/if}
      <button type="button" class="ip-btn wide" title="Paper: plain, squared or lined" onclick={cyclePaper} aria-label={`Paper: ${PAPER_NAME[docBg]}`}>{@render icon(ICON.paper)}<span class="ip-lbl">{PAPER_NAME[docBg]}</span></button>
      {#if over.length}
        <button type="button" class="ip-btn wide" aria-pressed={docOver} title="Write on the question itself: its graph or diagram goes under your ink" onclick={toggleOver} aria-label="Write on the question">{@render icon(ICON.q)}<span class="ip-lbl">On question</span></button>
      {/if}
      <button type="button" class="ip-btn" aria-pressed={inkPrefs.penOnly} title={inkPrefs.penOnly ? 'Pen only: fingers scroll (palm rejection). Tap to let fingers draw.' : 'Fingers draw. Tap for pen only (palm rejection).'}
        aria-label="Pen only (palm rejection)" onclick={() => { setInkPrefs({ penOnly: !inkPrefs.penOnly }); say(inkPrefs.penOnly ? 'Pen only: fingers scroll.' : 'Fingers draw again.'); }}>{@render icon(ICON.hand)}</button>
      <button type="button" class="ip-btn" disabled={!count} title="Clear the pad" aria-label="Clear the pad" onclick={clearAll}>{@render icon(ICON.trash)}</button>
      <span class="ip-shapes">
        <button type="button" class="ip-btn" title="Toolbar: top, bottom, left or right" aria-label={`Toolbar position: ${inkPrefs.bar}`}
          aria-haspopup="true" aria-expanded={barOpen} onclick={() => (barOpen = !barOpen)}>{@render icon(ICON['bar_' + inkPrefs.bar])}</button>
        {#if barOpen}
          <span class="ip-menu" role="menu">
            {#each ['top', 'bottom', 'left', 'right'] as const as b (b)}
              <button type="button" role="menuitemradio" aria-checked={inkPrefs.bar === b} class="ip-btn" title={`Toolbar ${b === 'top' || b === 'bottom' ? `at the ${b}` : `on the ${b}`}`}
                aria-label={`Toolbar ${b}`} onclick={() => { setInkPrefs({ bar: b }); barOpen = false; }}>{@render icon(ICON['bar_' + b])}</button>
            {/each}
          </span>
        {/if}
      </span>
      <button type="button" class="ip-btn wide" class:primary={focus} onclick={() => setFocus(!focus)} title={focus ? 'Back to the paper (Esc)' : 'Full screen, for long working (F)'}>
        {@render icon(focus ? ICON.done : ICON.focus)}<span class:ip-lbl={!focus}>{focus ? 'Done' : 'Focus'}</span></button>
    </div>
  </div>
  </div>

  <div class="ip-scroll">
    {#if inkPrefs.penSeen && !inkPrefs.penTipShut}
      <p class="ip-pentip" role="note">
        {@render icon(ICON.pen)}
        <span>{#if android}<b>Pen ⇄ eraser:</b> hold the pen's side button and tap the pad. Do it again to go back.{:else if apple}<b>Rub out:</b> tap the eraser in the toolbar. (Safari doesn't let websites use the Pencil's double-tap or squeeze.){:else}<b>Rub out with the pen:</b> hold its side button, or turn it round to its eraser end.{/if}</span>
        <button type="button" class="ip-btn" aria-label="Hide this tip" title="Hide this tip" onclick={() => setInkPrefs({ penTipShut: true })}>×</button>
      </p>
    {/if}
    {#if focus && !docOver && refs.length}
      <details class="ip-ref" bind:open={showRef}>
        <summary>Question</summary>
        {#each refs as src (src)}<img class="crop" {src} alt="" loading="lazy" />{/each}
      </details>
    {/if}
    <div class="ip-pan" class:zoomed={zoom > 1} bind:this={pan}>
    <div class="ip-sheet" bind:this={sheet} style:width={`${zoom * 100}%`} style:height={`${docH * scale}px`}>
      {#if docOver}
        <div class="ip-under" aria-hidden="true">
          {#each over as c (c.src)}<img class="crop" src={c.src} alt="" style:height={`${(W * c.h / c.w) * scale}px`} />{/each}
        </div>
      {/if}
      <canvas class="ip-base" bind:this={base} aria-hidden="true"></canvas>
      <canvas class="ip-live" bind:this={live} aria-label={`Handwriting area for ${label}`}
        class:nocursor={hovering && (inkPrefs.tool === 'pen' || inkPrefs.tool === 'hi' || inkPrefs.tool === 'erase')}
        onpointerdown={down} onpointermove={move} onpointerup={up}
        onpointercancel={(e) => {
          touches_.delete(e.pointerId);
          if (gesture === 'pinch') { if (!touches_.size) gesture = null; return; }
          if (e.pointerId !== pid) return;
          note('  stroke cancelled by the browser');
          cancel();
        }}
        onpointerleave={() => { if (hover) { hover = null; liveSoon(); } }}></canvas>
    </div>
    </div>
    <button type="button" class="ip-grow" onclick={moreSpace} disabled={docH >= MAX_H}>+ More space</button>
  </div>
  {#if sizeOpen}
    <div class="ip-thick" role="dialog" aria-label="Pen thickness" bind:this={thickEl} style:left={`${sizePos[0]}px`} style:top={`${sizePos[1]}px`} style:width={`${THICK_W}px`}>
      <canvas bind:this={thickCv} aria-hidden="true"></canvas>
      <div class="ip-thick-row">
        <span class="ip-thick-lbl">{inkPrefs.tool === 'hi' ? 'Highlighter' : 'Pen'}</span>
        <input type="range" min={W_MIN} max={W_MAX} step="0.5" value={penW()} aria-label="Pen thickness"
          oninput={(e) => setInkPrefs({ width: +e.currentTarget.value })} />
        <output>{penW().toFixed(1)}</output>
      </div>
      <div class="ip-thick-erase">
        <span class="ip-ring" aria-hidden="true" style:--r={`${Math.max(4, eraserR() * (scale || 1))}px`}></span>
      </div>
      <div class="ip-thick-row">
        <span class="ip-thick-lbl">Eraser</span>
        <input type="range" min={E_MIN} max={E_MAX} step="1" value={eraserR()} aria-label="Eraser size"
          oninput={(e) => setInkPrefs({ eraserW: +e.currentTarget.value })} />
        <output>{Math.round(eraserR())}</output>
      </div>
    </div>
  {/if}
  {#if toast}<p class="ip-toast" role="status">{toast}</p>{/if}
</div>

<style>
  .ip { position: relative; display: flex; flex-direction: column; gap: 6px; outline: none; }
  .ip-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .ip-group { display: flex; align-items: center; gap: 2px; padding: 2px; border-radius: 999px;
    background: color-mix(in srgb, var(--ink) 5%, transparent); }
  .ip-end { margin-left: auto; flex-wrap: wrap; background: none; gap: 4px; }
  .ip-btn { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-width: 34px; height: 34px;
    padding: 0 7px; border: 0; border-radius: 999px; background: none; color: var(--ink); font: 600 12.5px/1 var(--f-body); cursor: pointer; }
  .ip-btn.wide { padding: 0 10px; border: 1px solid var(--rim); background: var(--raised); }
  .ip-btn.primary { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
  .ip-btn svg { width: 18px; height: 18px; flex: none; }
  @media (hover: hover) {
    .ip-btn:hover:not(:disabled):not(.primary):not([aria-pressed="true"]):not([aria-checked="true"]) { color: var(--accent); }
  }
  .ip-btn[aria-pressed="true"], .ip-btn[aria-checked="true"] { background: var(--accent); color: var(--accent-ink); }
  .ip-btn.wide[aria-pressed="true"] { border-color: transparent; }
  .ip-btn:disabled { opacity: .35; cursor: default; }
  .ip-btn:focus-visible, .ip-dot:focus-visible, .ip-size:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .ip-more { font-size: 9px; margin-left: -3px; opacity: .7; }
  .ip-shapes { display: inline-flex; align-items: center; gap: 2px; }
  .ip-menu { display: inline-flex; gap: 2px; padding-left: 4px; margin-left: 2px; border-left: 1px solid var(--line); }
  .ip-dot { width: 26px; height: 26px; margin: 0 2px; border-radius: 50%; border: 2px solid transparent; background: var(--c); cursor: pointer;
    box-shadow: inset 0 0 0 2px var(--surf); }
  :global(:root[data-mode="dark"]) .ip-dot { background: var(--cd, var(--c)); }
  .ip-dot[aria-pressed="true"] { border-color: var(--accent); }
  .ip-size { display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 50%; background: none; cursor: pointer; }
  .ip-size i { width: var(--s); height: var(--s); border-radius: 50%; background: var(--ink); }
  .ip-size[aria-expanded="true"] { background: var(--accent-soft); }
  .ip-size[aria-expanded="true"] i { background: var(--accent); }
  .ip-sep { width: 1px; height: 20px; margin: 0 4px; background: var(--line); }

  .ip-scroll { display: flex; flex-direction: column; gap: 6px; }
  .ip-sheet { position: relative; width: 100%; border-radius: 8px; overflow: hidden; background: var(--raised);
    border: 1px solid var(--rim); box-shadow: inset 0 1px 3px rgba(0,0,0,.05); }
  :global(:root[data-mode="dark"]) .ip-sheet { background: color-mix(in srgb, var(--surf) 70%, #000); }
  .ip-under { position: absolute; inset: 0 0 auto; }
  .ip-under img { display: block; width: 100%; max-width: none; border-radius: 0; }
  .ip-pan { overflow: hidden; border-radius: 8px; }
  .ip-pan.zoomed { overflow-x: auto; overscroll-behavior-x: contain; }
  .ip-sheet canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
  .ip-live.nocursor { cursor: none; }
  .ip-zoom { min-width: 46px; font: 600 11.5px/1 var(--f-mono); }
  .ip-zoom:disabled { opacity: .6; }
  .ip-live { touch-action: none; cursor: crosshair; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  .ip-grow { align-self: center; border: 1px dashed var(--rim); background: none; color: var(--muted); border-radius: 999px; padding: 6px 14px;
    font: 600 12.5px/1 var(--f-body); cursor: pointer; }
  .ip-grow:hover:not(:disabled) { color: var(--accent); border-color: var(--accent); }
  .ip-pentip { display: flex; align-items: center; gap: 8px; margin: 2px 0 0; padding: 6px 6px 6px 12px; border-radius: 12px;
    border: 1px dashed var(--rim); background: var(--raised); color: var(--muted); font-size: 13px; line-height: 1.35; }
  .ip-pentip > :global(svg) { width: 16px; height: 16px; flex: none; color: var(--accent); }
  .ip-pentip span { flex: 1; }
  .ip-pentip b { color: var(--ink); font-weight: 600; }
  .ip-pentip .ip-btn { min-width: 28px; height: 28px; font-size: 18px; line-height: 1; }
  .ip-thick { position: absolute; z-index: 20; padding: 10px 12px 8px; border-radius: 16px; border: 1px solid var(--rim);
    background: var(--surf); box-shadow: 0 14px 34px -14px rgba(0,0,0,.5); }
  .ip-thick canvas { display: block; width: 100%; height: 64px; border-radius: 10px; background: var(--raised); }
  :global(:root[data-mode="dark"]) .ip-thick canvas { background: color-mix(in srgb, var(--surf) 70%, #000); }
  .ip-thick-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
  .ip-thick-row input { flex: 1; min-width: 0; accent-color: var(--accent); }
  .ip-thick-lbl { flex: none; width: 74px; font-size: 12.5px; font-weight: 600; color: var(--muted); }
  .ip-thick-erase { display: grid; place-items: center; height: 92px; margin-top: 10px; border-radius: 10px; background: var(--raised); overflow: hidden; }
  :global(:root[data-mode="dark"]) .ip-thick-erase { background: color-mix(in srgb, var(--surf) 70%, #000); }
  .ip-ring { width: calc(var(--r) * 2); height: calc(var(--r) * 2); border-radius: 50%; border: 1.5px solid var(--ink); opacity: .7; }
  .ip-thick output { min-width: 30px; text-align: right; font: 600 12px/1 var(--f-mono); color: var(--ink); }
  .ip-toast { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); margin: 0; padding: 7px 12px; border-radius: 16px;
    background: var(--ink); color: var(--bg); font-size: 12.5px; width: max-content; max-width: calc(100vw - 32px); text-align: center; line-height: 1.35; pointer-events: none; z-index: 6; }

  /* The toolbar floats: on the page it sticks while a long pad scrolls past (clear of the site's sticky header and
     tab bar, --ip-head / --ip-foot), and it can sit on any side (inkPrefs.bar): above or below the sheet, or down
     the left or right as a column of icons. In focus mode it's fixed to that edge of the screen instead. */
  .ip-side { display: contents; }
  .ip-pentip { order: -1; }
  .ip:not(.focus) .ip-bar { position: sticky; top: calc(var(--ip-head, 0px) + 6px); z-index: 5; margin: 0; padding: 4px; border-radius: 18px;
    border: 1px solid var(--rim); background: color-mix(in srgb, var(--surf) 88%, transparent);
    -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); box-shadow: 0 8px 22px -14px rgba(0,0,0,.45); }
  .ip.side-bottom .ip-bar { order: 2; }
  .ip.side-bottom:not(.focus) .ip-bar { top: auto; bottom: calc(var(--ip-foot, 0px) + 6px); }
  .ip.upright { flex-direction: row; align-items: stretch; }
  .ip.side-right .ip-side { order: 2; }
  .ip.upright .ip-scroll { flex: 1; min-width: 0; }
  /* the column takes the pad's height, not its own: it scrolls within when the pad is shorter than the tools */
  .ip.upright .ip-side { display: block; flex: none; width: 48px; contain: size; }
  .ip.upright .ip-bar { flex-direction: column; flex-wrap: nowrap; align-items: center; gap: 6px; margin: 0; overflow-y: auto; overflow-x: hidden;
    scrollbar-width: none; max-height: min(100%, calc(100dvh - var(--ip-head, 0px) - var(--ip-foot, 0px) - 12px)); }
  .ip.upright:not(.focus) .ip-bar { padding: 4px 3px; }
  .ip.upright .ip-bar::-webkit-scrollbar { display: none; }
  .ip.upright .ip-group { flex-direction: column; flex-wrap: nowrap; border-radius: 20px; }
  .ip.upright .ip-end { margin: 0; }
  .ip.upright .ip-shapes { flex-direction: column; }
  .ip.upright .ip-menu { flex-direction: column; padding: 4px 0 0; margin: 2px 0 0; border-left: 0; border-top: 1px solid var(--line); }
  .ip.upright .ip-sep { width: 20px; height: 1px; margin: 4px 0; }
  .ip.upright .ip-lbl, .ip.upright .ip-btn.wide span { display: none; }
  .ip.upright .ip-btn.wide { padding: 0; min-width: 34px; }
  .ip.upright .ip-zoom { min-width: 34px; font-size: 10.5px; }

  /* focus mode: the whole screen */
  .ip.focus { position: fixed; inset: 0; z-index: 1000; gap: 0; background: var(--bg); }
  .ip.focus .ip-bar { padding: max(8px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) 8px max(12px, env(safe-area-inset-left));
    border-bottom: 1px solid var(--line); background: var(--surf); }
  .ip.focus .ip-scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
    padding: 14px max(12px, env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
  .ip.focus .ip-pan, .ip.focus .ip-ref { width: min(100%, 1100px); margin-inline: auto; flex: none; }
  .ip.focus.side-bottom .ip-bar { border-bottom: 0; border-top: 1px solid var(--line);
    padding: 8px max(12px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
  .ip.focus.side-bottom .ip-scroll { padding-bottom: 24px; }
  .ip.focus.upright .ip-side { width: auto; contain: none; }
  .ip.focus.upright .ip-bar { max-height: none; height: 100%; border-bottom: 0;
    padding: max(10px, env(safe-area-inset-top)) 8px max(10px, env(safe-area-inset-bottom)); }
  .ip.focus.upright .ip-end { margin-top: auto; }
  .ip.focus.side-left .ip-bar { border-right: 1px solid var(--line); padding-left: max(8px, env(safe-area-inset-left)); }
  .ip.focus.side-right .ip-bar { border-left: 1px solid var(--line); padding-right: max(8px, env(safe-area-inset-right)); }
  .ip.focus.upright .ip-scroll { height: 100%; }
  .ip-ref summary { cursor: pointer; font-weight: 600; color: var(--accent); padding: 4px 0; }
  .ip-ref img { margin: 4px auto 0; }
  :global(html.ip-locked), :global(html.ip-locked body) { overflow: hidden; }

  /* narrow screens: one row of tools that scrolls sideways, icons only */
  @media (max-width: 700px) {
    .ip-bar { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin-inline: -4px; padding-inline: 4px; }
    .ip-bar::-webkit-scrollbar { display: none; }
    .ip-group, .ip-end { flex: none; flex-wrap: nowrap; }
    .ip-end { margin-left: 0; }
    .ip-lbl { display: none; }
    .ip-btn.wide { padding: 0 9px; }
  }
  :global(:root[data-surface="phone"]) .ip-btn { min-width: 38px; height: 38px; }
</style>
