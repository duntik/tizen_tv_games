/* «Бункер» / Bunker — start-up: hub address (?hub=http://host:port overrides it for testing), settings, the first screen. */
(function () {
  'use strict';
  TV.init({ id: 'bunker', title: L('Бункер', 'Bunker') });
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  Bk.loadCfg();
  var saved = Bk.party.resumable();
  if (saved && saved.world) { Bk.world = saved.world; }
  TV.go('home');
})();
