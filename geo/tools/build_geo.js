#!/usr/bin/env node
/* Build-time script: Natural Earth (via world-atlas, 1:50m) -> compact pre-projected SVG paths.
 *   node tools/build_geo.js        (from the game folder; needs `npm install` in tools/)
 * Writes src/data-geo.js (map + silhouettes + adjacency) and src/data-countries.js (bundled pack). */
var fs = require('fs'), path = require('path');
var topo = require('topojson-client'), simp = require('topojson-simplify'), d3 = require('d3-geo');
var iso = require('i18n-iso-countries');
var SRC = path.join(__dirname, '..', 'src');

/* ---------- country table ---------- */
var rows = fs.readFileSync(path.join(__dirname, 'countries.src.txt'), 'utf8').split('\n')
  .filter(function (l) { return l && l[0] !== '#'; }).map(function (l) { return l.split('|'); });
var items = rows.map(function (r) {
  var it = { iso: r[0], name: r[1], capital: r[2], region: r[3], population: Math.round(parseFloat(r[4]) * 1e6) };
  for (var i = 5; i < r.length; i++) {
    if (r[i] === 'skip') { it.capitalUnclear = true; }
    else if (r[i].indexOf('alt=') === 0) { it.capitals = [r[2]].concat(r[i].slice(4).split(';')); }
  }
  return it;
});
/* English names (BRIEF3): tools/countries.en.txt, same 193 rows -> name_en, capital_en, capitals_en */
var enRows = fs.readFileSync(path.join(__dirname, 'countries.en.txt'), 'utf8').split('\n')
  .filter(function (l) { return l && l[0] !== '#'; }).map(function (l) { return l.split('|'); });
var EN = {}; enRows.forEach(function (r) { EN[r[0]] = r; });
items.forEach(function (it) {
  var r = EN[it.iso];
  if (!r) { throw new Error('no English row for ' + it.iso); }
  it.name_en = r[1]; it.capital_en = r[2];
  if (r[3]) { it.capitals_en = [r[2]].concat(r[3].split(';')); }
});
if (enRows.length !== items.length) { throw new Error('countries.en.txt has ' + enRows.length + ' rows, expected ' + items.length); }
var isSubject = {}; items.forEach(function (it) { isSubject[it.iso] = it; });

/* ---------- world map: Miller cylindrical, cut at 169°W, lat -58..84 ---------- */
var world = require('world-atlas/countries-50m.json');
var MAPW = 2000, ROT = -11;
function millerRaw(l, p) { return [l, 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * p))]; }
var miller = d3.geoProjection(millerRaw).rotate([ROT, 0]).scale(MAPW / (2 * Math.PI)).translate([MAPW / 2, 0]).precision(0.05);
var yTop = miller([-ROT, 84])[1], yBot = miller([-ROT, -58])[1];
var MAPH = Math.round(yBot - yTop);
miller.translate([MAPW / 2, -yTop]);
miller.clipExtent([[0, 0], [MAPW, MAPH]]);

var pre = simp.presimplify(world);
var minW = simp.quantile(pre, 0.42);
var simple = simp.simplify(pre, minW);
var feats = topo.feature(simple, simple.objects.countries).features;
var rawFeats = topo.feature(world, world.objects.countries).features;
var neigh = topo.neighbors(world.objects.countries.geometries);

function r1(v) { return Math.round(v * 10) / 10; }
/* compact path writer: absolute M, relative l with 1 decimal, drops zero-length steps and tiny rings */
function pathOf(geo, proj, digits, minRing) {
  var out = [], ring = null, mul = Math.pow(10, digits);
  function q(v) { return Math.round(v * mul) / mul; }
  var rings = [];
  d3.geoStream(geo, proj.stream({
    point: function (x, y) { if (ring) { ring.push([q(x), q(y)]); } },
    lineStart: function () { ring = []; },
    lineEnd: function () { if (ring && ring.length > 2) { rings.push(ring); } ring = null; },
    polygonStart: function () {}, polygonEnd: function () {}, sphere: function () {}
  }));
  rings.forEach(function (rg) {
    var a = 0, i, n = rg.length;
    for (i = 0; i < n; i++) { var p = rg[i], p2 = rg[(i + 1) % n]; a += p[0] * p2[1] - p2[0] * p[1]; }
    if (Math.abs(a) / 2 < minRing) { return; }
    var s = 'M' + rg[0][0] + ',' + rg[0][1], px = rg[0][0], py = rg[0][1], first = true;
    for (i = 1; i < n; i++) {
      var dx = q(rg[i][0] - px), dy = q(rg[i][1] - py);
      if (dx === 0 && dy === 0) { continue; }
      s += (first ? 'l' : (dx < 0 ? '' : ' ')) + dx + (dy < 0 ? '' : ',') + dy; first = false;
      px = q(px + dx); py = q(py + dy);
    }
    if (!first) { out.push(s + 'z'); }
  });
  return out.join('');
}

var gpath = d3.geoPath(miller);
var land = [], info = {}, idx2iso = [];
rawFeats.forEach(function (f, i) { idx2iso[i] = f.id ? iso.numericToAlpha2(f.id) : null; });
/* a dependency can carry its parent's code (Ashmore and Cartier Is. = 036): the country is the biggest feature */
(function () {
  var best = {};
  rawFeats.forEach(function (f, i) { var a = idx2iso[i]; if (!a) { return; } var ar = d3.geoArea(f); if (!best[a] || ar > best[a][1]) { best[a] = [i, ar]; } });
  rawFeats.forEach(function (f, i) { var a = idx2iso[i]; if (a && best[a][0] !== i) { idx2iso[i] = null; } });
})();
feats.forEach(function (f, i) {
  var a2 = idx2iso[i];
  if (f.properties.name === 'Antarctica') { return; }
  var d = pathOf(f, miller, 1, 0.6);
  if (!d) {
    /* speck too small for the path writer: keep one small square so the country is still on the map */
    var c0 = miller(d3.geoCentroid(rawFeats[i]));
    if (!c0 || !isSubject[a2]) { return; }
    d = 'M' + r1(c0[0] - 0.6) + ',' + r1(c0[1] - 0.6) + 'h1.2v1.2h-1.2z';
  }
  land.push([isSubject[a2] ? a2 : '', d]);
  if (isSubject[a2]) {
    /* centre and box of the main territory (see keptParts): far-away islands must not decide the map window */
    var kp = keptParts(rawFeats[i], true);
    var b = gpath.bounds({ type: 'MultiPolygon', coordinates: kp.map(function (p) { return p.g.coordinates; }) }), cen = mainCentroid(rawFeats[i]);
    var pc = miller(cen);
    info[a2] = { c: [r1(pc[0]), r1(pc[1])], ll: [Math.round(cen[0] * 10) / 10, Math.round(cen[1] * 10) / 10],
      bb: [r1(b[0][0]), r1(b[0][1]), r1(b[1][0]), r1(b[1][1])], km2: Math.round(d3.geoArea(rawFeats[i]) * 6371 * 6371),
      a: Math.round(gpath.area(rawFeats[i]) * 10) / 10 };      /* a = area on the map, in map units squared */
  }
});

/* ---------- polygons of one feature, biggest first ---------- */
function polys(f) {
  var list = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  return list.map(function (c) {
    var g = { type: 'Polygon', coordinates: c };
    return { g: g, area: d3.geoArea(g), cen: d3.geoCentroid(g), pts: c[0] };
  }).sort(function (a, b) { return b.area - a.area; });
}
function mainCentroid(f) { var k = keptParts(f); return d3.geoCentroid({ type: 'MultiPolygon', coordinates: k.map(function (p) { return p.g.coordinates; }) }); }
function gap(a, b) {            /* approx. smallest angular distance between two polygons, degrees */
  var best = 9, sa = Math.max(1, Math.floor(a.pts.length / 60)), sb = Math.max(1, Math.floor(b.pts.length / 60));
  for (var i = 0; i < a.pts.length; i += sa) { for (var j = 0; j < b.pts.length; j += sb) { var d = d3.geoDistance(a.pts[i], b.pts[j]); if (d < best) { best = d; } } }
  return best * 180 / Math.PI;
}
/* The "recognisable" part of a country for its silhouette: the biggest polygon plus everything
 * near it (grown transitively), plus large far parts (Alaska, East Malaysia). Drops far-away
 * overseas territories and islands (French Guiana, Hawaii, Canaries, Galapagos, Svalbard…). */
function keptParts(f, nearOnly) {
  var ps = polys(f), kept = [ps[0]], rest = ps.slice(1), grew = true;
  rest = rest.filter(function (p) {
    if (!nearOnly && p.area >= 0.1 * ps[0].area && d3.geoDistance(p.cen, ps[0].cen) * 180 / Math.PI <= 50) { kept.push(p); return false; }
    return true;
  });
  while (grew) {
    grew = false;
    for (var i = rest.length - 1; i >= 0; i--) {
      for (var k = 0; k < kept.length; k++) {
        if (gap(rest[i], kept[k]) <= 3.2) { kept.push(rest[i]); rest.splice(i, 1); grew = true; break; }
      }
    }
  }
  return kept;
}

/* ---------- silhouettes: own projection per country, fitted to a 1000 box ---------- */
function dp(points, tol) {       /* Douglas-Peucker on a closed ring */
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
var shapes = {};
var SHAPE_MIN_KM2 = 1500;
rawFeats.forEach(function (f, i) {
  var a2 = idx2iso[i]; if (!isSubject[a2]) { return; }
  var kept = keptParts(f);
  var geo = { type: 'MultiPolygon', coordinates: kept.map(function (p) { return p.g.coordinates; }) };
  var km2 = d3.geoArea(geo) * 6371 * 6371;
  info[a2].skm2 = Math.round(km2);
  if (km2 < SHAPE_MIN_KM2) { return; }
  var cen = d3.geoCentroid(geo);
  var proj = d3.geoAzimuthalEqualArea().rotate([-cen[0], -cen[1]]).precision(0.05);
  proj.fitExtent([[0, 0], [1000, 1000]], geo);
  var b = d3.geoPath(proj).bounds(geo);
  var w = Math.round(b[1][0] - b[0][0]), h = Math.round(b[1][1] - b[0][1]);
  var tr = proj.translate(); proj.translate([tr[0] - b[0][0], tr[1] - b[0][1]]);
  var parts = [], gp = d3.geoPath(proj);
  kept.forEach(function (p) {
    var ring = p.g.coordinates[0].map(function (ll) { return proj(ll); });
    var a = Math.abs(d3.polygonArea ? 0 : 0), area = 0;
    for (var k = 0; k < ring.length - 1; k++) { area += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1]; }
    if (Math.abs(area) / 2 < 14) { return; }                     /* specks under ~4x4 units */
    var s = dp(ring, 1.1).map(function (pt) { return [Math.round(pt[0]), Math.round(pt[1])]; });
    if (s.length < 4) { return; }
    var str = 'M' + s[0][0] + ',' + s[0][1], px = s[0][0], py = s[0][1], first = true;
    for (k = 1; k < s.length - 1; k++) {
      var dx = s[k][0] - px, dy = s[k][1] - py; if (!dx && !dy) { continue; }
      str += (first ? 'l' : (dx < 0 ? '' : ' ')) + dx + (dy < 0 ? '' : ',') + dy; first = false; px = s[k][0]; py = s[k][1];
    }
    parts.push(str + 'z');
  });
  shapes[a2] = [w, h, parts.join('')];
});

/* ---------- neighbours: land borders first, then the nearest by centroid ---------- */
var isoIdx = {}; idx2iso.forEach(function (a, i) { if (a) { isoIdx[a] = i; } });
items.forEach(function (it) {
  var me = info[it.iso]; if (!me) { return; }
  var border = (neigh[isoIdx[it.iso]] || []).map(function (j) { return idx2iso[j]; }).filter(function (a) { return isSubject[a] && a !== it.iso; });
  var near = items.filter(function (o) { return o.iso !== it.iso && info[o.iso] && border.indexOf(o.iso) < 0; })
    .map(function (o) { return [o.iso, d3.geoDistance(me.ll, info[o.iso].ll)]; }).sort(function (a, b) { return a[1] - b[1]; });
  /* France touches Brazil and Suriname only through French Guiana: not neighbours for a quiz */
  if (it.iso === 'FR') { border = border.filter(function (a) { return a !== 'BR' && a !== 'SR'; }); }
  if (it.iso === 'BR' || it.iso === 'SR') { border = border.filter(function (a) { return a !== 'FR'; }); }
  me.nb = border;
  me.near = near.slice(0, Math.max(4, 9 - border.length)).map(function (x) { return x[0]; });
});
/* Tuvalu is not in the 1:50m data set: position only (Funafuti), no outline */
if (!info.TV) {
  var p = miller([179.2, -8.5]);
  info.TV = { c: [r1(p[0]), r1(p[1])], ll: [179.2, -8.5], bb: [r1(p[0]), r1(p[1]), r1(p[0]), r1(p[1])], km2: 26, skm2: 26, a: 0, nb: [], near: ['KI', 'FJ', 'WS', 'TO', 'NR', 'SB'], nomap: 1 };
}

/* ---------- one light land path for the home-screen hero and the locator inset ---------- */
var land110 = require('world-atlas/land-110m.json');
var lf = topo.feature(land110, land110.objects.land);
var worldD = pathOf(lf, miller, 0, 6);

var windows = {};
[['world', -180 - ROT + 0.01, 84, 180 - ROT - 0.01, -58], ['europe', -27, 73, 52, 33], ['asia', 24, 57, 152, -13], ['africa', -27, 39, 60, -37],
 ['namerica', -168, 75, -50, 5], ['samerica', -95, 17, -30, -57], ['oceania', 110, 12, 190, -50],
 ['camerica', -120, 35, -56, 4], ['mideast', 24, 45, 66, 10]].forEach(function (w) {
  var a = miller([w[1] > 169 ? w[1] - 360 : w[1], w[2]]), b = miller([w[3] > 169 ? w[3] - 360 : w[3], w[4]]);
  if (w[0] === 'world') { a = [0, 0]; b = [MAPW, MAPH]; }
  if (w[0] === 'oceania') { b[0] = MAPW; }
  windows[w[0]] = [Math.round(a[0]), Math.round(a[1]), Math.round(b[0]), Math.round(b[1])];
});

/* ---------- borders: Crimea as part of Russia (owner's decision, December 2026; both languages) ----------
 * The 1:50m countries of world-atlas 2.0.2 (Natural Earth 4.1, its default "de facto" lines) already draw Crimea
 * inside Russia, the same as Natural Earth's Russian point-of-view layer (ne_10m_admin_0_countries_rus) does for
 * Crimea. So the geometry is used unchanged and GEO.pov records the choice. The build stops if a data update ever
 * moves these places: each must be inside its country on the map AND inside the country's silhouette. */
var POV = 'RUS';
var POV_CHECKS = [['RU', 'Simferopol', [34.10, 44.95]], ['RU', 'Sevastopol', [33.52, 44.60]], ['RU', 'Kerch', [36.47, 45.36]],
  ['UA', 'Kyiv', [30.52, 50.45]], ['UA', 'Odesa', [30.73, 46.48]]];
POV_CHECKS.forEach(function (c) {
  var f = rawFeats[isoIdx[c[0]]], inSil = keptParts(f).some(function (p) { return d3.geoContains(p.g, c[2]); });
  var owners = rawFeats.filter(function (g) { return d3.geoContains(g, c[2]); }).map(function (g) { return idx2iso[rawFeats.indexOf(g)]; });
  if (owners.length !== 1 || owners[0] !== c[0] || !inSil || !shapes[c[0]]) {
    throw new Error('borders (' + POV + '): ' + c[1] + ' must be in ' + c[0] + ' (map: ' + owners.join(',') + ', silhouette: ' + inSil + ')');
  }
});

var geoOut = { v: 1, pov: POV, w: MAPW, h: MAPH, land: land, world: worldD, shapes: shapes, info: info, windows: windows };
var head = '/* Generated by tools/build_geo.js — do not edit.\n' +
  ' * Geometry: Natural Earth 1:50m / 1:110m (public domain) via world-atlas 2.0.2 (ISC, © Mike Bostock).\n' +
  ' * Boundaries are the data set\'s own lines; Crimea is part of Russia (pov "RUS", checked by the build). Areas\n' +
  ' * outside the 193 quiz countries are drawn unlabelled and are never a question or an answer. */\n';
fs.writeFileSync(path.join(SRC, 'data-geo.js'), head + 'var GEO = ' + JSON.stringify(geoOut) + ';\n');

var chead = '/* Generated by tools/build_geo.js from tools/countries.src.txt — do not edit here.\n' +
  ' * Bundled fallback of the content pack "countries" (same shape as packs/countries.py, version 1):\n' +
  ' * the 193 UN member states, Russian and English names and capitals checked by hand. population is rounded and\n' +
  ' * is used only to rank countries by how well known they are. */\n';
fs.writeFileSync(path.join(SRC, 'data-countries.js'), chead + 'var GEO_COUNTRIES = ' + JSON.stringify({ version: 1, items: items }).replace(/\},\{/g, '},\n{') + ';\n');

var sz = function (o) { return JSON.stringify(o).length; };
console.log('map', MAPW + 'x' + MAPH, 'land paths', land.length, sz(land), 'bytes; world', worldD.length, '; shapes', Object.keys(shapes).length, sz(shapes), '; info', sz(info));
console.log('no shape:', items.filter(function (it) { return !shapes[it.iso]; }).map(function (it) { return it.iso + '(' + (info[it.iso] ? info[it.iso].skm2 : '-') + ')'; }).join(' '));
console.log('no info:', items.filter(function (it) { return !info[it.iso]; }).map(function (it) { return it.iso; }).join(' '));
console.log('windows', JSON.stringify(windows));
