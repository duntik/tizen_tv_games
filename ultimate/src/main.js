/* «Крестики-нолики Ultimate» / Ultimate Tic-Tac-Toe — start-up: hub address (?hub=http://host:port overrides it for
   testing), settings, the first screen. */
(function () {
  'use strict';
  TV.init({ id: 'ultimate', title: L('Крестики-нолики Ultimate', 'Ultimate Tic-Tac-Toe') });
  Gfx.init({ game: 'ultimate', version: Ut.VERSION });
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  Ut.loadCfg();
  TV.go('home');
})();
