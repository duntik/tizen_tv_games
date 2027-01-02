/* «Крестики-нолики Ultimate» — the pictures as SVG (global UtArt, also a Node module): crosses in blue ballpoint and
   noughts in red, each in three hand-drawn variants, the big marks over a won board, a pencil ring for the last move,
   the hand-drawn lines of the big board, the title picture. Used as data: URIs in one style sheet (ui.js), so
   nothing is fetched and gradient ids never clash. */
var UtArt = (function () {
  'use strict';
  var A = {};
  A.INK_X = '#1f4ea3';
  A.INK_O = '#cf3b2a';
  function svg(w, h, body) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">' + body + '</svg>'; }
  A.uri = function (s) { return 'data:image/svg+xml,' + encodeURIComponent(s); };
  /* a cross: two strokes, each a little curved, the second one crossing a bit off the middle */
  var XS = [
    ['M22 20 C40 38 62 60 80 80', 'M79 21 C60 41 40 61 21 80'],
    ['M24 24 C42 40 60 58 78 78', 'M76 19 C58 40 41 60 24 82'],
    ['M19 23 C38 41 57 61 81 77', 'M80 24 C62 42 43 58 22 79']
  ];
  function xBody(k, ink, w) {
    var p = XS[(k || 0) % 3], c = ink || A.INK_X, sw = w || 9;
    return '<g fill="none" stroke="' + c + '" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="' + p[0] + '" stroke-width="' + sw + '"/><path d="' + p[1] + '" stroke-width="' + sw + '"/></g>';
  }
  A.x = function (k, ink, w) { return svg(100, 100, xBody(k, ink, w)); };
  /* a nought: one stroke round, not quite closed, with the end running over the start */
  var OS = [
    'M56 18 C30 14 14 36 18 58 C22 80 46 88 64 80 C82 72 88 48 78 32 C72 22 60 17 46 20',
    'M50 17 C26 18 15 40 19 60 C23 79 43 87 61 83 C80 78 88 57 83 38 C79 24 66 16 54 19',
    'M60 20 C36 12 16 32 17 54 C18 76 40 88 60 83 C80 77 88 54 80 35 C75 24 64 18 48 22'
  ];
  function oBody(k, ink, w) {
    return '<path d="' + OS[(k || 0) % 3] + '" fill="none" stroke="' + (ink || A.INK_O) + '" stroke-width="' + (w || 8.5) + '" stroke-linecap="round"/>';
  }
  A.o = function (k, ink, w) { return svg(100, 100, oBody(k, ink, w)); };
  /* the big mark over a won board: the same hand, thicker, a little translucent */
  A.bigX = function () { return svg(100, 100, '<g opacity=".88">' + xBody(1, A.INK_X, 7) + '</g>'); };
  A.bigO = function () { return svg(100, 100, '<g opacity=".88">' + oBody(2, A.INK_O, 6.5) + '</g>'); };
  /* the ring around the last move: a pencil circle drawn twice */
  A.ring = function () {
    return svg(100, 100, '<g fill="none" stroke="#3d3a34" stroke-linecap="round" opacity=".55">' +
      '<path d="M50 6 C22 5 6 26 7 50 C8 76 30 94 52 93 C76 92 94 72 93 48 C92 24 72 7 46 9" stroke-width="3.2"/>' +
      '<path d="M44 8 C18 12 5 34 9 56 C13 80 38 95 60 90" stroke-width="1.6" opacity=".7"/></g>');
  };
  /* the big board's lines: two across and two down, drawn by hand with a marker (a slight wobble) */
  A.grid = function (n) {
    var L = n === 3 ? 100 : 300, a = L / 3, b = 2 * L / 3, w = n === 3 ? 2.6 : 5.6, s = L / 300;
    function line(d) { return '<path d="' + d + '" stroke-width="' + w + '"/>'; }
    return svg(L, L, '<g fill="none" stroke="#2f2b26" stroke-linecap="round" opacity=".92">' +
      line('M' + (a - 1 * s) + ' ' + 4 * s + ' C' + (a + 2 * s) + ' ' + L * 0.3 + ' ' + (a - 2 * s) + ' ' + L * 0.66 + ' ' + (a + 1 * s) + ' ' + (L - 5 * s)) +
      line('M' + (b + 1 * s) + ' ' + 5 * s + ' C' + (b - 2 * s) + ' ' + L * 0.35 + ' ' + (b + 2 * s) + ' ' + L * 0.7 + ' ' + (b - 1 * s) + ' ' + (L - 4 * s)) +
      line('M' + 5 * s + ' ' + (a + 1 * s) + ' C' + L * 0.33 + ' ' + (a - 2 * s) + ' ' + L * 0.66 + ' ' + (a + 2 * s) + ' ' + (L - 4 * s) + ' ' + (a - 1 * s)) +
      line('M' + 4 * s + ' ' + (b - 1 * s) + ' C' + L * 0.3 + ' ' + (b + 2 * s) + ' ' + L * 0.7 + ' ' + (b - 2 * s) + ' ' + (L - 5 * s) + ' ' + (b + 1 * s)) + '</g>');
  };
  /* a small board's lines: thin pencil */
  A.small = function () {
    return svg(90, 90, '<g fill="none" stroke="#6b6458" stroke-linecap="round" stroke-width="1.4" opacity=".75">' +
      '<path d="M30 3 C31 30 29 60 30 87"/><path d="M60 3 C59 30 61 60 60 87"/><path d="M3 30 C30 31 60 29 87 30"/><path d="M3 60 C30 59 60 61 87 60"/></g>');
  };
  /* the title picture: the big board's lines, a small board's lines in each square, a few marks and a won board */
  A.logo = function () {
    var out = '', k = 0, r, c, sm = A.small().replace(/^<svg[^>]*>|<\/svg>$/g, ''), gr = A.grid(9).replace(/^<svg[^>]*>|<\/svg>$/g, '');
    var marks = { 0: 'x', 2: 'o', 4: 'X', 6: 'o', 8: 'x' };
    for (r = 0; r < 3; r++) {
      for (c = 0; c < 3; c++) {
        var b = r * 3 + c, x = c * 100 + 8, y = r * 100 + 8;
        out += '<g transform="translate(' + x + ' ' + y + ') scale(.93)">' + sm;
        if (marks[b] === 'X') { out += '<g transform="translate(-2 -2) scale(.94)">' + xBody(1, A.INK_X, 8) + '</g>'; }
        else if (marks[b]) { out += '<g transform="translate(' + (30 * (k % 3)) + ' ' + (30 * ((k + 1) % 3)) + ') scale(.3)">' + (marks[b] === 'o' ? oBody(k, A.INK_O, 12) : xBody(k, A.INK_X, 13)) + '</g>'; k++; }
        out += '</g>';
      }
    }
    return svg(300, 300, gr + out);
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = A; }
  return A;
})();
