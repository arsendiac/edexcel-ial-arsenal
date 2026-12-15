/* Before first paint: route to the chosen layout ('classic' vs 'next' Beta) when saved, and restore palette, mode, perf, accessibility, and surface (phone/tablet/desktop, respecting Desktop Mode). */
(function () {
  var r = document.documentElement, g = function (k, d) { try { var v = localStorage.getItem('arsenal-' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  var ly = g('layout', null), isFlat = r.getAttribute('data-ui') === 'flat', p = (location.pathname || '/').replace(/\/{2,}/g, '/');
  if ((ly === 'next' || ly === 'classic') && !/\.json$/i.test(p)) {
    var ws = function (s) { return s.slice(-1) === '/' ? s : s + '/'; }, to = null, fh = '', m;
    if (ly === 'next' && !isFlat && p !== '/next' && p.indexOf('/next/') !== 0) {
      if (p === '/' || p === '') to = '/next/';
      else if ((m = /^\/(about|accessibility|contribute)\/?$/.exec(p))) to = '/next/' + m[1] + '/';
      else if ((m = /^\/(chemistry|physics|maths)\/?$/.exec(p))) to = '/next/' + m[1] + '/';
      else if (/^\/papers\/?$/.test(p)) { to = '/next/'; fh = '#subjects-h'; }
      else if ((m = /^\/papers\/(chemistry|physics|biology|maths)\/?$/.exec(p))) to = '/next/' + m[1] + '/papers/';
      else if ((m = /^\/papers\/(chemistry|physics|biology|maths)\/(topics|mock|bank|insights|resources)(\/.*)?$/.exec(p))) to = ws('/next/' + m[1] + '/' + m[2] + (m[3] || '/'));
      else if ((m = /^\/papers\/(chemistry|physics|biology|maths)\/([^/]+)\/?$/.exec(p))) to = '/next/' + m[1] + '/papers/' + m[2] + '/';
    } else if (ly === 'classic' && (isFlat || p === '/next' || p.indexOf('/next/') === 0)) {
      if (/^\/next\/?$/.test(p)) to = '/';
      else if ((m = /^\/next\/(about|accessibility|contribute)\/?$/.exec(p))) to = '/' + m[1] + '/';
      else if (/^\/next\/biology\/?$/.test(p)) to = '/papers/biology/';
      else if ((m = /^\/next\/(chemistry|physics|maths)\/?$/.exec(p))) to = '/' + m[1] + '/';
      else if ((m = /^\/next\/(chemistry|physics|biology|maths)\/papers\/?$/.exec(p))) to = '/papers/' + m[1] + '/';
      else if ((m = /^\/next\/(chemistry|physics|biology|maths)\/papers\/([^/]+)\/?$/.exec(p))) to = '/papers/' + m[1] + '/' + m[2] + '/';
      else if ((m = /^\/next\/(chemistry|physics|biology|maths)\/(topics|mock|bank|insights|resources)(\/.*)?$/.exec(p))) to = ws('/papers/' + m[1] + '/' + m[2] + (m[3] || '/'));
    }
    if (to && to !== p) { try { r.style.visibility = 'hidden'; location.replace(to + location.search + (location.hash || fh)); return; } catch (e) { r.style.visibility = ''; } }
  }
  var m = g('mode', 'auto'); if (m !== 'light' && m !== 'dark') m = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  var pal = g('palette', null); if (!pal) pal = matchMedia('(prefers-contrast: more)').matches ? 'hc' : 'catppuccin';
  r.setAttribute('data-palette', pal); r.setAttribute('data-mode', m);
  if (g('contrib-banner', true) === false) r.setAttribute('data-contrib-banner', 'off');
  var sp = g('surface', 'auto'), w = window.innerWidth, sf = 'desktop', dm = false;
  if (sp === 'app') sf = w <= 680 ? 'phone' : 'tablet';
  else if (sp !== 'desktop') {
    var c = matchMedia('(pointer: coarse)').matches, sw = Math.min(screen.width || w, screen.height || w), ua = navigator.userAgent || '';
    var ip = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
    if ((sw < 600 && w >= 800) || (c && !ip && w >= 980 && !/Android|iPhone|iPad|iPod|Mobile/i.test(ua))) { sf = 'desktop'; dm = true; }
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
  /* the big rise-in plays on the first page of a visit only */
  try { if (!osRm && !(pf && pf.reducedMotion) && !sessionStorage.getItem('arsenal-booted')) { r.classList.add('booting'); sessionStorage.setItem('arsenal-booted', '1'); setTimeout(function () { r.classList.remove('booting'); }, 1600); } } catch (e) {}
})();
