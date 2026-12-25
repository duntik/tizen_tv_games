/* «Брехня» — start-up: hub address, settings, questions (bundled at once, the hub pack when it answers). */
(function () {
  'use strict';
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  TV.init({ id: 'brekhnya', title: L('Брехня', 'Baloney') });
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  if (Party.configure) { Party.configure({ lang: LANG }); }     /* party.js 1.3 does this from TV.lang anyway */
  Brek.loadCfg();
  Brek.setData(BREK_DATA, 'bundled');
  Party.pack(Brek.PACK, BREK_DATA, function (data, source) {
    if (source !== 'bundled' && Brek.okData(data)) {
      Brek.setData(data, source);
      var cur = TV.current();
      if (cur && (cur.name === 'home' || cur.name === 'settings')) { TV.refresh(); }
    }
  }, { version: 1 });
  TV.go('home');
})();
