/* Language shim (EN / RU). Loaded right after tvkit.js. With kit 1.3 it simply forwards to TV.lang / TV.L /
   TV.setLang / TV.langButton; with an older tvkit.js it does the same job itself (localStorage['tv.lang'],
   default 'en', '?lang=ru' in the address for testing). Globals: LANG ('en' | 'ru'), L(ru, en), langButton(cls). */
(function (w) {
  'use strict';
  var K = w.TV || null;
  var lang = K && (K.lang === 'en' || K.lang === 'ru') ? K.lang : null;
  if (!lang) {
    var m = /[?&]lang=(en|ru)\b/.exec((w.location && w.location.search) || '');
    if (m) { lang = m[1]; }
    else {
      try { var s = w.localStorage.getItem('tv.lang'); lang = /ru/.test(s || '') ? 'ru' : 'en'; } catch (e) { lang = 'en'; }
    }
  }
  w.LANG = lang;
  if (K && typeof K.L === 'function') {
    w.L = function (ru, en) { return K.L(ru, en); };
  } else {
    w.L = function (ru, en) { return lang === 'en' && en !== undefined && en !== null ? en : ru; };
  }
  try { if (w.document && w.document.documentElement) { w.document.documentElement.lang = lang; } } catch (e2) { /* no DOM */ }
  function setLang(l) {
    if (K && typeof K.setLang === 'function') { K.setLang(l); return; }
    try { w.localStorage.setItem('tv.lang', l); } catch (e) { /* ignore */ }
    var href = w.location.href.replace(/([?&])lang=(en|ru)&?/, '$1').replace(/[?&]$/, '');
    w.location.replace(href);
  }
  w.setLang = setLang;
  /* the kit's own focusable language button, or an equivalent one */
  w.langButton = function (cls) {
    if (K && typeof K.langButton === 'function') { return K.langButton(cls); }
    var b = K.button(lang === 'en' ? 'Language: English' : 'Язык: Русский', function () { setLang(lang === 'en' ? 'ru' : 'en'); },
      'tv-lang-btn' + (cls ? ' ' + cls : ''), { id: 'lang' });
    return b;
  };
})(typeof window !== 'undefined' ? window : this);
