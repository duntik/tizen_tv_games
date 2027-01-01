/* «Тир» / Shooting Gallery — start-up: hub address (?hub=http://host:port overrides it for testing), settings, the first screen. */
(function () {
  'use strict';
  TV.init({ id: 'tir', title: L('Тир', 'Shooting Gallery') });
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  Tr.loadCfg();
  TV.go('home');
})();
