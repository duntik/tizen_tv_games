/* «Тир» / Shooting Gallery — the pictures: every target, the crosshair and the scenery, as inline SVG strings
   (no image files, no fonts). Each picture is drawn in its own box; the game scales it to the target's size. */
var Art = (function () {
  'use strict';
  var A = {};
  function svg(w, h, body, cls) { return '<svg class="' + (cls || '') + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' + body + '</svg>'; }

  /* a duck in flight, facing right; `gold` / `dove` recolour it. The wing flaps with CSS (.tr-wing) */
  function bird(c) {
    return svg(120, 90,
      '<g class="tr-wing tr-wing--back"><path d="M52 44 C40 16 26 8 14 10 C26 22 34 36 40 50 Z" fill="' + c.wing2 + '"/></g>' +
      '<path d="M18 52 C20 38 40 34 62 38 C78 40 88 36 94 30 C104 28 112 34 110 42 C108 50 100 52 94 52 C86 62 66 70 44 68 C30 66 18 62 18 52 Z" fill="' + c.body + '"/>' +
      '<path d="M18 52 C10 50 4 44 6 40 C12 44 16 46 22 46 Z" fill="' + c.tail + '"/>' +
      (c.neck ? '<path d="M90 32 C94 30 100 30 104 32 L104 36 C100 35 95 35 91 37 Z" fill="' + c.neck + '"/>' : '') +
      '<path d="M108 38 L122 42 L108 46 Z" fill="' + c.beak + '"/>' +
      '<circle cx="101" cy="37" r="3.2" fill="#111"/><circle cx="102" cy="36" r="1" fill="#fff"/>' +
      '<g class="tr-wing"><path d="M48 46 C42 20 30 4 14 2 C24 20 30 36 36 52 C42 54 46 52 48 46 Z" fill="' + c.wing + '"/>' +
      '<path d="M44 44 C40 30 34 20 26 14" stroke="' + c.line + '" stroke-width="2" fill="none" opacity=".6"/></g>', 'tr-svg tr-bird');
  }
  A.duck = function () { return bird({ body: '#8a6a45', wing: '#6f5232', wing2: '#4d3a24', tail: '#3d2d1c', neck: '#f4f1e6', beak: '#e7a129', line: '#2c1f12' }); };
  A.dgold = function () { return bird({ body: '#f3c23c', wing: '#e0a11d', wing2: '#b57d10', tail: '#a06a0a', neck: '#fff3b8', beak: '#ff8a1a', line: '#7a4e06' }); };
  A.dove = function () { return bird({ body: '#f7f7f2', wing: '#e6e8ee', wing2: '#c9ccd6', tail: '#d7d9e0', neck: null, beak: '#f0a070', line: '#9aa0b0' }); };
  A.pigeon = function () { return bird({ body: '#9aa3b5', wing: '#7f889b', wing2: '#5d6577', tail: '#4e5566', neck: '#6fa58c', beak: '#3a3a3a', line: '#3d4352' }); };

  /* a clay disc seen from the side, a little tilted */
  A.clay = function (gold) {
    var a = gold ? '#ffd65a' : '#f07a2a', b = gold ? '#c99512' : '#b24d12', c = gold ? '#fff2b0' : '#ffb07a';
    return svg(120, 60,
      '<ellipse cx="60" cy="34" rx="56" ry="18" fill="' + b + '"/>' +
      '<ellipse cx="60" cy="28" rx="56" ry="18" fill="' + a + '"/>' +
      '<ellipse cx="60" cy="26" rx="34" ry="9" fill="' + c + '" opacity=".55"/>' +
      '<ellipse cx="60" cy="25" rx="14" ry="4" fill="' + b + '" opacity=".6"/>', 'tr-svg');
  };
  A.cgold = function () { return A.clay(true); };

  /* a bottle: colours green, brown, blue; gold: a golden bottle with a star label */
  A.bottle = function (v, gold) {
    var G = [['#3f8f4f', '#1f5a2c', '#9be3a9'], ['#8a5326', '#553016', '#e8b37f'], ['#3f7fa8', '#1f4d6e', '#a9dcf5']][v % 3];
    if (gold) { G = ['#f3c23c', '#b57d10', '#fff3b8']; }
    return svg(40, 110,
      '<path d="M15 2 H25 V10 C25 14 27 18 29 24 C34 32 36 38 36 46 V102 C36 106 33 108 29 108 H11 C7 108 4 106 4 102 V46 C4 38 6 32 11 24 C13 18 15 14 15 10 Z" fill="' + G[0] + '"/>' +
      '<path d="M15 2 H25 V7 H15 Z" fill="' + G[1] + '"/>' +
      '<rect x="6" y="58" width="28" height="26" rx="3" fill="' + (gold ? '#fff8dc' : '#f1e6c8') + '"/>' +
      (gold ? '<path d="M20 61 L22.6 67.5 L29.5 68 L24.2 72.4 L25.9 79 L20 75.4 L14.1 79 L15.8 72.4 L10.5 68 L17.4 67.5 Z" fill="#e0a11d"/>'
            : '<path d="M10 66 H30 M10 72 H26 M10 78 H22" stroke="#8b7a55" stroke-width="2.4"/>') +
      '<path d="M9 44 C9 38 11 34 14 30 V98 C11 98 9 96 9 92 Z" fill="' + G[2] + '" opacity=".45"/>', 'tr-svg');
  };
  A.bgold = function () { return A.bottle(0, true); };

  /* a ginger cat sitting on the shelf (a penalty target) */
  A.cat = function () {
    return svg(110, 100,
      '<path d="M86 86 C100 84 106 70 100 60" stroke="#c46a23" stroke-width="9" fill="none" stroke-linecap="round" class="tr-tail"/>' +
      '<ellipse cx="55" cy="72" rx="32" ry="26" fill="#e58a33"/>' +
      '<path d="M40 62 C44 70 46 80 44 96 M70 62 C66 70 64 80 66 96" stroke="#c46a23" stroke-width="5" fill="none" opacity=".7"/>' +
      '<ellipse cx="44" cy="96" rx="10" ry="5" fill="#f3b27a"/><ellipse cx="66" cy="96" rx="10" ry="5" fill="#f3b27a"/>' +
      '<circle cx="55" cy="38" r="24" fill="#e58a33"/>' +
      '<path d="M34 30 L36 8 L52 20 Z M76 30 L74 8 L58 20 Z" fill="#e58a33"/><path d="M38 24 L39 13 L47 20 Z M72 24 L71 13 L63 20 Z" fill="#f7b6b0"/>' +
      '<ellipse cx="46" cy="36" rx="5" ry="6.5" fill="#fff"/><ellipse cx="64" cy="36" rx="5" ry="6.5" fill="#fff"/>' +
      '<ellipse cx="47" cy="37" rx="2.4" ry="5" fill="#173"/><ellipse cx="65" cy="37" rx="2.4" ry="5" fill="#173"/>' +
      '<path d="M52 45 L58 45 L55 49 Z" fill="#d9556b"/><path d="M55 49 C53 53 49 53 47 51 M55 49 C57 53 61 53 63 51" stroke="#5a2c10" stroke-width="1.8" fill="none"/>' +
      '<path d="M40 46 L26 44 M40 49 L27 51 M70 46 L84 44 M70 49 L83 51" stroke="#fff3e0" stroke-width="1.6"/>', 'tr-svg tr-cat');
  };

  /* fairground tin: a flat tin duck on a stick, a star, the cardboard lady */
  A.tin = function () {
    return svg(100, 100,
      '<rect x="46" y="70" width="8" height="30" fill="#6f747c"/>' +
      '<circle cx="50" cy="46" r="40" fill="#d8dde3"/><circle cx="50" cy="46" r="40" fill="none" stroke="#8d949e" stroke-width="4"/>' +
      '<circle cx="50" cy="46" r="29" fill="#d8392b"/><circle cx="50" cy="46" r="19" fill="#f2f2ec"/><circle cx="50" cy="46" r="9" fill="#d8392b"/>' +
      '<path d="M22 24 C30 14 42 10 50 10" stroke="#fff" stroke-width="4" fill="none" opacity=".55" stroke-linecap="round"/>', 'tr-svg');
  };
  A.star = function () {
    return svg(100, 100,
      '<rect x="46" y="70" width="8" height="30" fill="#8a6a1c"/>' +
      '<path d="M50 4 L61.8 33.8 L94 36 L69 56.4 L77 88 L50 70.6 L23 88 L31 56.4 L6 36 L38.2 33.8 Z" fill="#f6c431" stroke="#b07c0c" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M50 20 L57 38 L76 40" stroke="#fff6c8" stroke-width="4" fill="none" opacity=".7" stroke-linecap="round"/>', 'tr-svg');
  };
  A.lady = function () {
    return svg(70, 125,
      '<rect x="31" y="104" width="8" height="21" fill="#6f747c"/>' +
      '<path d="M14 108 C16 80 20 64 26 56 H44 C50 64 54 80 56 108 Z" fill="#c85a9a"/>' +
      '<path d="M22 70 H48" stroke="#f6d3e6" stroke-width="3"/><path d="M19 86 H51" stroke="#f6d3e6" stroke-width="3"/>' +
      '<rect x="29" y="44" width="12" height="14" fill="#f2c9a5"/>' +
      '<circle cx="35" cy="30" r="15" fill="#f2c9a5"/>' +
      '<path d="M18 30 C16 12 30 6 38 8 C50 10 56 20 52 34 C50 26 44 20 36 20 C28 20 22 24 18 30 Z" fill="#7a3f1f"/>' +
      '<path d="M14 18 C22 12 48 12 58 18 C50 22 24 22 14 18 Z" fill="#3b5f9e"/><circle cx="52" cy="14" r="4" fill="#f6d3e6"/>' +
      '<circle cx="30" cy="31" r="2" fill="#222"/><circle cx="40" cy="31" r="2" fill="#222"/><path d="M31 38 C34 41 37 41 40 38" stroke="#b5476b" stroke-width="2" fill="none"/>' +
      '<path d="M26 60 C18 66 14 74 12 84 M44 60 C52 66 56 74 58 84" stroke="#f2c9a5" stroke-width="6" stroke-linecap="round" fill="none"/>', 'tr-svg');
  };

  A.target = function (kind, tg) {
    switch (kind) {
      case 'duck': return A.duck();
      case 'dgold': return A.dgold();
      case 'dove': return A.dove();
      case 'pigeon': return A.pigeon();
      case 'clay': return A.clay(false);
      case 'cgold': return A.clay(true);
      case 'bottle': return A.bottle(tg ? tg.id : 0, false);
      case 'bgold': return A.bottle(0, true);
      case 'cat': return A.cat();
      case 'tin': return A.tin();
      case 'star': return A.star();
      case 'lady': return A.lady();
    }
    return '';
  };

  /* the crosshair of a player (the colour comes from CSS: --pc) */
  A.cross = function () {
    return svg(100, 100,
      '<circle cx="50" cy="50" r="30" fill="none" stroke="rgba(0,0,0,.55)" stroke-width="10"/>' +
      '<circle cx="50" cy="50" r="30" fill="none" stroke="var(--pc)" stroke-width="5"/>' +
      '<path d="M50 4 V30 M50 70 V96 M4 50 H30 M70 50 H96" stroke="rgba(0,0,0,.55)" stroke-width="10" stroke-linecap="round"/>' +
      '<path d="M50 6 V30 M50 70 V94 M6 50 H30 M70 50 H94" stroke="var(--pc)" stroke-width="5" stroke-linecap="round"/>' +
      '<circle cx="50" cy="50" r="4.5" fill="var(--pc)" stroke="rgba(0,0,0,.6)" stroke-width="2"/>', 'tr-svg');
  };

  /* a revolver for the home screen */
  var gid = 0;      /* every copy has its own gradient ids: a gradient inside a hidden screen would not paint the others */
  A.revolver = function () {
    var n = ++gid;
    return svg(300, 180,
      '<defs><linearGradient id="trSteel' + n + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9ced6"/><stop offset=".5" stop-color="#8a929e"/><stop offset="1" stop-color="#4e5561"/></linearGradient>' +
      '<linearGradient id="trGrip' + n + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a8652b"/><stop offset="1" stop-color="#5a2f10"/></linearGradient></defs>' +
      '<rect x="120" y="40" width="172" height="24" rx="6" fill="url(#trSteel' + n + ')"/>' +
      '<rect x="120" y="66" width="120" height="12" rx="4" fill="#5a616c"/>' +
      '<rect x="284" y="30" width="8" height="12" rx="2" fill="#8a929e"/>' +
      '<rect x="78" y="32" width="66" height="56" rx="18" fill="url(#trSteel' + n + ')"/>' +
      '<path d="M86 48 H136 M86 60 H136 M86 72 H136" stroke="#4e5561" stroke-width="4"/>' +
      '<path d="M50 30 C66 20 88 22 96 34 L92 44 C82 38 70 38 60 42 Z" fill="#6b727e"/>' +
      '<path d="M40 86 C44 70 60 62 84 64 L112 70 C104 96 96 120 98 160 C88 172 60 174 46 166 C38 140 34 108 40 86 Z" fill="url(#trGrip' + n + ')"/>' +
      '<path d="M58 96 C66 92 80 92 90 96 M56 116 C64 112 80 112 88 116 M56 136 C64 132 78 132 86 136" stroke="#3d1e08" stroke-width="3" fill="none" opacity=".6"/>' +
      '<path d="M112 84 C118 100 132 104 144 98 L140 88 C132 92 122 90 118 80 Z" fill="#4e5561"/>' +
      '<circle cx="128" cy="90" r="9" fill="none" stroke="#4e5561" stroke-width="5"/>', 'tr-svg');
  };
  /* a round paper target (the home screen, the final screen) */
  A.bullseye = function () {
    return svg(200, 200,
      '<circle cx="100" cy="100" r="96" fill="#f3ead2" stroke="#3b2414" stroke-width="6"/>' +
      '<circle cx="100" cy="100" r="76" fill="none" stroke="#3b2414" stroke-width="4"/>' +
      '<circle cx="100" cy="100" r="56" fill="#c8362a"/><circle cx="100" cy="100" r="38" fill="#f3ead2"/>' +
      '<circle cx="100" cy="100" r="20" fill="#c8362a"/>' +
      '<circle cx="112" cy="84" r="6" fill="#1c1209"/><circle cx="84" cy="118" r="6" fill="#1c1209"/><circle cx="101" cy="99" r="6" fill="#1c1209"/>', 'tr-svg');
  };
  /* a sheriff's star (the podium) */
  A.badge = function () {
    return svg(120, 120,
      '<path d="M60 4 L72 38 L108 30 L84 58 L108 86 L72 80 L60 116 L48 80 L12 86 L36 58 L12 30 L48 38 Z" fill="#f2c14b" stroke="#a9771a" stroke-width="4" stroke-linejoin="round"/>' +
      '<circle cx="60" cy="4" r="6" fill="#f2c14b"/><circle cx="108" cy="30" r="6" fill="#f2c14b"/><circle cx="108" cy="86" r="6" fill="#f2c14b"/>' +
      '<circle cx="60" cy="116" r="6" fill="#f2c14b"/><circle cx="12" cy="86" r="6" fill="#f2c14b"/><circle cx="12" cy="30" r="6" fill="#f2c14b"/>' +
      '<circle cx="60" cy="60" r="20" fill="none" stroke="#a9771a" stroke-width="4"/>', 'tr-svg');
  };

  /* scenery: reeds, hills, mesas, a cactus */
  A.reeds = function () {
    var p = '', i, x;
    for (i = 0; i < 46; i++) {
      x = i * 43 + (i * 37) % 19;
      var h = 120 + (i * 53) % 110;
      p += '<path d="M' + x + ' 300 C' + (x + 6) + ' ' + (300 - h * 0.5) + ' ' + (x - 4) + ' ' + (300 - h * 0.8) + ' ' + (x + 8) + ' ' + (300 - h) + '" stroke="#1d2a1c" stroke-width="' + (5 + i % 3) + '" fill="none"/>';
      if (i % 3 === 0) { p += '<rect x="' + (x + 4) + '" y="' + (300 - h - 34) + '" width="11" height="38" rx="5" fill="#3a2416"/>'; }
    }
    return svg(1960, 300, p, 'tr-svg tr-reeds');
  };
  A.hills = function (c1, c2) {
    return svg(1920, 300, '<path d="M0 180 C200 110 380 150 560 120 C760 86 900 150 1100 110 C1300 70 1500 140 1700 100 C1800 84 1880 100 1920 110 V300 H0 Z" fill="' + c1 + '"/>' +
      '<path d="M0 240 C240 190 420 230 680 200 C900 176 1100 240 1340 210 C1560 184 1760 226 1920 200 V300 H0 Z" fill="' + c2 + '"/>', 'tr-svg tr-hills');
  };
  A.mesas = function () {
    return svg(1920, 360,
      '<path d="M60 360 V150 L110 120 H330 L370 150 V360 Z" fill="#b5563a"/><path d="M110 120 H330 L340 132 H100 Z" fill="#d2774f"/>' +
      '<path d="M720 360 V210 L760 190 H980 L1010 215 V360 Z" fill="#a84c33"/>' +
      '<path d="M1420 360 V120 L1460 90 H1640 L1690 120 V360 Z" fill="#b5563a"/><path d="M1460 90 H1640 L1652 104 H1448 Z" fill="#d2774f"/>' +
      '<path d="M0 300 C300 280 600 310 960 290 C1300 272 1600 300 1920 284 V360 H0 Z" fill="#d9a35e"/>', 'tr-svg tr-mesas');
  };
  A.cactus = function () {
    return svg(120, 220, '<path d="M50 220 V40 C50 24 70 24 70 40 V220 Z M50 130 H30 C20 130 16 124 16 114 V70 C16 58 32 58 32 70 V110 H50 Z M70 110 H86 V80 C86 68 102 68 102 80 V116 C102 126 96 130 88 130 H70 Z" fill="#3f7a3a"/>' +
      '<path d="M60 44 V210" stroke="#2c5a29" stroke-width="3"/>', 'tr-svg tr-cactus');
  };

  return A;
})();
