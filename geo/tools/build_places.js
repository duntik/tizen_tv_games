#!/usr/bin/env node
/* Build-time script (1.2.0): places, facts, Russian regions and US states for «Гео».
 *   sh tools/fetch_data.sh && node tools/build_places.js      (needs `npm install` in tools/ and a built src/data-geo.js)
 * Reads:  src/data-geo.js + src/data-countries.js (made by build_geo.js), tools/tables/*.txt (hand-checked tables),
 *         tools/cache/*.geojson (Natural Earth 5.1, public domain), npm countries-list (MIT, only through the
 *         committed tables/facts.txt), CLDR (Unicode licence) for the names of languages.
 * Writes: src/data-places.js   cities, sights, nature, territories, facts (population, area, currency, languages)
 *         src/data-adm.js      Russian regions and US states: map paths, outlines, neighbours, centres/capitals
 *         ../party/phone/map-world.js   the light world map of the phone's `map` view (land, borders, regions)
 *         src/flags/*.svg      flags of the territories (flag-icons, MIT) that are not already there
 * Stops with an error when a check fails: a place outside its country, a centre outside its region, a name missing… */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var d3 = require('d3-geo'), topo = require('topojson-client'), topoS = require('topojson-server'), simp = require('topojson-simplify');
var isoLib = require('i18n-iso-countries');

var ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'src'), CACHE = path.join(__dirname, 'cache'), TAB = path.join(__dirname, 'tables');
var PHONE = path.join(ROOT, '..', 'party', 'phone');
var problems = [];
function fail(msg) { problems.push(msg); }
function load(name) {
  var f = path.join(CACHE, name + '.geojson');
  if (!fs.existsSync(f)) { throw new Error('missing ' + f + ' — run tools/fetch_data.sh first'); }
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}
function table(name) {
  return fs.readFileSync(path.join(TAB, name), 'utf8').split('\n').map(function (l) { return l.replace(/\s+#.*$/, ''); })
    .filter(function (l) { return l.trim() && l[0] !== '#'; }).map(function (l) { return l.split('|').map(function (s) { return s.trim(); }); });
}
var ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(SRC, 'data-geo.js'), 'utf8') + fs.readFileSync(path.join(SRC, 'data-countries.js'), 'utf8') +
  ';this.GEO=GEO;this.GC=GEO_COUNTRIES;', ctx);
var GEO = ctx.GEO, COUNTRIES = ctx.GC.items, BY = {};
COUNTRIES.forEach(function (c) { BY[c.iso] = c; });

/* ---------------------------------------------------------------- the map projection (same as build_geo.js) */
var MAPW = 2000, ROT = -11;
function millerRaw(l, p) { return [l, 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * p))]; }
var miller = d3.geoProjection(millerRaw).rotate([ROT, 0]).scale(MAPW / (2 * Math.PI)).translate([MAPW / 2, 0]).precision(0.05);
var yTop = miller([-ROT, 84])[1];
miller.translate([MAPW / 2, -yTop]);
var MAPH = Math.round(miller([-ROT, -58])[1]);
miller.clipExtent([[0, 0], [MAPW, MAPH]]);
var PROJ = { k: MAPW / (2 * Math.PI), tx: MAPW / 2, ty: -yTop, rot: ROT };
/* the same formula the game uses (GeoCore.project): must agree with d3 */
function project(lon, lat) {
  var l = lon + PROJ.rot; while (l < -180) { l += 360; } while (l >= 180) { l -= 360; }
  var p = lat * Math.PI / 180;
  return [PROJ.tx + PROJ.k * l * Math.PI / 180, PROJ.ty - PROJ.k * 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * p))];
}
[[2.35, 48.85], [-74, 40.7], [151.2, -33.9], [37.6, 55.75], [-168.5, 65.6], [179.5, 64]].forEach(function (ll) {
  var a = miller(ll), b = project(ll[0], ll[1]);
  if (Math.abs(a[0] - b[0]) > 0.01 || Math.abs(a[1] - b[1]) > 0.01) { throw new Error('projection mismatch at ' + ll + ': ' + a + ' vs ' + b); }
});
if (MAPH !== GEO.h) { throw new Error('map height ' + MAPH + ' != GEO.h ' + GEO.h); }
function r1(v) { return Math.round(v * 10) / 10; }
function r4(v) { return Math.round(v * 1e4) / 1e4; }

/* compact SVG path writer (same as build_geo.js) */
function pathOf(geo, proj, digits, minRing) {
  var out = [], ring = null, mul = Math.pow(10, digits), rings = [], inPoly = false;
  function q(v) { return Math.round(v * mul) / mul; }
  d3.geoStream(geo, proj.stream({
    point: function (x, y) { if (ring) { ring.push([q(x), q(y)]); } },
    lineStart: function () { ring = []; },
    lineEnd: function () { if (ring && ring.length > 1) { rings.push({ pts: ring, closed: inPoly }); } ring = null; },
    polygonStart: function () { inPoly = true; }, polygonEnd: function () { inPoly = false; }, sphere: function () {}
  }));
  rings.forEach(function (rg) {
    var p = rg.pts, a = 0, i, n = p.length;
    if (rg.closed) {
      for (i = 0; i < n; i++) { var p1 = p[i], p2 = p[(i + 1) % n]; a += p1[0] * p2[1] - p2[0] * p1[1]; }
      if (Math.abs(a) / 2 < minRing) { return; }
    }
    var s = 'M' + p[0][0] + ',' + p[0][1], px = p[0][0], py = p[0][1], first = true;
    for (i = 1; i < n; i++) {
      var dx = q(p[i][0] - px), dy = q(p[i][1] - py);
      if (dx === 0 && dy === 0) { continue; }
      s += (first ? 'l' : (dx < 0 ? '' : ' ')) + dx + (dy < 0 ? '' : ',') + dy; first = false;
      px = q(px + dx); py = q(py + dy);
    }
    if (!first) { out.push(s + (rg.closed ? 'z' : '')); }
  });
  return out.join('');
}

/* ---------------------------------------------------------------- world countries (the map's own data) */
var world = require('world-atlas/countries-50m.json');
var wFeats = topo.feature(world, world.objects.countries).features;
var wIso = wFeats.map(function (f) { return f.id ? isoLib.numericToAlpha2(f.id) : null; });
(function () {
  var best = {};
  wFeats.forEach(function (f, i) { var a = wIso[i]; if (!a) { return; } var ar = d3.geoArea(f); if (!best[a] || ar > best[a][1]) { best[a] = [i, ar]; } });
  wFeats.forEach(function (f, i) { var a = wIso[i]; if (a && best[a][0] !== i) { wIso[i] = null; } });
})();
var featOf = {};
wFeats.forEach(function (f, i) { if (wIso[i]) { featOf[wIso[i]] = f; } });
function kmTo(f, ll) {            /* 0 inside, else ~ distance in km to the nearest vertex */
  if (d3.geoContains(f, ll)) { return 0; }
  var best = 1e9;
  (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).forEach(function (poly) {
    poly[0].forEach(function (p) { var d = d3.geoDistance(p, ll) * 6371; if (d < best) { best = d; } });
  });
  return best;
}
function whoHas(ll) { for (var k in featOf) { if (d3.geoContains(featOf[k], ll)) { return k; } } return null; }

/* ---------------------------------------------------------------- Natural Earth: countries (population, subregion) */
var ne0 = load('ne_50m_admin_0_countries').features.map(function (f) { return f.properties; });
var SUB = {
  'Eastern Europe': ['Восточная Европа', 'Eastern Europe'], 'Northern Europe': ['Северная Европа', 'Northern Europe'],
  'Southern Europe': ['Южная Европа', 'Southern Europe'], 'Western Europe': ['Западная Европа', 'Western Europe'],
  'Eastern Asia': ['Восточная Азия', 'East Asia'], 'South-Eastern Asia': ['Юго-Восточная Азия', 'Southeast Asia'],
  'Southern Asia': ['Южная Азия', 'South Asia'], 'Western Asia': ['Западная Азия', 'Western Asia'], 'Central Asia': ['Центральная Азия', 'Central Asia'],
  'Northern Africa': ['Северная Африка', 'North Africa'], 'Western Africa': ['Западная Африка', 'West Africa'],
  'Eastern Africa': ['Восточная Африка', 'East Africa'], 'Middle Africa': ['Центральная Африка', 'Central Africa'],
  'Southern Africa': ['Южная Африка', 'Southern Africa'], 'Northern America': ['Северная Америка', 'North America'],
  'Central America': ['Центральная Америка', 'Central America'], 'Caribbean': ['Карибы', 'the Caribbean'],
  'South America': ['Южная Америка', 'South America'], 'Australia and New Zealand': ['Австралия и Новая Зеландия', 'Australia and New Zealand'],
  'Melanesia': ['Меланезия', 'Melanesia'], 'Micronesia': ['Микронезия', 'Micronesia'], 'Polynesia': ['Полинезия', 'Polynesia']
};
var SUB_FIX = { MV: 'Southern Asia', MU: 'Eastern Africa', SC: 'Eastern Africa', KM: 'Eastern Africa', CV: 'Western Africa', ST: 'Middle Africa' };
var facts = {};
COUNTRIES.forEach(function (c) {
  var p = ne0.filter(function (x) { return x.ISO_A2_EH === c.iso; }).sort(function (a, b) { return (b.POP_EST || 0) - (a.POP_EST || 0); })[0];
  var sub = SUB_FIX[c.iso] || (p && p.SUBREGION);
  if (!p) { fail('no Natural Earth admin-0 record for ' + c.iso); return; }
  if (!SUB[sub]) { fail('unknown subregion ' + sub + ' for ' + c.iso); }
  var area = GEO.info[c.iso] ? GEO.info[c.iso].km2 : 0;
  facts[c.iso] = { pop: Math.round(p.POP_EST), py: p.POP_YEAR, area: area, sub: sub };
  /* the hand-typed populations of countries.src.txt and Natural Earth must roughly agree */
  var ratio = c.population / Math.max(1, p.POP_EST);
  if (c.iso === 'SO') {                 /* Natural Earth counts Somaliland apart */
    ne0.forEach(function (x) { if (x.NAME === 'Somaliland') { facts.SO.pop += Math.round(x.POP_EST); } });
    ratio = c.population / facts.SO.pop;
  }
  if (c.population > 200000 && (ratio < 0.6 || ratio > 1.6)) { fail('population of ' + c.iso + ': table ' + c.population + ' vs NE ' + p.POP_EST); }
});
/* areas of microstates and small islands are too rough in the 1:50m data: not used for "bigger / smaller" */
var AREA_OK_MIN = 2500;

/* currencies and languages */
var CUR = {}; table('currencies.txt').forEach(function (r) { CUR[r[0]] = [r[1], r[2]]; });
var LANG_RU = require('cldr-localenames-modern/main/ru/languages.json').main.ru.localeDisplayNames.languages;
var LANG_EN = require('cldr-localenames-modern/main/en/languages.json').main.en.localeDisplayNames.languages;
var LANG_FIX = { bn: [null, 'Bengali'], st: ['сесото', 'Sesotho'], ny: ['чичева', 'Chichewa'], ss: [null, 'Swazi'], dv: [null, 'Dhivehi'],
  rn: ['кирунди', 'Kirundi'], ht: ['гаитянский креольский', 'Haitian Creole'], fj: ['фиджийский', 'Fijian'], na: ['науруанский', 'Nauruan'],
  tn: ['тсвана', 'Setswana'], ff: ['фула', 'Fula'], kg: ['киконго', 'Kikongo'] };
var LANG = {};
table('facts.txt').forEach(function (r) {
  var iso = r[0], f = facts[iso];
  if (!f) { fail('facts.txt: unknown country ' + iso); return; }
  f.cur = r[1].split(','); f.lang = r[2].split(',');
  f.cur.forEach(function (k) { if (k !== '-' && !CUR[k] && f.cur[0] !== '-') { fail('currency ' + k + ' of ' + iso + ' has no name'); } });
  f.lang.forEach(function (k) {
    if (k === '-') { return; }
    var ru = (LANG_FIX[k] && LANG_FIX[k][0]) || LANG_RU[k], en = (LANG_FIX[k] && LANG_FIX[k][1]) || LANG_EN[k];
    if (!ru || !en) { fail('language ' + k + ' has no name'); return; }
    LANG[k] = [ru, en];
  });
});
COUNTRIES.forEach(function (c) { if (facts[c.iso] && !facts[c.iso].cur) { fail('facts.txt: no row for ' + c.iso); } });

/* ---------------------------------------------------------------- Natural Earth: populated places */
var places = load('ne_10m_populated_places').features.map(function (f) { return f.properties; });
function fold(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/g, '');
}
var placeIdx = {};
places.forEach(function (p) {
  var iso = p.ISO_A2 === '-99' || !p.ISO_A2 ? null : p.ISO_A2;
  if (p.ADM0_A3 === 'FRA') { iso = 'FR'; } if (p.ADM0_A3 === 'NOR') { iso = 'NO'; }
  if (!iso) { return; }
  (placeIdx[iso] || (placeIdx[iso] = [])).push(p);
});
function names(p) {
  var out = [p.NAME_EN, p.NAME, p.NAMEASCII, p.LS_NAME, p.NAMEPAR, p.MEGANAME].concat(String(p.NAMEALT || '').split('|'));
  return out.filter(Boolean).map(fold);
}
function findPlace(iso, name, pred) {
  var n = fold(name), list = (placeIdx[iso] || []).filter(function (p) { return names(p).indexOf(n) >= 0 && (!pred || pred(p)); });
  list.sort(function (a, b) { return (b.POP_MAX || 0) - (a.POP_MAX || 0); });
  return list[0] || null;
}

/* capitals: position from Natural Earth, names from the game's own table */
var CAP_FIX = { /* capitals Natural Earth has under another name or not at all: [lat, lon], checked on a map */
  PW: [7.5006, 134.6243], KI: [1.3290, 172.9790], NR: [-0.5467, 166.9211], TV: [-8.5211, 179.1983], FM: [6.9248, 158.1610],
  MH: [7.0897, 171.3803], LU: [49.6116, 6.1319], AG: [17.1274, -61.8468], BI: [-3.4264, 29.9306], LK: [6.9271, 79.8612], CI: [6.8276, -5.2893], MM: [19.7633, 96.0785], KZ: [51.1694, 71.4491],
  BJ: [6.4969, 2.6289], TZ: [-6.1630, 35.7516], SZ: [-26.3054, 31.1367], BO: [-19.0196, -65.2619], ZA: [-25.7479, 28.2293], NL: [52.3676, 4.9041]
};
var caps = {};
COUNTRIES.forEach(function (c) {
  if (!c.capital_en) { return; }
  var p = CAP_FIX[c.iso] ? null : (findPlace(c.iso, c.capital_en, function (x) { return /Admin-0/.test(x.FEATURECLA); }) || findPlace(c.iso, c.capital_en));
  var ll = CAP_FIX[c.iso] || (p ? [p.LATITUDE, p.LONGITUDE] : null);
  if (!ll) { fail('capital of ' + c.iso + ' (' + c.capital_en + ') not found in Natural Earth'); return; }
  var km = featOf[c.iso] ? kmTo(featOf[c.iso], [ll[1], ll[0]]) : 0;
  if (km > 25) { fail('capital of ' + c.iso + ' is ' + Math.round(km) + ' km outside the country'); }
  caps[c.iso] = [r4(ll[0]), r4(ll[1]), p ? Math.round((p.POP_MAX || 0) / 1000) : 0];
});

/* ---------------------------------------------------------------- Russian regions and US states */
var ne1 = load('ne_10m_admin_1_states_provinces').features.filter(function (f) { return f.properties.adm0_a3 === 'RUS' || f.properties.adm0_a3 === 'USA'; });
var ADM = { ru: [], us: [] }, admFeat = {};
table('ru_regions.txt').forEach(function (r) {
  var f = r[1][0] === '*' ? ne1.filter(function (x) { return x.properties.adm0_a3 === 'RUS' && x.properties.name_ru === r[1].slice(1); }) :
    ne1.filter(function (x) { return x.properties.iso_3166_2 === r[1]; });
  if (f.length !== 1) { fail('region ' + r[0] + ': ' + f.length + ' Natural Earth features'); return; }
  admFeat[r[0]] = f[0];
  ADM.ru.push({ id: r[0], name: r[2], name_en: r[3], centre: r[4] === '-' ? null : r[4], centre_en: r[5] === '-' ? null : r[5], tier: +r[6] });
});
table('us_states.txt').forEach(function (r) {
  var f = ne1.filter(function (x) { return x.properties.adm0_a3 === 'USA' && x.properties.postal === r[0]; });
  if (f.length !== 1) { fail('state ' + r[0] + ': ' + f.length + ' Natural Earth features'); return; }
  admFeat['US-' + r[0]] = f[0];
  if (f[0].properties.name_ru !== r[1]) { console.log('note: state ' + r[0] + ' Natural Earth says ' + f[0].properties.name_ru + ', table ' + r[1]); }
  ADM.us.push({ id: 'US-' + r[0], name: r[1], name_en: r[2], centre: r[3], centre_en: r[4], tier: +r[5] });
});
var unusedRu = ne1.filter(function (f) { return f.properties.adm0_a3 === 'RUS' && Object.keys(admFeat).every(function (k) { return admFeat[k] !== f; }); });
unusedRu.forEach(function (f) { var a = d3.geoArea(f) * 6371 * 6371; if (a > 50) { fail('unused Russian feature ' + f.properties.iso_3166_2 + ' of ' + Math.round(a) + ' km²'); } });
var dc = ne1.filter(function (f) { return f.properties.postal === 'DC'; })[0];

/* centres / capitals: Natural Earth position, must be inside the region */
function centreOf(set, it) {
  var iso = set === 'ru' ? 'RU' : 'US', f = admFeat[it.id], p = null, cand;
  if (!it.centre_en) { return null; }
  cand = (placeIdx[iso] || []).concat(placeIdx.UA || []).filter(function (x) {
    return names(x).indexOf(fold(it.centre_en)) >= 0 || fold(x.NAME_RU) === fold(it.centre);
  }).sort(function (a, b) { return (b.POP_MAX || 0) - (a.POP_MAX || 0); });
  for (var i = 0; i < cand.length && !p; i++) { if (d3.geoContains(f, [cand[i].LONGITUDE, cand[i].LATITUDE])) { p = cand[i]; } }
  /* a centre on the region's edge (Abakan on the Yenisei) */
  for (i = 0; i < cand.length && !p; i++) { if (kmTo(f, [cand[i].LONGITUDE, cand[i].LATITUDE]) < 8) { p = cand[i]; } }
  if (!p && CENTRE_FIX[it.id]) { return CENTRE_FIX[it.id]; }
  if (!p) { fail(set + ' ' + it.id + ': centre ' + it.centre_en + ' not found inside the region'); return null; }
  return [r4(p.LATITUDE), r4(p.LONGITUDE), Math.round((p.POP_MAX || 0) / 1000)];
}
/* centres Natural Earth does not have: [lat, lon, population in thousands] */
var CENTRE_FIX = { 'RU-IN': [43.1710, 44.8110, 15] };
/* the federal cities have no centre question, but a position for the map */
var CITY_POS = { 'RU-MOW': 'Moscow', 'RU-SPE': 'Saint Petersburg', 'RU-SEV': 'Sevastopol' };

/* polygons / kept parts (as build_geo.js) */
function polys(f) {
  var list = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  return list.map(function (c) { var g = { type: 'Polygon', coordinates: c }; return { g: g, area: d3.geoArea(g), cen: d3.geoCentroid(g), pts: c[0] }; })
    .sort(function (a, b) { return b.area - a.area; });
}
function gap(a, b) {
  var best = 9, sa = Math.max(1, Math.floor(a.pts.length / 60)), sb = Math.max(1, Math.floor(b.pts.length / 60));
  for (var i = 0; i < a.pts.length; i += sa) { for (var j = 0; j < b.pts.length; j += sb) { var d = d3.geoDistance(a.pts[i], b.pts[j]); if (d < best) { best = d; } } }
  return best * 180 / Math.PI;
}
function keptParts(f, maxGap) {
  var ps = polys(f), kept = [ps[0]], rest = ps.slice(1), grew = true;
  rest = rest.filter(function (p) { if (p.area >= 0.1 * ps[0].area) { kept.push(p); return false; } return true; });
  while (grew) {
    grew = false;
    for (var i = rest.length - 1; i >= 0; i--) {
      for (var k = 0; k < kept.length; k++) { if (gap(rest[i], kept[k]) <= maxGap) { kept.push(rest[i]); rest.splice(i, 1); grew = true; break; } }
    }
  }
  return kept;
}
function dp(points, tol) {
  var n = points.length; if (n < 5) { return points; }
  var keep = new Array(n).fill(false); keep[0] = keep[n - 1] = true;
  var stack = [[0, n - 1]];
  while (stack.length) {
    var s = stack.pop(), a = points[s[0]], b = points[s[1]], md = 0, mi = -1;
    var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy) || 1e-9;
    for (var i = s[0] + 1; i < s[1]; i++) {
      var d = (dx === 0 && dy === 0) ? Math.sqrt(Math.pow(points[i][0] - a[0], 2) + Math.pow(points[i][1] - a[1], 2))
        : Math.abs(dy * points[i][0] - dx * points[i][1] + b[0] * a[1] - b[1] * a[0]) / len;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol && mi > 0) { keep[mi] = true; stack.push([s[0], mi], [mi, s[1]]); }
  }
  return points.filter(function (_, i) { return keep[i]; });
}
function silhouette(geo) {
  var cen = d3.geoCentroid(geo);
  var proj = d3.geoAzimuthalEqualArea().rotate([-cen[0], -cen[1]]).precision(0.05);
  proj.fitExtent([[0, 0], [1000, 1000]], geo);
  var b = d3.geoPath(proj).bounds(geo);
  var w = Math.round(b[1][0] - b[0][0]), h = Math.round(b[1][1] - b[0][1]);
  var tr = proj.translate(); proj.translate([tr[0] - b[0][0], tr[1] - b[0][1]]);
  var parts = [];
  geo.coordinates.forEach(function (poly) {
    var ring = poly[0].map(function (ll) { return proj(ll); }), area = 0, k;
    for (k = 0; k < ring.length - 1; k++) { area += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1]; }
    if (Math.abs(area) / 2 < 30) { return; }
    var s = dp(ring, 1.4).map(function (pt) { return [Math.round(pt[0]), Math.round(pt[1])]; });
    if (s.length < 4) { return; }
    var str = 'M' + s[0][0] + ',' + s[0][1], px = s[0][0], py = s[0][1], first = true;
    for (k = 1; k < s.length - 1; k++) {
      var dx = s[k][0] - px, dy = s[k][1] - py; if (!dx && !dy) { continue; }
      str += (first ? 'l' : (dx < 0 ? '' : ' ')) + dx + (dy < 0 ? '' : ',') + dy; first = false; px = s[k][0]; py = s[k][1];
    }
    parts.push(str + 'z');
  });
  return [w, h, parts.join('')];
}

/* one topology for both sets: shared borders, neighbours, simplification */
var admIds = Object.keys(admFeat).concat(['US-DC']);
admFeat['US-DC'] = dc;
var fc = { type: 'FeatureCollection', features: admIds.map(function (id) { var f = admFeat[id]; return { type: 'Feature', id: id, properties: {}, geometry: f.geometry }; }) };
var admTopo = topoS.topology({ adm: fc }, 1e6);
var admNb = topo.neighbors(admTopo.objects.adm.geometries);
var admPre = simp.presimplify(admTopo);
function admSimple(q) { var t = simp.simplify(admPre, simp.quantile(admPre, q)); return topo.feature(t, t.objects.adm).features; }
var admTv = admSimple(0.08);       /* quantile = the share of points kept */
var ADM_OUT = { v: 1, sets: {} };
['ru', 'us'].forEach(function (set) {
  var items = ADM[set], paths = [], shapes = {}, info = {};
  items.forEach(function (it) {
    var i = admIds.indexOf(it.id), f = admFeat[it.id], fTv = admTv[i];
    var d = pathOf(fTv, miller, 1, 0.3);
    if (!d) { fail('no map path for ' + it.id); }
    paths.push([it.id, d]);
    var kp = keptParts(f, set === 'us' ? 1.2 : 2.5), geo = { type: 'MultiPolygon', coordinates: kp.map(function (p) { return p.g.coordinates; }) };
    var cen = d3.geoCentroid(geo), b = d3.geoPath(miller).bounds(geo), pc = miller(cen);
    var km2 = d3.geoArea(f) * 6371 * 6371;
    info[it.id] = { c: [r1(pc[0]), r1(pc[1])], ll: [r4(cen[0]), r4(cen[1])], bb: [r1(b[0][0]), r1(b[0][1]), r1(b[1][0]), r1(b[1][1])], km2: Math.round(km2),
      a: Math.round(d3.geoPath(miller).area(f) * 10) / 10,
      nb: admNb[i].map(function (j) { return admIds[j]; }).filter(function (x) { return x !== 'US-DC' && x !== it.id; }) };
    if (km2 > 1500 || set === 'us') { shapes[it.id] = silhouette(geo); }
    var cp = centreOf(set, it);
    if (!cp && CITY_POS[it.id]) { var pp = findPlace(it.id === 'RU-SEV' ? 'UA' : 'RU', CITY_POS[it.id]) || findPlace('RU', CITY_POS[it.id]); if (pp) { cp = [r4(pp.LATITUDE), r4(pp.LONGITUDE), Math.round(pp.POP_MAX / 1000)]; } }
    if (!cp && (it.centre || CITY_POS[it.id])) { fail('no position for the centre of ' + it.id); }
    it.pos = cp;
  });
  /* the nearest others, by centroid (for wrong answers at "hard") */
  items.forEach(function (it) {
    var me = info[it.id];
    me.near = items.filter(function (o) { return o.id !== it.id && me.nb.indexOf(o.id) < 0; })
      .map(function (o) { return [o.id, d3.geoDistance(me.ll, info[o.id].ll)]; }).sort(function (a, b) { return a[1] - b[1]; })
      .slice(0, Math.max(3, 8 - me.nb.length)).map(function (x) { return x[0]; });
  });
  if (set === 'us') { paths.push(['', pathOf(admTv[admIds.indexOf('US-DC')], miller, 1, 0.01)]); }
  ADM_OUT.sets[set] = { items: items.map(function (it) {
    var o = { id: it.id, name: it.name, name_en: it.name_en, tier: it.tier };
    if (it.centre) { o.centre = it.centre; o.centre_en = it.centre_en; }
    if (it.pos) { o.pos = it.pos; }
    return o;
  }), info: info, paths: paths, shapes: shapes };
});
/* windows: the part of the map the set is shown in (map units) */
function win(lon0, lat0, lon1, lat1) { var a = project(lon0, lat0), b = project(lon1, lat1); return [Math.round(a[0]), Math.round(a[1]), Math.round(b[0]), Math.round(b[1])]; }
ADM_OUT.sets.ru.window = win(19, 78, 179.9, 40); ADM_OUT.sets.ru.window[2] = MAPW;
ADM_OUT.sets.us.window = win(-126, 50.5, -65.5, 23.5);
ADM_OUT.sets.ru.wide = ADM_OUT.sets.ru.window;
/* Alaska and Hawaii do not fit in the USA window: no map or pin question for them (they keep outline and capital) */
ADM_OUT.sets.us.items.forEach(function (it) {
  var b = ADM_OUT.sets.us.info[it.id].bb, w = ADM_OUT.sets.us.window;
  if (b[0] < w[0] || b[2] > w[2] || b[1] < w[1] || b[3] > w[3]) { it.nomap = 1; }
});
var ruSum = ADM_OUT.sets.ru.items.length, usSum = ADM_OUT.sets.us.items.length;
if (ruSum !== 85) { fail('expected 85 Russian regions, got ' + ruSum); }
if (usSum !== 50) { fail('expected 50 states, got ' + usSum); }
/* borders decision: Simferopol, Sevastopol, Kerch inside the Russian regions of the set */
[['RU-CR', [34.10, 44.95]], ['RU-SEV', [33.52, 44.60]], ['RU-CR', [36.47, 45.36]]].forEach(function (c) {
  if (!d3.geoContains(admFeat[c[0]], c[1])) { fail('borders: ' + c[1] + ' must be inside ' + c[0]); }
});
function admOf(set, ll) {
  var list = ADM[set];
  for (var i = 0; i < list.length; i++) { if (d3.geoContains(admFeat[list[i].id], [ll[1], ll[0]])) { return list[i].id; } }
  /* a coastal city just outside the simplified coast: the nearest region */
  var best = null, bd = 1e9;
  list.forEach(function (it) { var d = kmTo(admFeat[it.id], [ll[1], ll[0]]); if (d < bd) { bd = d; best = it.id; } });
  return bd < 15 ? best : null;
}

/* ---------------------------------------------------------------- cities */
var cities = [], cityIds = {};
function cid(en) { var s = fold(en).slice(0, 18) || 'x'; var k = s, n = 2; while (cityIds[k]) { k = s + n++; } cityIds[k] = 1; return k; }
fs.readFileSync(path.join(TAB, 'cities.txt'), 'utf8').split('\n').forEach(function (line) {
  if (!line.trim() || line[0] === '#') { return; }
  var m = /^([A-Z]{2}):(.*)$/.exec(line.trim());
  if (!m) { fail('cities.txt: bad line ' + line); return; }
  var iso = m[1];
  m[2].split(';').forEach(function (raw) {
    raw = raw.trim(); if (!raw) { return; }
    var star = raw[0] === '*', nm = raw.replace(/^\*/, ''), ru = null, eq = nm.indexOf('=');
    if (eq > 0) { ru = nm.slice(eq + 1); nm = nm.slice(0, eq); }
    var look = iso === 'CN' && (nm === 'Hong Kong' || nm === 'Macau') ? (nm === 'Hong Kong' ? 'HK' : 'MO') : iso;
    var p = findPlace(look, nm);
    if (!p && iso === 'RU') { p = findPlace('UA', nm); }
    if (!p) { fail('city not found: ' + iso + ' ' + nm); return; }
    var ll = [p.LATITUDE, p.LONGITUDE], owner = featOf[look] || featOf[iso] ? kmTo(featOf[look] || featOf[iso], [ll[1], ll[0]]) : 0;
    if (owner > 25) { fail('city ' + nm + ' is ' + Math.round(owner) + ' km outside ' + iso); }
    var rn = ru || p.NAME_RU, en = nm === 'New York City' ? 'New York' : (nm === 'Rostov' ? 'Rostov-on-Don' : (nm === 'Orel' ? 'Oryol' : nm));
    if (!rn || !/^[А-ЯЁ]/.test(rn)) { fail('city ' + nm + ' has no Russian name'); return; }
    var pop = Math.round((p.POP_MAX || 0) / 1000);
    var c = { id: cid(en), ru: rn, en: en, iso: iso, lat: r4(ll[0]), lon: r4(ll[1]), pop: pop, tier: star ? 0 : (pop >= 2500 ? 1 : 2) };
    if (iso === 'RU') { c.adm = admOf('ru', ll); if (!c.adm) { fail('city ' + nm + ' is in no Russian region'); } }
    if (iso === 'US') { c.adm = admOf('us', ll); if (!c.adm) { fail('city ' + nm + ' is in no state'); } }
    cities.push(c);
  });
});
/* Russian names Natural Earth spells differently from the game */
var CITY_RU = { rostovondon: 'Ростов-на-Дону', oryol: 'Орёл', newyork: 'Нью-Йорк', frankfurt: 'Франкфурт-на-Майне', sainttpetersburg: 'Санкт-Петербург',
  hochiminhcity: 'Хошимин', kyoto: 'Киото', cancun: 'Канкун', marrakesh: 'Марракеш', zurich: 'Цюрих', krakow: 'Краков', gdansk: 'Гданьск', wroclaw: 'Вроцлав',
  santacruzdelasier: 'Санта-Крус', chattogram: 'Читтагонг', izmir: 'Измир', odesa: 'Одесса', kharkiv: 'Харьков', lviv: 'Львов', dnipro: 'Днепр',
  medellin: 'Медельин', valparaiso: 'Вальпараисо', malaga: 'Малага', dusseldorf: 'Дюссельдорф', goa: 'Панаджи', urumqi: 'Урумчи', saopaulo: 'Сан-Паулу',
  gothenburg: 'Гётеборг', thessaloniki: 'Салоники', zanzibar: 'Занзибар', georgetown: 'Джорджтаун' };
cities.forEach(function (c) { if (CITY_RU[c.id]) { c.ru = CITY_RU[c.id]; } });
/* capitals of the countries and the Russian centres / US capitals that are not already cities: added as cities too */
COUNTRIES.forEach(function (c) {
  if (!caps[c.iso]) { return; }
  cities.push({ id: 'cap-' + c.iso.toLowerCase(), ru: c.capital, en: c.capital_en, iso: c.iso, lat: caps[c.iso][0], lon: caps[c.iso][1], pop: caps[c.iso][2],
    tier: 1, cap: 1, adm: c.iso === 'RU' ? 'RU-MOW' : undefined });
});
['ru', 'us'].forEach(function (set) {
  ADM_OUT.sets[set].items.forEach(function (it) {
    if (!it.pos || !it.centre) { return; }
    var dup = cities.filter(function (c) { return c.iso === (set === 'ru' ? 'RU' : 'US') && (fold(c.ru) === fold(it.centre) || fold(c.en) === fold(it.centre_en)); })[0];
    if (dup) { dup.admcap = 1; if (!dup.adm) { dup.adm = it.id; } return; }
    cities.push({ id: cid(it.centre_en), ru: it.centre, en: it.centre_en, iso: set === 'ru' ? 'RU' : 'US', lat: it.pos[0], lon: it.pos[1], pop: it.pos[2], tier: 2, adm: it.id, admcap: 1 });
  });
});
var seenCity = {};
cities.forEach(function (c) {
  var k = c.iso + ':' + fold(c.ru);
  if (seenCity[k]) { fail('two cities named ' + c.ru + ' in ' + c.iso); }
  seenCity[k] = 1;
});

/* ---------------------------------------------------------------- sights and nature */
var sights = table('sights.txt').map(function (r) {
  var s = { id: r[0], ru: r[1], en: r[2], iso: r[3], lat: +r[4], lon: +r[5], tier: +r[6] };
  var f = featOf[s.iso];
  if (s.iso === 'VA') { f = featOf.IT; }                 /* the Vatican is inside Rome on the 1:50m map */
  if (!f) { fail('sight ' + s.id + ': unknown country ' + s.iso); return s; }
  var km = kmTo(f, [s.lon, s.lat]);
  if (km > 25) { fail('sight ' + s.id + ' is ' + Math.round(km) + ' km outside ' + s.iso + ' (in ' + whoHas([s.lon, s.lat]) + ')'); }
  if (s.iso === 'RU' || s.iso === 'US') { s.adm = admOf(s.iso === 'RU' ? 'ru' : 'us', [s.lat, s.lon]); }
  return s;
});
var TOL = { mountain: 30, volcano: 30, lake: 260, river: 80, desert: 400, falls: 25, nature: 200 };
var nature = table('nature.txt').map(function (r) {
  var n = { type: r[0], id: r[1], ru: r[2], en: r[3], isos: r[4].split(','), lat: +r[5], lon: +r[6], tier: +r[7] };
  if (r[8]) { n.h = +r[8]; }
  if (!TOL[n.type]) { fail('nature ' + n.id + ': unknown type ' + n.type); }
  n.isos.forEach(function (iso) { if (!BY[iso]) { fail('nature ' + n.id + ': unknown country ' + iso); } });
  var km = Math.min.apply(null, n.isos.map(function (iso) { return featOf[iso] ? kmTo(featOf[iso], [n.lon, n.lat]) : 1e9; }));
  if (km > TOL[n.type]) { fail('nature ' + n.id + ' is ' + Math.round(km) + ' km from ' + n.isos.join('/')); }
  if (n.isos.length === 1 && n.isos[0] === 'RU' && n.type !== 'river') { n.adm = admOf('ru', [n.lat, n.lon]); }
  return n;
});
var allIds = {};
sights.concat(nature).forEach(function (x) { if (allIds[x.id]) { fail('duplicate id ' + x.id); } allIds[x.id] = 1; });

/* ---------------------------------------------------------------- territories: flags */
var FLAGS = path.join(__dirname, 'node_modules', 'flag-icons', 'flags', '4x3');
function flagKey(s) { return s.replace(/id="[^"]*"/, '').replace(/\s+/g, ''); }
var countryFlags = {};
COUNTRIES.forEach(function (c) { countryFlags[flagKey(fs.readFileSync(path.join(SRC, 'flags', c.iso.toLowerCase() + '.svg'), 'utf8'))] = c.iso; });
var terr = [];
table('territories.txt').forEach(function (r) {
  var file = path.join(FLAGS, r[1] + '.svg');
  if (!fs.existsSync(file)) { fail('no flag file ' + r[1]); return; }
  var svg = fs.readFileSync(file, 'utf8');
  if (countryFlags[flagKey(svg)]) { fail('territory ' + r[0] + ' has the same flag as ' + countryFlags[flagKey(svg)]); return; }
  fs.writeFileSync(path.join(SRC, 'flags', r[1] + '.svg'), svg);
  terr.push({ id: r[0], flag: r[1], ru: r[2], en: r[3], owner: r[4] === '-' ? null : r[4], region: r[5] });
});

/* ---------------------------------------------------------------- write src/data-places.js */
function rows(list, keys) { return list.map(function (o) { return keys.map(function (k) { return o[k] === undefined ? null : o[k]; }); }); }
var places = {
  v: 1, proj: PROJ,
  cityKeys: ['id', 'ru', 'en', 'iso', 'lat', 'lon', 'pop', 'tier', 'adm', 'cap', 'admcap'], cities: rows(cities, ['id', 'ru', 'en', 'iso', 'lat', 'lon', 'pop', 'tier', 'adm', 'cap', 'admcap']),
  sightKeys: ['id', 'ru', 'en', 'iso', 'lat', 'lon', 'tier', 'adm'], sights: rows(sights, ['id', 'ru', 'en', 'iso', 'lat', 'lon', 'tier', 'adm']),
  natureKeys: ['id', 'type', 'ru', 'en', 'isos', 'lat', 'lon', 'tier', 'h', 'adm'], nature: rows(nature, ['id', 'type', 'ru', 'en', 'isos', 'lat', 'lon', 'tier', 'h', 'adm']),
  terr: rows(terr, ['id', 'flag', 'ru', 'en', 'owner', 'region']),
  facts: facts, areaMin: AREA_OK_MIN, cur: CUR, lang: LANG, sub: SUB
};
var phead = '/* Generated by tools/build_places.js — do not edit.\n' +
  ' * Cities: positions, Russian names and populations from Natural Earth populated places (public domain), chosen by hand\n' +
  ' * (tools/tables/cities.txt). Sights and nature: tools/tables/sights.txt, nature.txt (hand-written, checked against\n' +
  ' * the map by the build). Population: Natural Earth POP_EST (public domain). Area: computed from the map\'s Natural\n' +
  ' * Earth outlines. Currencies and languages: tools/tables/facts.txt (checked by hand); language names from CLDR\n' +
  ' * (Unicode licence). Territories\' flags: flag-icons (MIT). */\n';
fs.writeFileSync(path.join(SRC, 'data-places.js'), phead + 'var GEO_PLACES = ' + JSON.stringify(places) + ';\n');
var ahead = '/* Generated by tools/build_places.js — do not edit.\n' +
  ' * Russian regions and US states: Natural Earth admin-1 (public domain), simplified; names, centres and capitals from\n' +
  ' * tools/tables/ru_regions.txt and us_states.txt (hand-checked). Crimea and Sevastopol are Russian regions here, as\n' +
  ' * on the game\'s map (owner\'s decision, see NOTES.md). */\n';
fs.writeFileSync(path.join(SRC, 'data-adm.js'), ahead + 'var GEO_ADM = ' + JSON.stringify(ADM_OUT) + ';\n');

/* ---------------------------------------------------------------- the phone's world map (party/phone/map-world.js) */
var land110 = require('world-atlas/land-110m.json'), c110 = require('world-atlas/countries-110m.json');
var landD = pathOf(topo.feature(land110, land110.objects.land), miller, 1, 2);
var bordersD = pathOf(topo.mesh(c110, c110.objects.countries, function (a, b) { return a !== b; }), miller, 1, 0);
var admMeshTopo = simp.simplify(admPre, simp.quantile(admPre, 0.06));
var ruIdx = {}, usIdx = {};
ADM.ru.forEach(function (it) { ruIdx[admIds.indexOf(it.id)] = 1; });
admIds.forEach(function (id, i) { if (/^US-/.test(id)) { usIdx[i] = 1; } });
var geoms = admMeshTopo.objects.adm.geometries;
function meshOf(idx) {
  return pathOf(topo.mesh(admMeshTopo, admMeshTopo.objects.adm, function (a, b) { return a !== b && idx[geoms.indexOf(a)] && idx[geoms.indexOf(b)]; }), miller, 1, 0);
}
var phoneMap = { v: 1, w: MAPW, h: MAPH, proj: PROJ, land: landD, borders: bordersD, adm: { ru: meshOf(ruIdx), us: meshOf(usIdx) },
  windows: { world: GEO.windows.world, europe: GEO.windows.europe, asia: GEO.windows.asia, africa: GEO.windows.africa, america: [6, 113, 772, 994],
    oceania: GEO.windows.oceania, russia: ADM_OUT.sets.ru.window, usa: ADM_OUT.sets.us.window } };
var mhead = '/* Generated by geo/tools/build_places.js — do not edit. The world map of the phone page\'s `map` view (see map.js):\n' +
  ' * Natural Earth 1:110m land and borders (public domain, via world-atlas, ISC © Mike Bostock) and Natural Earth admin-1\n' +
  ' * borders of Russia and the USA, in the Miller projection of the TV game «Гео» (map units, 2000 wide). */\n';
fs.writeFileSync(path.join(PHONE, 'map-world.js'), mhead + 'window.PartyMapData = ' + JSON.stringify(phoneMap) + ';\n');

/* ---------------------------------------------------------------- report */
function sz(o) { return Math.round(JSON.stringify(o).length / 1024) + 'K'; }
['ru', 'us'].forEach(function (k) { var st = ADM_OUT.sets[k]; console.log(k, 'paths', sz(st.paths), 'shapes', sz(st.shapes), 'info', sz(st.info)); });
console.log('phone: land', Math.round(landD.length / 1024) + 'K', 'borders', Math.round(bordersD.length / 1024) + 'K', 'ru', Math.round(phoneMap.adm.ru.length / 1024) + 'K', 'us', Math.round(phoneMap.adm.us.length / 1024) + 'K');
function kb(f) { return Math.round(fs.statSync(f).size / 1024) + ' KB'; }
console.log('cities', cities.length, '(RU ' + cities.filter(function (c) { return c.iso === 'RU'; }).length + ', US ' + cities.filter(function (c) { return c.iso === 'US'; }).length + ')',
  'sights', sights.length, 'nature', nature.length, 'territories', terr.length, 'languages', Object.keys(LANG).length);
console.log('regions', ruSum, 'states', usSum, 'windows', JSON.stringify(ADM_OUT.sets.ru.window), JSON.stringify(ADM_OUT.sets.us.window));
console.log('data-places.js', kb(path.join(SRC, 'data-places.js')), 'data-adm.js', kb(path.join(SRC, 'data-adm.js')), 'map-world.js', kb(path.join(PHONE, 'map-world.js')));
if (problems.length) { console.error('\n' + problems.length + ' problem(s):\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('all checks passed');
