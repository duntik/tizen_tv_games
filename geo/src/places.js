/* «Гео» 1.2.0 — places and facts (cities, sights, nature, territories, Russian regions, US states, population, area,
 * currencies, languages) in the language of the TV, and the map geometry (projection, distances, windows).
 * No DOM. Depends on GEO (data-geo.js), GEO_PLACES (data-places.js), GEO_ADM (data-adm.js). ES5. */
var GeoPlaces = (function () {
  'use strict';
  var EN = typeof TV !== 'undefined' && TV.lang === 'en';
  var P = GEO_PLACES, A = GEO_ADM, PR = P.proj;

  function objs(keys, rows) {
    var out = [], i, k, o;
    for (i = 0; i < rows.length; i++) {
      o = {};
      for (k = 0; k < keys.length; k++) { if (rows[i][k] !== null) { o[keys[k]] = rows[i][k]; } }
      out.push(o);
    }
    return out;
  }
  function named(list, kind) {
    for (var i = 0; i < list.length; i++) { list[i].name = EN ? list[i].en : list[i].ru; list[i].kind = kind; }
    return list;
  }
  var cities = named(objs(P.cityKeys, P.cities), 'city');
  var sights = named(objs(P.sightKeys, P.sights), 'sight');
  var nature = named(objs(P.natureKeys, P.nature), 'nature');
  var terr = named(objs(['id', 'flag', 'ru', 'en', 'owner', 'region'], P.terr), 'terr');
  var byId = {}, i;
  for (i = 0; i < cities.length; i++) { byId['c:' + cities[i].id] = cities[i]; }
  for (i = 0; i < sights.length; i++) { byId['s:' + sights[i].id] = sights[i]; }
  for (i = 0; i < nature.length; i++) { byId['n:' + nature[i].id] = nature[i]; }
  for (i = 0; i < terr.length; i++) { byId['t:' + terr[i].id] = terr[i]; }

  /* ---------------------------------------------------------------- Russian regions and US states */
  var SETS = {};
  (function () {
    var k, s, j, it;
    for (k in A.sets) {
      if (!Object.prototype.hasOwnProperty.call(A.sets, k)) { continue; }
      s = A.sets[k];
      s.key = k; s.byId = {}; s.order = [];
      for (j = 0; j < s.items.length; j++) {
        it = s.items[j];
        it.set = k;
        it.title = EN ? it.name_en : it.name;
        it.cap = it.centre ? (EN ? it.centre_en : it.centre) : null;
        s.byId[it.id] = it; s.order.push(it.id);
      }
      s.pathOf = {};
      for (j = 0; j < s.paths.length; j++) { if (s.paths[j][0]) { s.pathOf[s.paths[j][0]] = s.paths[j][1]; } }
      SETS[k] = s;
    }
  })();
  /* the game's regions Russia / USA use the sets ru / us */
  var REGION_SET = { russia: 'ru', usa: 'us' };
  function setOf(region) { return SETS[REGION_SET[region]] || null; }
  function adm(id) {
    var s = id && id.indexOf('US-') === 0 ? SETS.us : SETS.ru;
    return s ? (s.byId[id] || null) : null;
  }

  /* ---------------------------------------------------------------- facts */
  function lower(s) { return s; }
  function factsOf(iso) {
    var f = P.facts[iso], out, j, c;
    if (!f) { return null; }
    out = { pop: f.pop, area: f.area, areaOk: f.area >= P.areaMin, sub: P.sub[f.sub] ? P.sub[f.sub][EN ? 1 : 0] : '', cur: [], curAll: [], lang: [], langAll: [] };
    for (j = 0; j < f.cur.length; j++) {
      c = f.cur[j];
      if (c === '-' || !P.cur[c]) { continue; }
      out.curAll.push(c);
      if (f.cur[0] !== '-') { out.cur.push(c); }
    }
    for (j = 0; j < f.lang.length; j++) {
      c = f.lang[j];
      if (c === '-' || !P.lang[c]) { continue; }
      out.langAll.push(c);
      if (f.lang[0] !== '-') { out.lang.push(c); }
    }
    return out;
  }
  function curName(code) { return P.cur[code] ? P.cur[code][EN ? 1 : 0] : ''; }
  function langName(code) { return P.lang[code] ? P.lang[code][EN ? 1 : 0] : ''; }

  /* ---------------------------------------------------------------- numbers for people */
  var NBSP = '\u00a0';
  function sig2(n) { if (n <= 0) { return 0; } var p = Math.pow(10, Math.floor(Math.log(n) / Math.LN10) - 1); return Math.round(n / p) * p; }
  function dec(x) { var s = String(Math.round(x * 10) / 10); return EN ? s : s.replace('.', ','); }
  function people(n) {
    n = sig2(n);
    if (n >= 1e9) { return '≈' + NBSP + dec(n / 1e9) + NBSP + (EN ? 'billion' : 'млрд'); }
    if (n >= 1e6) { return '≈' + NBSP + dec(n / 1e6) + NBSP + (EN ? 'million' : 'млн'); }
    if (n >= 1e3) { return '≈' + NBSP + dec(n / 1e3) + NBSP + (EN ? 'thousand' : 'тыс.'); }
    return '≈' + NBSP + n;
  }
  function area(n) {
    n = sig2(n);
    var u = NBSP + (EN ? 'km²' : 'км²');
    if (n >= 1e6) { return '≈' + NBSP + dec(n / 1e6) + NBSP + (EN ? 'million' : 'млн') + u; }
    if (n >= 1e3) { return '≈' + NBSP + dec(n / 1e3) + NBSP + (EN ? 'thousand' : 'тыс.') + u; }
    return '≈' + NBSP + n + u;
  }
  function km(n) {
    var r = n < 10 ? Math.round(n * 10) / 10 : Math.round(n);
    var s = String(r), out = '';
    while (s.length > 3) { out = NBSP + s.slice(-3) + out; s = s.slice(0, -3); }
    return (EN ? (s + out).replace(/\u00a0/g, ',') : (s + out).replace('.', ',')) + NBSP + (EN ? 'km' : 'км');
  }

  /* ---------------------------------------------------------------- map geometry (Miller, as tools/build_geo.js) */
  function project(lon, lat) {
    var l = lon + PR.rot;
    while (l < -180) { l += 360; }
    while (l >= 180) { l -= 360; }
    var p = lat * Math.PI / 180;
    return [PR.tx + PR.k * l * Math.PI / 180, PR.ty - PR.k * 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * p))];
  }
  function unproject(x, y) {
    var l = (x - PR.tx) / PR.k * 180 / Math.PI - PR.rot, yr = (PR.ty - y) / PR.k / 1.25;
    var lat = (Math.atan(Math.exp(yr)) - Math.PI / 4) / 0.4 * 180 / Math.PI;
    while (l < -180) { l += 360; }
    while (l >= 180) { l -= 360; }
    return [l, lat];
  }
  /* great-circle distance, km */
  function dist(lat1, lon1, lat2, lon2) {
    var R = 6371.0088, f1 = lat1 * Math.PI / 180, f2 = lat2 * Math.PI / 180, df = f2 - f1, dl = (lon2 - lon1) * Math.PI / 180;
    var h = Math.sin(df / 2) * Math.sin(df / 2) + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  /* the windows of the pin mode (map units): world regions from the map data, Russia and USA from the admin data */
  var WINDOWS = {
    world: GEO.windows.world, europe: GEO.windows.europe, asia: GEO.windows.asia, africa: GEO.windows.africa,
    america: [6, 113, 772, 994], oceania: GEO.windows.oceania, russia: SETS.ru.window, usa: SETS.us.window
  };
  /* how far off a pin may be for a good score, km: 1000 points at the spot, about 370 at this distance */
  var PIN_SCALE = { world: 1500, europe: 320, asia: 900, africa: 800, america: 900, oceania: 700, russia: 650, usa: 320 };
  function pinPoints(d, region) {
    var s = PIN_SCALE[region] || 1500;
    if (d <= s / 40) { return 1000; }
    return Math.max(0, Math.round(1000 * Math.exp(-d / s)));
  }
  function inWindow(p, w, pad) { pad = pad || 0; return p[0] >= w[0] + pad && p[0] <= w[2] - pad && p[1] >= w[1] + pad && p[1] <= w[3] - pad; }

  return {
    EN: EN, cities: cities, sights: sights, nature: nature, terr: terr, SETS: SETS, REGION_SET: REGION_SET,
    get: function (key) { return byId[key] || null; }, city: function (id) { return byId['c:' + id] || null; },
    sight: function (id) { return byId['s:' + id] || null; }, feature: function (id) { return byId['n:' + id] || null; },
    territory: function (id) { return byId['t:' + id] || null; },
    setOf: setOf, adm: adm, facts: factsOf, curName: curName, langName: langName, lower: lower,
    people: people, area: area, km: km, project: project, unproject: unproject, dist: dist,
    WINDOWS: WINDOWS, PIN_SCALE: PIN_SCALE, pinPoints: pinPoints, inWindow: inWindow
  };
})();
