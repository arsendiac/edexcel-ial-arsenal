/* Before first paint, flat shell only: page-to-page view transitions (styles in flat.css, turned on in hub.css).
   The content area gets its transition name only while a transition runs, because a permanent name would make
   <main> a stacking context and trap its modals under the bar. "vt" marks a running transition (on the old page
   from pageswap, on the new page from pagereveal). "vt-in" stays on a page that arrived through one, so CSS can
   skip the load animations that the transition already covers. pagereveal has to be listened for before the
   first frame, which is why this is inline in <head> and not in the layout's bundled script. */
(function () {
  var r = document.documentElement;
  function run(t, cls) {
    if (!t) return;
    if (r.getAttribute('data-surface') === 'phone' || r.getAttribute('data-motion') === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      t.skipTransition();
      return;
    }
    r.classList.add('vt');
    if (cls) r.classList.add(cls);
    t.finished.then(done, done);
  }
  function done() { r.classList.remove('vt'); }
  addEventListener('pagereveal', function (e) { run(e.viewTransition, 'vt-in'); });
  addEventListener('pageswap', function (e) { run(e.viewTransition); });
  /* a page restored from the back/forward cache may still carry "vt" from the moment it was left */
  addEventListener('pageshow', function (e) { if (e.persisted) done(); });
})();
