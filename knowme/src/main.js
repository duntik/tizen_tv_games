/* «Насколько ты меня знаешь» / How Well Do You Know Me — start-up: hub address (?hub=http://host:port overrides it for
   testing), settings, the first screen. */
(function () {
  'use strict';
  TV.init({ id: 'knowme', title: L('Насколько ты меня знаешь', 'How Well Do You Know Me') });
  Gfx.init({ game: 'knowme', version: Knowme.VERSION });
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  var savedHub = TV.store.get('hub', null);
  if (m) { Party.configure({ url: decodeURIComponent(m[1]) }); }
  else if (savedHub) { Party.configure({ url: savedHub }); }
  Km.loadCfg();
  TV.go('home');
})();
