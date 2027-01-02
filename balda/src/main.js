/* «Балда» / Balda — start-up: hub address (?hub=http://host:port overrides it for testing), settings, the dictionary
   of the game's language (built in slices), the first screen. */
(function () {
  'use strict';
  TV.init({ id: 'balda', title: L('Балда', 'Balda') });
  Gfx.init({ game: 'balda', version: Bd.VERSION });
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  Bd.loadCfg();
  Bd.prepare(Bd.cfg.dict);
  TV.go('home');
})();
