/* «Морской бой» / Battleship — start-up: hub address (?hub=http://host:port overrides it for testing), settings, the first screen. */
(function () {
  'use strict';
  TV.init({ id: 'battleship', title: L('Морской бой', 'Battleship') });
  Gfx.init({ game: 'battleship', version: '1.2.0' });
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  Bs.loadCfg();
  TV.go('home');
})();
