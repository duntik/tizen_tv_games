/* Start: show the home screen at once with the bundled data, then ask the hub for fresh data. */
(function () {
  TV.go('home');
  GeoUI.loadPack();
})();
