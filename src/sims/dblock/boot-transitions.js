/* This route uses the shared MPA lifecycle only for mobile Beta. A matching
   media query alone cannot distinguish the site layout or saved motion setting. */
(function () {
  var root = document.documentElement;
  function allowMotion() {
    return root.dataset.surface === 'phone' && root.dataset.labUi === 'flat' &&
      root.dataset.motion !== 'reduced' && !root.classList.contains('theming') &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function gate(e) {
    var t = e.viewTransition;
    if (!t) return;
    if (!allowMotion()) { t.skipTransition(); return; }
    if (e.type !== 'pagereveal') return;
    // The client-only lab may hydrate after the new-page screenshot. In that
    // case let the live pill perform the same short entry once, after the swap.
    var captured = false;
    t.ready.then(function () {
      captured = document.getAnimations().some(function (a) {
        return a.animationName === 'dblock-dock-restore';
      });
    }, function () {});
    function finish() {
      if (!captured && allowMotion()) root.classList.add('dblock-dock-late');
    }
    t.finished.then(finish, finish);
  }
  addEventListener('pageswap', gate);
  addEventListener('pagereveal', gate);
  addEventListener('pageshow', function (e) {
    if (e.persisted) root.classList.remove('dblock-dock-late');
  });
})();
