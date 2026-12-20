/* Before first paint: restore palette, mode, perf, accessibility, and surface (phone/tablet/desktop, respecting Desktop Mode). */
(function () {
  var r = document.documentElement, g = function (k, d) { try { var v = localStorage.getItem('arsenal-' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  var m = g('mode', 'auto'); if (m !== 'light' && m !== 'dark') m = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  var pal = g('palette', null); if (!pal) pal = matchMedia('(prefers-contrast: more)').matches ? 'hc' : 'catppuccin';
  r.setAttribute('data-palette', pal); r.setAttribute('data-mode', m);
  if (g('layout', null) === 'next') r.setAttribute('data-lab-ui', 'flat');   // the redesign's look (src/styles/flat-lab.css)
  var sp = g('surface', 'auto'), w = window.innerWidth, sf = 'desktop', dm = false;
  if (sp === 'app') sf = w <= 680 ? 'phone' : 'tablet';
  else if (sp !== 'desktop') {
    var c = matchMedia('(pointer: coarse)').matches, sw = Math.min(screen.width || w, screen.height || w), ua = navigator.userAgent || '';
    var ip = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
    if (c && sw < 600 && w > window.innerHeight && w <= Math.max(screen.width || 0, screen.height || 0)) sf = 'phone';   // turned sideways (surface.ts)
    else if ((sw < 600 && w >= 800) || (c && !ip && w >= 980 && !/Android|iPhone|iPad|iPod|Mobile/i.test(ua))) { sf = 'desktop'; dm = true; }
    else if (w <= 640 || (c && w <= 760)) sf = 'phone';
    else if (c && w <= 1180) sf = 'tablet';
  }
  r.setAttribute('data-surface', sf); if (dm) r.setAttribute('data-desktop-mode', '1');
  var pf = g('perf', null);
  var osRm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (pf && typeof pf === 'object') {
    if (pf.glass === false) r.setAttribute('data-glass', 'off');
    if (pf.aurora === false) r.setAttribute('data-aurora', 'off');
    if (pf.reducedMotion === true) r.setAttribute('data-motion', 'reduced');
    if (pf.textScale === 'compact' || pf.textScale === 'large') r.setAttribute('data-text', pf.textScale);
  } else {
    var n = navigator, low = (n.connection && n.connection.saveData) || (n.deviceMemory && n.deviceMemory <= 4) || (n.hardwareConcurrency && n.hardwareConcurrency <= 4);
    if (low || matchMedia('(prefers-reduced-transparency: reduce)').matches) r.setAttribute('data-glass', 'off');
    if (low) r.setAttribute('data-aurora', 'off');
    if (osRm) r.setAttribute('data-motion', 'reduced');
  }
  var a11y = g('a11y', null);
  if (a11y && typeof a11y === 'object') {
    if (typeof a11y.textSize === 'number' && a11y.textSize !== 100) {
      r.setAttribute('data-a11y-text', String(a11y.textSize));
      r.style.setProperty('--a11y-scale', String(a11y.textSize / 100));
    }
    if (a11y.font === 'dyslexia') r.setAttribute('data-font', 'dyslexia');
    if (a11y.spacing === 'relaxed') r.setAttribute('data-spacing', 'relaxed');
    if (a11y.colorBlind === true) r.setAttribute('data-colorblind', 'on');
    if (a11y.readAsText === true) r.setAttribute('data-read-text', 'on');
  }
  if (!osRm && !(pf && pf.reducedMotion)) { r.classList.add('booting'); setTimeout(function () { r.classList.remove('booting'); }, 1400); }
})();
