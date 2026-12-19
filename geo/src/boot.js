/* Hub address for development and tests: index.html?hub=http://192.168.1.10:8787
 * Without the parameter party.js uses localStorage.PARTY_URL, then its built-in default. */
(function () {
  var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
  if (m) { try { window.PARTY_URL = decodeURIComponent(m[1]); } catch (e) {} }
})();
