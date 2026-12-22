/* «Кодовые имена» — start-up: hub address, settings, word lists (bundled at once, the hub pack when it answers). */
(function () {
  'use strict';
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  TV.init({ id: 'codenames', title: 'Кодовые имена' });
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  CN.store = TV.store;
  CN.loadCfg();
  CN.setData(CN_WORDS, 'bundled');
  Party.pack(CN.PACK, CN_WORDS, function (data, source) {
    if (source !== 'bundled' && CN.okData(data)) {
      CN.setData(data, source);
      var cur = TV.current();
      if (cur && (cur.name === 'home' || cur.name === 'settings')) { TV.refresh(); }
    }
  }, { version: 1 });
  TV.go('home');
})();
