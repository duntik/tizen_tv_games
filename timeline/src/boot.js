/* Адрес хаба. На телевизоре берётся адрес по умолчанию из party.js (или localStorage.PARTY_URL).
   Для проверки на компьютере: index.html?hub=http://192.168.1.10:8787 */
(function () {
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  if (m) { window.PARTY_URL = decodeURIComponent(m[1]); }
})();
