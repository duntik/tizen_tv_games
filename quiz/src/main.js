/* «Квиз» — start-up. */
(function () {
  'use strict';
  /* the hub address: ?hub=http://host:port (testing), else the saved setting, else party.js default */
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  TV.init({ id: 'quiz', title: Quiz.TITLE });
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  Quiz.loadCfg();
  Quiz.loadData(function () {
    /* the pack may arrive a moment after the home screen: refresh its counters */
    var cur = TV.current();
    if (cur && cur.name === 'home') { TV.refresh(); }
  });
  TV.go('home');
})();
