/* «Шпион» — start-up: hub address, settings, locations (bundled at once, the hub pack when it answers). */
(function () {
  'use strict';
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  TV.init({ id: 'spy', title: TV.L('Шпион', 'Spy') });
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  Spy.loadCfg();
  Spy.setData(Spy.forLang(SPY_DATA), 'bundled');
  Party.configure({ lang: TV.lang });
  Party.pack(Spy.PACK, SPY_DATA, function (data, source) {
    data = Spy.forLang(data);
    if (source !== 'bundled' && Spy.okData(data)) {
      Spy.setData(data, source);
      var cur = TV.current();
      if (cur && (cur.name === 'home' || cur.name === 'settings')) { TV.refresh(); }
    }
  }, { version: 1 });
  TV.go('home');
})();
