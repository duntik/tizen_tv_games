/* «Своя игра» — start-up: first screen, hub check, content packs. */
(function (A) {
  'use strict';
  TV.go('home');
  A.hubCheck();
  A.loadPacks();
  /* debugging / test hook (read-only views of the state) */
  window.SVOYA = {
    G: function () { return A.G; },
    live: function () { return A.live; },
    sets: function () { var o = {}; for (var k in A.sets) { if (A.sets.hasOwnProperty(k)) { o[k] = { themes: A.sets[k].themes.length, finals: A.sets[k].finals.length, packages: A.sets[k].packages.length, source: A.setSource[k] }; } } return o; },
    newYear: function () { return { mode: A.nyMode(), visible: A.nyVisible(), snow: A.snowOn(), festive: A.isFestive() }; },
    hub: function () { return { state: A.hub.state, code: A.hub.code, link: A.hub.link }; },
    sent: function () { return A.sent; },
    role: function () { return A.role; },
    room: function () { return A.hub.room; },
    changed: function () { A.changed(); }
  };
})(SV);
