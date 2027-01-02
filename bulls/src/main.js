/* «Быки и коровы» / Bulls and Cows — start-up: hub address (?hub=http://host:port overrides it for testing), settings,
   the first screen. */
(function () {
  'use strict';
  TV.init({ id: 'bulls', title: L('Быки и коровы', 'Bulls and Cows') });
  Gfx.init({ game: 'bulls', version: Bc.VERSION });
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  Bc.loadCfg();
  Bc.fixSeats();
  TV.go('home');
})();
