/* «Морской бой» / Battleship — the pictures, drawn here as SVG and used as images (data: URIs), so the same art goes
   to the TV and, inside the `grid` views, to the phones; an image is its own document, so its gradient ids never
   clash and a hidden screen never stops another copy from painting. Nothing is fetched.
     Art.ship(n, how)   a warship seen from above, bow to the right, n cells long (100 units a cell): 4 a battleship,
                        3 a cruiser, 2 a destroyer, 1 a patrol boat; how 'wreck' — burnt out, broken, awash
     Art.side()         the battleship from the side (menus, lobby, final)
     Art.fire(), Art.splash(), Art.smoke()   cell marks for the phones (hit, miss, sunk)
     Art.caustic(k)     a seamless tile of light on the water (k 0 / 1, two layers that drift apart)
     Art.compass()      a compass rose
     Art.uri(svg)       the data: URI of an SVG (quotes made single, the rest percent-encoded where needed)
   Also a Node module (the tests check every picture parses and the phone set stays small). */
(function (root) {
  'use strict';
  var Art = {};

  function f(n) { return Math.round(n * 10) / 10; }
  function svg(w, h, defs, body) {
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ' + w + ' ' + h + '">' +
      (defs ? '<defs>' + defs + '</defs>' : '') + body + '</svg>';
  }
  function lg(id, x2, y2, stops) {
    var s = '<linearGradient id="' + id + '" x2="' + x2 + '" y2="' + y2 + '">';
    for (var i = 0; i < stops.length; i++) { s += '<stop' + (stops[i][0] ? ' offset="' + stops[i][0] + '"' : '') + ' stop-color="' + stops[i][1] + '"' + (stops[i][2] !== undefined ? ' stop-opacity="' + stops[i][2] + '"' : '') + '/>'; }
    return s + '</linearGradient>';
  }
  function rg(id, stops) {
    var s = '<radialGradient id="' + id + '">';
    for (var i = 0; i < stops.length; i++) { s += '<stop' + (stops[i][0] ? ' offset="' + stops[i][0] + '"' : '') + ' stop-color="' + stops[i][1] + '"' + (stops[i][2] !== undefined ? ' stop-opacity="' + stops[i][2] + '"' : '') + '/>'; }
    return s + '</radialGradient>';
  }

  /* ------------------------------------------------------------ ships from above */
  /* written compactly (shared <use> parts, dashes for portholes): the phone set travels inside the views */
  var P = null;
  function use(id, a) { return '<use xlink:href="#' + id + '"' + (a ? ' ' + a : '') + '/>'; }
  /* the hull outline: a rounded stern at x = 8, a pointed bow at W - 3, half-beam b around y = 50 */
  function hullPath(W, b) {
    var s = 8, bs = W - Math.min(74, W * 0.4), tip = W - 3, k = f(bs + (tip - bs) * 0.62), t = f(50 - b), u = f(50 + b);
    return 'M15 ' + t + 'H' + f(bs) + 'C' + k + ' ' + t + ' ' + tip + ' ' + f(50 - b * 0.3) + ' ' + tip + ' 50C' + tip + ' ' + f(50 + b * 0.3) + ' ' + k + ' ' + u + ' ' + f(bs) + ' ' + u +
      'H15Q8 ' + u + ' 8 ' + f(u - 7) + 'V' + f(t + 7) + 'Q8 ' + t + ' 15 ' + t + 'Z';
  }
  /* a gun turret facing forward at the origin: r its size, g barrels, len their length */
  function turretDef(id, r, g, len) {
    var out = '<g id="' + id + '"><path d="', i, gap = r * 0.42;
    for (i = 0; i < g; i++) { out += 'M' + f(r * 0.3) + ' ' + f((i - (g - 1) / 2) * gap) + 'h' + len; }
    return out + '" stroke="' + P.g + '" stroke-width="3.2" stroke-linecap="round"/>' + '<circle r="' + f(r * 1.08) + '" fill="' + P.e + '"/><path d="M' + f(-r * 0.95) + ' ' + f(-r * 0.78) + 'H' + f(r * 0.45) + 'Q' + f(r * 1.05) + ' ' + f(-r * 0.6) + ' ' + f(r * 1.05) + ' 0T' + f(r * 0.45) + ' ' + f(r * 0.78) +
      'H' + f(-r * 0.95) + 'Z" fill="url(#t)"/><circle cx="' + f(-r * 0.35) + '" cy="' + f(-r * 0.3) + '" r="' + f(r * 0.16) + '" fill="url(#m)"/></g>';
  }
  function at(x, y, dir) { return 'transform="translate(' + x + ' ' + y + ')' + (dir < 0 ? ' scale(-1 1)' : '') + '"'; }
  function funnel(x, rx, ry) {
    return '<ellipse cx="' + x + '" cy="50" rx="' + f(rx + 2) + '" ry="' + f(ry + 2) + '" fill="' + P.e + '"/><ellipse cx="' + x + '" cy="50" rx="' + rx + '" ry="' + ry + '" fill="' + P.y + '"/>' +
      '<ellipse cx="' + f(x + 0.8) + '" cy="50" rx="' + f(rx * 0.66) + '" ry="' + f(ry * 0.62) + '" fill="#111"/>';
  }
  /* smoke from a funnel, blown aft (to the left) */
  function smoke(x, len) {
    return '<g fill="#d5dce1" opacity=".3"><ellipse cx="' + f(x - len * 0.25) + '" cy="48" rx="' + f(len * 0.22) + '" ry="7"/><ellipse cx="' + f(x - len * 0.55) + '" cy="52" rx="' + f(len * 0.26) + '" ry="9"/>' +
      '<ellipse cx="' + f(x - len * 0.9) + '" cy="47" rx="' + f(len * 0.22) + '" ry="10" opacity=".6"/></g>';
  }
  function block(x, y, w, h, rx, fill) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '" fill="' + fill + '"/>'; }
  /* the superstructure: a base block, the bridge tier with its windows */
  function bridge(x, w, bx, bw, hh) {
    return block(x, 50 - hh, w, hh * 2, 5, '' + P.e + '') + block(x + 2, 52 - hh, w - 4, hh * 2 - 4, 4, 'url(#m)') +
      block(bx, 52 - hh + 4, bw, hh * 2 - 12, 3, '' + P.e + '') + block(bx + 2, 52 - hh + 6, bw - 4, hh * 2 - 16, 2, 'url(#m)') +
      '<rect x="' + (bx + bw - 5) + '" y="' + (52 - hh + 7) + '" width="2.5" height="' + (hh * 2 - 18) + '" fill="#1b2a35"/>';
  }

  /* the gradients every ship shares: hull, teak deck, steel deck, turrets, superstructure */
  function shipDefs(w) {
    return lg('h', 0, 1, w ? [[0, '#8a7a6c'], [0.5, '#5e5148'], [1, '#332a24']] : [[0, '#c3ccd3'], [0.5, '#8e9aa5'], [1, '#56626d']]) +
      lg('d', 0, 1, w ? [[0, '#6a5240'], [1, '#3e2e22']] : [[0, '#c9a36b'], [1, '#9a7444']]) + (w ? '' : lg('q', 0, 1, [[0, '#9aa5ae'], [1, '#7f8b95']])) +
      lg('t', 0, 1, w ? [[0, '#6d645c'], [1, '#342d28']] : [[0, '#b3bdc5'], [1, '#67737d']]) +
      lg('m', 0, 1, w ? [[0, '#7a716a'], [1, '#3e3631']] : [[0, '#e6ebef'], [1, '#9ea9b2']]);
  }
  /* one ship: its own defs (ids end in n, so the four fit in one sheet) and its body */
  function shipParts(n, how) {
    n = Math.max(1, Math.min(4, +n || 1));
    var w = how === 'wreck'; P = w ? { e: '#2a2420', g: '#3a322d', y: '#4a3a2c' } : { e: '#58646e', g: '#38414a', y: '#b8893a' };
    var W = n * 100, b = [0, 15, 18, 22, 26][n], k = f((b - 4.5) / b), out = '', defs, x, H = 'H' + n, A = 'A' + n, B = 'B' + n, sg = 's' + n;
    defs = '<path id="' + H + '" d="' + hullPath(W, b) + '"/>';
    if (n === 4) { defs += turretDef(A, 15, 3, 40) + turretDef(B, 16, 3, 38) + '<g id="' + sg + '"><rect x="-1.5" y="-6" width="3" height="12" fill="' + P.e + '"/><circle r="4.5" fill="url(#t)"/></g>'; }
    if (n === 3) { defs += turretDef(A, 13, 2, 34) + '<circle id="' + sg + '" r="4" fill="url(#t)"/>'; }
    if (n === 2) { defs += turretDef(A, 9, 1, 26) + turretDef(B, 7.5, 1, 18); }
    if (!w) {
      /* foam along the hull and the bow wave */
      out += use(H, 'transform="matrix(1 0 0 1.18 0 -8)" fill="none" stroke="#e8f6ff" stroke-opacity=".28" stroke-width="3"') +
        '<path d="M' + (W - 6) + ' 47Q' + (W - 30) + ' ' + (41 - b) + ' ' + (W - 78) + ' ' + (38 - b) + 'M' + (W - 6) + ' 53Q' + (W - 30) + ' ' + (59 + b) + ' ' + (W - 78) + ' ' + (62 + b) +
        'M10 ' + (54 - b) + 'Q-2 50 10 ' + (46 + b) + '" fill="none" stroke="#f4fbff" stroke-opacity=".5" stroke-width="2.4" stroke-linecap="round"/>';
    } else {
      out += '<ellipse cx="' + (W / 2) + '" cy="52" rx="' + (W / 2 - 2) + '" ry="' + (b + 14) + '" fill="#0b0f12" opacity=".35"/>';   /* an oil slick */
    }
    /* the hull's side (seen a little from the side) with its portholes, the hull, the deck and its planks */
    out += use(H, 'y="5" fill="' + (w ? '#120e0c' : '#323b44') + '"');
    if (!w) { out += '<path d="M24 ' + f(52.6 + b) + 'H' + (W - 64) + '" stroke="#f2e3b0" stroke-opacity=".85" stroke-width="3" stroke-dasharray="0 13" stroke-linecap="round"/>'; }
    out += use(H, 'fill="url(#h)" stroke="' + (w ? '#0d0a08' : '#1f262d') + '" stroke-width="2"') +
      use(H, 'transform="matrix(1 0 0 ' + k + ' ' + f(W * 0.01) + ' ' + f(50 * (1 - k)) + ')" fill="url(#' + (n > 2 || w ? 'd' : 'q') + ')"') +
      (n < 3 ? '' : '<path d="M16 ' + f(50 - (b - 5) / 1.3) + 'H' + (W - 50) + 'm0 ' + f((b - 5) / 2.6) + 'H16m0 ' + f((b - 5) / 2.6) + 'H' + (W - 50) + 'm0 ' + f((b - 5) / 2.6) + 'H16m0 ' + f((b - 5) / 2.6) + 'H' + (W - 50) +
      '" stroke="' + (w ? '#5f6a73' : '#7a5a31') + '" stroke-opacity=".45" stroke-width=".8"/>') +
      '<path d="M15 ' + f(51.5 - b) + 'H' + f(W - Math.min(74, W * 0.4)) + '" stroke="#fff" stroke-opacity="' + (w ? '.08' : '.35') + '" stroke-width="1.6"/>';
    if (n === 4) {
      out += '<path d="M352 44L378 50L352 56" fill="none" stroke="' + P.e + '" stroke-width="1.6"/>' + use(A, at(282, 50)) + use(B, at(240, 50)) +
        bridge(140, 96, 196, 30, 17) + '<circle cx="186" cy="50" r="5" fill="' + P.e + '"/>' + funnel(164, 9, 7) + funnel(146, 8, 6.5);
      for (x = 166; x < 220; x += 36) { out += use(sg, at(x, 30)) + use(sg, at(x, 70)); }
      out += use(A, at(92, 50, -1)) + use(A, 'transform="translate(54 50) scale(-.92 .92)"');
      if (!w) { out += smoke(138, 70); }
    } else if (n === 3) {
      out += use(A, at(202, 50)) + use(A, 'transform="translate(166 50) scale(1.04)"') + bridge(110, 64, 150, 20, 14) + '<circle cx="141" cy="50" r="3.6" fill="' + P.e + '"/>' + funnel(124, 8, 6.5) +
        use(sg, at(95, 34)) + use(sg, at(95, 66)) + use(A, at(62, 50, -1));
      if (!w) { out += smoke(118, 56); }
    } else if (n === 2) {
      out += use(A, at(130, 50)) + bridge(94, 38, 112, 18, 11) + funnel(82, 7, 4.8) +
        '<g transform="translate(56 50) rotate(-18)"><rect x="-13" y="-6" width="26" height="12" rx="4" fill="' + P.e + '"/><path d="M-11 -3.2H11M-11 0H11M-11 3.2H11" stroke="url(#t)" stroke-width="2.6" stroke-linecap="round"/></g>' +
        use(B, at(28, 50, -1));
      if (!w) { out += smoke(76, 40); }
    } else {
      out += bridge(36, 28, 48, 14, 9) + '<g transform="translate(76 50)"><circle r="4.2" fill="' + P.e + '"/><rect x="1" y="-1" width="13" height="2" fill="' + P.e + '"/></g>' + block(14, 46, 10, 8, 2, '' + P.e + '');
    }
    if (!w) {
      out += '<path d="M10 49l-9 -3v6z" fill="#d8572a"/>';   /* the ensign at the stern */
    } else {
      /* burnt, broken in the middle, awash */
      out += '<g fill="#000" opacity=".55"><ellipse cx="' + f(W * 0.3) + '" cy="46" rx="' + f(Math.min(34, W * 0.16)) + '" ry="' + f(b * 0.55) + '"/><ellipse cx="' + f(W * 0.7) + '" cy="54" rx="' + f(Math.min(28, W * 0.13)) + '" ry="' + f(b * 0.5) + '"/></g>' +
        '<path d="M' + f(W * 0.52) + ' ' + f(46 - b) + 'l-6 ' + f(b * 0.6) + ' 8 ' + f(b * 0.5) + ' -7 ' + f(b * 0.55) + ' 6 ' + f(b * 0.5) + '" fill="none" stroke="#0b1a24" stroke-width="5" stroke-linejoin="round"/>' +
        '<clipPath id="c' + n + '">' + use(H) + '</clipPath><path clip-path="url(#c' + n + ')" d="M0 ' + f(50 + b * 0.45) + 'Q' + f(W * 0.25) + ' ' + f(50 + b * 0.1) + ' ' + f(W * 0.5) + ' ' + f(50 + b * 0.5) + 'T' + W + ' ' + f(50 + b * 0.3) + 'V100H0Z" fill="#1d5674" opacity=".5"/>' +
        '<g fill="#ff7a2a"><circle cx="' + f(W * 0.3) + '" cy="45" r="1.6"/><circle cx="' + f(W * 0.66) + '" cy="55" r="1.3"/></g>';
    }
    return { defs: defs, body: out };
  }
  Art.ship = function (n, how) { var p = shipParts(n, how); return svg(Math.max(1, Math.min(4, +n || 1)) * 100, 100, shipDefs(how === 'wreck') + p.defs, p.body); };

  /* ------------------------------------------------------------ the battleship from the side */
  Art.side = function () {
    var defs = lg('a', 0, 1, [[0, '#8b99a6'], [0.55, '#5b6874'], [1, '#2e3740']]) + lg('b', 0, 1, [[0, '#d6dde2'], [1, '#8593a0']]) +
      lg('c', 0, 1, [[0, '#a3352a'], [1, '#5a1610']]) + lg('k', 1, 0, [[0, '#2a2e33'], [0.5, '#4a525a'], [1, '#22262a']]);
    var o = '';
    o += '<path d="M24 98H330" stroke="#dff2ff" stroke-opacity=".35" stroke-width="3"/>';
    /* the masts and rigging first, behind */
    o += '<path d="M206 40V4M206 10H222M206 16H194M150 44V16M150 20H162" stroke="#39434c" stroke-width="2.2"/><path d="M206 6L348 56M206 6L24 64M150 18L24 64" stroke="#39434c" stroke-width=".8" opacity=".7"/>';
    o += '<path d="M206 4l16 3 -16 4z" fill="#d8572a"/>';
    /* funnels */
    o += '<path d="M112 50L118 22H138L140 50Z" fill="url(#k)"/><path d="M117 26H139" stroke="#b8893a" stroke-width="4"/><path d="M118 22H138" stroke="#15181b" stroke-width="3"/>';
    o += '<path d="M90 52L95 30H111L113 52Z" fill="url(#k)"/><path d="M94 33H112" stroke="#b8893a" stroke-width="3.4"/><path d="M95 30H111" stroke="#15181b" stroke-width="2.6"/>';
    /* the superstructure */
    o += '<path d="M84 66V50H236V66Z" fill="url(#b)"/><path d="M150 50V34H226V50Z" fill="url(#b)"/><path d="M186 34V20H222V34Z" fill="url(#b)"/>';
    o += '<path d="M190 24H220" stroke="#1d2a35" stroke-width="4"/><path d="M156 40H222M90 56H232" stroke="#2f3a44" stroke-width="2" stroke-dasharray="5 4"/>';
    /* the turrets: two forward, two aft */
    o += '<path d="M262 58V50H290L296 58Z" fill="url(#a)"/><path d="M292 52H334M292 55.5H332" stroke="#2f3740" stroke-width="2.6" stroke-linecap="round"/>';
    o += '<path d="M236 50V42H264L270 50Z" fill="url(#a)"/><path d="M266 44H302M266 47.5H300" stroke="#2f3740" stroke-width="2.4" stroke-linecap="round"/>';
    o += '<path d="M60 58V50H34L28 58Z" fill="url(#a)"/><path d="M32 52H-2M32 55.5H0" stroke="#2f3740" stroke-width="2.6" stroke-linecap="round"/>';
    o += '<path d="M80 52V46H60L56 52Z" fill="url(#a)"/>';
    /* the hull: the sheer rises to the bow, red below the waterline */
    o += '<path d="M14 60Q180 66 350 48L326 96H34Z" fill="url(#a)"/>';
    o += '<path d="M28 88L332 88L326 96H34Z" fill="url(#c)"/><path d="M26 87H333" stroke="#e9eef0" stroke-width="2"/>';
    o += '<path d="M14 60Q180 66 350 48" fill="none" stroke="#d9e2e8" stroke-width="2"/>';
    o += '<g fill="#f2e3b0">';
    for (var x = 46; x < 312; x += 12) { o += '<circle cx="' + x + '" cy="' + f(72 - (x - 46) * 0.018) + '" r="1.7"/>'; }
    o += '</g><path d="M312 60l10 -2v5z" fill="#1d2329"/>';
    o += '<path d="M14 60L4 50M4 50h-8" stroke="#39434c" stroke-width="1.6"/><path d="M4 50l-14 4v-8z" fill="#d8572a"/>';
    return svg(360, 110, defs, o);
  };

  /* ------------------------------------------------------------ cell marks for the phones */
  var MARK = {};
  MARK.x = function () {
    return [rg('fg', [[0, '#fff6c0'], [0.35, '#ffc23d'], [0.7, '#ff6a1f'], [1, '#c2270e', 0]]) + rg('fs', [[0, '#3a3430', 0.85], [1, '#3a3430', 0]]), '<circle cx="50" cy="60" r="38" fill="#000" opacity=".28"/>' +
      '<circle cx="36" cy="26" r="24" fill="url(#fs)"/><circle cx="58" cy="16" r="18" fill="url(#fs)"/>' +
      '<path d="M50 90C28 90 20 74 26 60C30 50 38 46 36 30C48 38 50 46 50 52C54 42 62 36 60 22C74 36 80 52 76 66C73 80 64 90 50 90Z" fill="#e8461a"/>' +
      '<path d="M50 88C37 88 32 78 35 69C38 62 43 60 43 50C50 56 52 62 52 66C55 60 60 56 60 48C67 58 68 66 66 74C64 83 58 88 50 88Z" fill="#ffab2e"/>' +
      '<ellipse cx="51" cy="78" rx="9" ry="8" fill="#fff0a8"/><circle cx="50" cy="66" r="30" fill="url(#fg)" opacity=".5"/>'];
  };
  MARK.o = function () {
    return ['', '<circle cx="50" cy="50" r="40" fill="none" stroke="#dff2ff" stroke-opacity=".35" stroke-width="3"/>' +
      '<circle cx="50" cy="50" r="27" fill="none" stroke="#e8f6ff" stroke-opacity=".6" stroke-width="4"/>' +
      '<circle cx="50" cy="50" r="15" fill="#e8f6ff" fill-opacity=".35"/><g fill="#f4fbff"><circle cx="50" cy="50" r="7"/><circle cx="33" cy="38" r="3.4"/>' +
      '<circle cx="66" cy="36" r="2.8"/><circle cx="70" cy="62" r="3.2"/><circle cx="36" cy="66" r="2.6"/><circle cx="52" cy="28" r="2.2"/></g>'];
  };
  MARK.k = function () {
    return [rg('ss', [[0, '#2a2624', 0.8], [1, '#2a2624', 0]]), '<circle cx="40" cy="44" r="30" fill="url(#ss)"/><circle cx="62" cy="34" r="22" fill="url(#ss)"/>' +
      '<g fill="#ff8a2a"><circle cx="46" cy="60" r="3"/><circle cx="60" cy="54" r="2"/><circle cx="38" cy="52" r="1.6"/></g>'];
  };
  Art.fire = function () { var m = MARK.x(); return svg(100, 100, m[0], m[1]); };
  Art.splash = function () { var m = MARK.o(); return svg(100, 100, m[0], m[1]); };
  Art.smoke = function () { var m = MARK.k(); return svg(100, 100, m[0], m[1]); };

  /* ------------------------------------------------------------ the water */
  /* light on the water: thin bright arcs, wrapped around the edges so the tile repeats without a seam */
  Art.caustic = function (k) {
    var T = 240, st = { s: k ? 97 : 31 }, o = '', i, j;
    function rnd() { st.s = (st.s * 1103515245 + 12345) % 2147483648; return st.s / 2147483648; }
    for (i = 0; i < 17; i++) {
      var x = rnd() * T, y = rnd() * T, r = 18 + rnd() * 30, a0 = rnd() * 6.283, sweep = 1.2 + rnd() * 1.6;
      var ax = x + Math.cos(a0) * r, ay = y + Math.sin(a0) * r, bx = x + Math.cos(a0 + sweep) * r, by = y + Math.sin(a0 + sweep) * r;
      var d = 'M' + f(ax) + ' ' + f(ay) + 'A' + f(r) + ' ' + f(r) + ' 0 0 1 ' + f(bx) + ' ' + f(by);
      var ox = [0], oy = [0];
      if (x - r < 0) { ox.push(T); } if (x + r > T) { ox.push(-T); }
      if (y - r < 0) { oy.push(T); } if (y + r > T) { oy.push(-T); }
      for (j = 0; j < ox.length; j++) {
        for (var q = 0; q < oy.length; q++) { o += '<path d="' + d + '"' + (ox[j] || oy[q] ? ' transform="translate(' + ox[j] + ' ' + oy[q] + ')"' : '') + '/>'; }
      }
    }
    return svg(T, T, '', '<g fill="none" stroke="#d8f0ff" stroke-opacity="' + (k ? '.1' : '.13') + '" stroke-width="' + (k ? '2.2' : '3') + '" stroke-linecap="round">' + o + '</g>');
  };
  Art.compass = function () {
    var o = '<circle cx="100" cy="100" r="92" fill="none" stroke="#f2e3b0" stroke-width="2"/><circle cx="100" cy="100" r="80" fill="none" stroke="#f2e3b0" stroke-width="1"/>', i;
    for (i = 0; i < 72; i++) {
      var a = i * Math.PI / 36, r1 = i % 9 === 0 ? 70 : 76;
      o += '<path d="M' + f(100 + Math.cos(a) * r1) + ' ' + f(100 + Math.sin(a) * r1) + 'L' + f(100 + Math.cos(a) * 80) + ' ' + f(100 + Math.sin(a) * 80) + '" stroke="#f2e3b0" stroke-width="' + (i % 9 === 0 ? 2 : 1) + '"/>';
    }
    function star(len, wid, rot, fill) {
      var s = '';
      for (var k = 0; k < 4; k++) {
        var a = rot + k * Math.PI / 2, c = Math.cos(a), si = Math.sin(a), cl = Math.cos(a + Math.PI / 2), sl = Math.sin(a + Math.PI / 2);
        s += '<path d="M100 100L' + f(100 + cl * wid) + ' ' + f(100 + sl * wid) + 'L' + f(100 + c * len) + ' ' + f(100 + si * len) + 'Z" fill="' + fill + '"/>' +
          '<path d="M100 100L' + f(100 - cl * wid) + ' ' + f(100 - sl * wid) + 'L' + f(100 + c * len) + ' ' + f(100 + si * len) + 'Z" fill="' + fill + '" opacity=".55"/>';
      }
      return s;
    }
    o += star(56, 9, Math.PI / 4, '#cfa85a') + star(74, 12, -Math.PI / 2, '#f2e3b0');
    o += '<circle cx="100" cy="100" r="6" fill="#f2e3b0"/><path d="M93 14L93 2L107 14L107 2" fill="none" stroke="#f2e3b0" stroke-width="2.6"/>';
    return svg(200, 200, '', o);
  };

  Art.uri = function (s) {
    return 'data:image/svg+xml,' + s.replace(/"/g, '\'').replace(/%/g, '%25').replace(/#/g, '%23').replace(/\s+/g, ' ');
  };
  /* the set that goes to the phones in a `grid` view: one sheet (400 × 400) with the four ships and the three marks, and
     where each piece is on it [x, y, w, h] — one image, the shared gradients written once */
  Art.PIECES = { 4: [0, 0, 400, 100], 3: [0, 100, 300, 100], 2: [0, 200, 200, 100], 1: [0, 300, 100, 100], x: [300, 100, 100, 100], o: [200, 200, 100, 100], k: [300, 200, 100, 100] };
  Art.sheet = function () {
    var defs = shipDefs(false), body = '', k, p;
    for (k = 1; k <= 4; k++) { p = shipParts(k); defs += p.defs; body += '<g transform="translate(0 ' + (400 - k * 100) + ')">' + p.body + '</g>'; }
    ['x', 'o', 'k'].forEach(function (m) { var q = MARK[m](), at = Art.PIECES[m]; defs += q[0]; body += '<g transform="translate(' + at[0] + ' ' + at[1] + ')">' + q[1] + '</g>'; });
    return svg(400, 400, defs, body);
  };
  var phoneSet = null;
  Art.phone = function () {
    if (!phoneSet) {
      var P0 = Art.PIECES;
      phoneSet = { key: 'bs-1.1.0', sheet: Art.uri(Art.sheet()), size: [400, 400], ship: { 1: P0[1], 2: P0[2], 3: P0[3], 4: P0[4] }, x: P0.x, o: P0.o, k: P0.k };
    }
    return phoneSet;
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = Art; } else { root.Art = Art; }
})(this);
