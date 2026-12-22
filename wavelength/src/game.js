/* «Одной волной» — TV screens, remote control and phones (party hub). Rules: engine.js (Volna); cards: cards.js.
   Secrecy rule: the target is put into the TV DOM only (a) at the reveal, (b) in the «без телефонов» flow after the
   «Отвернитесь» screen, for the show time, and it is removed again when hidden. On phones it goes to the psychic only. */
(function () {
  'use strict';

  TV.init({ id: 'volna', title: 'Одной волной' });

  var K = TV.KEY;
  var DEFS = {};
  function screen(name, def) {
    var render = def.render, onShow = def.onShow;
    def.render = function (root, params) { look(name); return render.call(this, root, params); };
    def.onShow = function (root, params) { look(name); if (onShow) { return onShow.call(this, root, params); } };
    DEFS[name] = def;
    TV.screen(name, def);
  }
  function currentDef() { var c = TV.current(); return c ? DEFS[c.name] : null; }
  function el(tag, cls, content, parent) { return TV.el(tag, cls, content, parent); }
  function now() { return Date.now(); }
  function rng() { return Math.random(); }
  function focusable(node, id, autofocus) {
    node.setAttribute('data-focus', '');
    if (id) { node.setAttribute('data-id', id); }
    if (autofocus) { node.setAttribute('data-autofocus', ''); }
    return node;
  }
  function btn(label, fn, cls, id, autofocus) { return TV.button(label, fn, cls, { id: id, autofocus: !!autofocus }); }
  function pts(n) { return n + ' ' + Volna.plural(n, 'очко', 'очка', 'очков'); }
  function teamName(t) { return Volna.TEAMS[t].name; }
  function q(s) { return '«' + s + '»'; }

  var SETS = VOLNA_CARDS.sets;

  /* ----------------------------------------------------------------- prefs */
  function loadPrefs() {
    var p = TV.store.get('prefs', null) || {};
    var ny = Volna.cfgWith(p.cfgNY || { set: 'newyear' });
    ny.festive = true;
    return { cfg: Volna.cfgWith(p.cfg), cfgNY: ny, lteams: p.lteams && typeof p.lteams === 'object' ? p.lteams : {} };
  }
  var prefs = loadPrefs();
  function savePrefs() { TV.store.set('prefs', prefs); }
  var lobbyFest = false;                  /* the lobby was opened from the New Year tile */
  function lobbyCfg() {
    var c = lobbyFest ? prefs.cfgNY : prefs.cfg;
    if (c.set === 'newyear' && !nyVisible()) { c.set = 'classic'; }
    c.festive = lobbyFest;
    return c;
  }

  /* ---------------------------------------------------------- New Year mode */
  var NY_MODES = { auto: 'авто', on: 'всегда', off: 'выключен' };
  var NY_NEXT = { auto: 'on', on: 'off', off: 'auto' };
  function nyMode() { var m = TV.store.get('nymode', 'auto'); return NY_MODES[m] ? m : 'auto'; }
  function today() {
    /* test hook: window.VOLNA_TODAY = 'YYYY-MM-DD' pretends the TV clock shows that day */
    var f = window.VOLNA_TODAY, m = typeof f === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(f) : null;
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0) : new Date();
  }
  function nyVisible() { var m = nyMode(); return m === 'on' || (m === 'auto' && Volna.inSeason(today())); }
  function snowOn() { return TV.store.get('snow', true) !== false; }
  function setChoices() {
    var out = [];
    for (var i = 0; i < Volna.SET_CHOICES.length; i++) {
      if (Volna.SET_CHOICES[i] !== 'newyear' || nyVisible()) { out.push(Volna.SET_CHOICES[i]); }
    }
    return out;
  }

  var lookLayer = null, lookKey = null;
  function festiveScreen(name) {
    if (name === 'lobby') { return lobbyFest; }
    if (name === 'game' || name === 'result') { return !!(G && G.cfg.festive); }
    return false;
  }
  function look(name) {
    var on = festiveScreen(name), snow = on && snowOn(), key = on + ':' + snow;
    var stageEl = document.querySelector('.tv-stage');
    if (!stageEl || key === lookKey) { return; }
    lookKey = key;
    stageEl.classList.toggle('is-ny', on);
    if (lookLayer) { lookLayer.parentNode.removeChild(lookLayer); lookLayer = null; }
    if (!on) { return; }
    lookLayer = el('div', 'ny-layer');
    lookLayer.setAttribute('aria-hidden', 'true');
    lookLayer.innerHTML = ART.garland + (snow ? snowHtml(32, 'ny-flake') : '');
    stageEl.insertBefore(lookLayer, stageEl.firstChild);
  }
  function snowHtml(n, cls, small) {
    var out = '', r = TV.rng(20261231);
    for (var i = 0; i < n; i++) {
      var size = small ? 4 + Math.floor(r() * 3) * 2 : 6 + Math.floor(r() * 4) * 3;
      out += '<i class="' + cls + ' ' + cls + '--' + (i % 3) + '" style="left:' + ((i + r()) / n * 100).toFixed(2) + '%;width:' + size +
        'px;height:' + size + 'px;opacity:' + ((small ? 0.3 : 0.35) + r() * 0.45).toFixed(2) + ';animation-duration:' +
        (11 + r() * 10).toFixed(1) + 's;animation-delay:' + (-r() * 21).toFixed(1) + 's"></i>';
    }
    return out;
  }

  /* ----------------------------------------------------------------- stats */
  function loadStats() {
    var s = TV.store.get('stats', null) || {};
    return { games: s.games || 0, turns: s.turns || 0, bulls: s.bulls || 0, coopBest: s.coopBest || 0, wins: s.wins instanceof Array ? s.wins : [0, 0] };
  }
  var stats = loadStats();
  function saveStats() { TV.store.set('stats', stats); }

  /* ------------------------------------------------------------------- art */
  var ART = {};
  function polar(cx, cy, r, v) { var a = Math.PI * (1 - v / 100); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; }
  function f1(n) { return n.toFixed(1); }
  /* annular sector between values a..b (0..100), radii r0..r1 (r0 = 0 → a pie wedge) */
  function sector(cx, cy, r0, r1, a, b) {
    var p1 = polar(cx, cy, r1, a), p2 = polar(cx, cy, r1, b), d = 'M' + f1(p1[0]) + ' ' + f1(p1[1]) + ' A' + r1 + ' ' + r1 + ' 0 0 1 ' + f1(p2[0]) + ' ' + f1(p2[1]);
    if (r0 > 0) {
      var p3 = polar(cx, cy, r0, b), p4 = polar(cx, cy, r0, a);
      d += ' L' + f1(p3[0]) + ' ' + f1(p3[1]) + ' A' + r0 + ' ' + r0 + ' 0 0 0 ' + f1(p4[0]) + ' ' + f1(p4[1]) + 'Z';
    } else {
      d += ' L' + cx + ' ' + cy + 'Z';
    }
    return d;
  }
  ART.radio = (function () {
    var s = '<svg viewBox="0 0 560 420" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="hwood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a5a2e"/><stop offset="1" stop-color="#5a3018"/></linearGradient>' +
      '<linearGradient id="hbrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d08a"/><stop offset="1" stop-color="#b17d33"/></linearGradient></defs>' +
      '<g fill="none" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" opacity=".9">' +
      '<path d="M452 60 Q474 38 452 16" opacity=".55"/><path d="M478 78 Q514 38 478 -2" opacity=".35"/></g>' +
      '<path d="M430 92 L452 38" stroke="#c9a15b" stroke-width="7" stroke-linecap="round"/><circle cx="452" cy="36" r="9" fill="url(#hbrass)"/>' +
      '<ellipse cx="280" cy="404" rx="230" ry="12" fill="#000" opacity=".4"/>' +
      '<rect x="64" y="380" width="46" height="20" rx="6" fill="#3a1f0e"/><rect x="450" y="380" width="46" height="20" rx="6" fill="#3a1f0e"/>' +
      '<rect x="20" y="90" width="520" height="298" rx="54" fill="url(#hwood)"/>' +
      '<rect x="20" y="90" width="520" height="30" rx="15" fill="#fff" opacity=".08"/>' +
      '<rect x="48" y="118" width="464" height="244" rx="34" fill="#2a170c"/>' +
      '<rect x="70" y="140" width="176" height="200" rx="24" fill="#c9a46a"/>';
    for (var x = 86; x < 236; x += 14) { s += '<rect x="' + x + '" y="152" width="6" height="176" rx="3" fill="#8a6436" opacity=".7"/>'; }
    s += '<path d="' + sector(392, 282, 0, 112, 0, 100) + '" fill="#f6e8c8"/>';
    for (var v = 0; v <= 100; v += 5) {
      var a = polar(392, 282, 112, v), b = polar(392, 282, v % 25 === 0 ? 92 : 100, v);
      s += '<line x1="' + f1(a[0]) + '" y1="' + f1(a[1]) + '" x2="' + f1(b[0]) + '" y2="' + f1(b[1]) + '" stroke="#6b4a2a" stroke-width="' + (v % 25 === 0 ? 4 : 2.5) + '"/>';
    }
    s += '<path d="' + sector(392, 282, 0, 88, 60, 80) + '" fill="#3cc8b4"/>' +
      '<path d="' + sector(392, 282, 0, 88, 64, 76) + '" fill="#f4b63f"/>' +
      '<path d="' + sector(392, 282, 0, 88, 68, 72) + '" fill="#e4572e"/>';
    var n = polar(392, 282, 104, 66);
    s += '<line x1="392" y1="282" x2="' + f1(n[0]) + '" y2="' + f1(n[1]) + '" stroke="#d23b2a" stroke-width="7" stroke-linecap="round"/>' +
      '<circle cx="392" cy="282" r="16" fill="url(#hbrass)"/>' +
      '<rect x="270" y="286" width="244" height="10" fill="#2a170c"/>' +
      '<circle cx="330" cy="322" r="20" fill="url(#hbrass)"/><circle cx="454" cy="322" r="20" fill="url(#hbrass)"/>' +
      '<line x1="330" y1="322" x2="330" y2="306" stroke="#6b4a2a" stroke-width="5" stroke-linecap="round"/>' +
      '<line x1="454" y1="322" x2="466" y2="312" stroke="#6b4a2a" stroke-width="5" stroke-linecap="round"/></svg>';
    return s;
  })();
  ART.flake = (function () {
    var arms = '';
    for (var a = 0; a < 6; a++) {
      arms += '<g transform="rotate(' + (a * 60) + ' 36 36)"><path d="M36 36 V6 M36 15 L28 8 M36 15 L44 8 M36 25 L29 19 M36 25 L43 19"/></g>';
    }
    return '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round">' +
      arms + '<circle cx="36" cy="36" r="5" fill="currentColor" stroke="none"/></svg>';
  })();
  ART.garland = (function () {
    var colors = ['#ff4f5e', '#ffd36b', '#2fcf7a', '#4c93ff'], wire = 'M0 8', bulbs = '', n = 0;
    for (var x = 0; x < 1920; x += 240) {
      wire += ' Q' + (x + 120) + ' 46 ' + (x + 240) + ' 8';
      for (var k = 1; k <= 3; k++) {
        var t = k / 4, bx = x + 240 * t, by = 8 * (1 - t) * (1 - t) + 2 * (1 - t) * t * 46 + t * t * 8;
        bulbs += '<g transform="translate(' + bx.toFixed(1) + ' ' + by.toFixed(1) + ')"><rect x="-5" y="-2" width="10" height="9" rx="2" fill="#3a3646"/>' +
          '<ellipse cx="0" cy="17" rx="9" ry="12" fill="' + colors[n % colors.length] + '"/></g>';
        n++;
      }
    }
    return '<svg class="ny-garland" viewBox="0 0 1920 66" xmlns="http://www.w3.org/2000/svg"><path d="' + wire +
      '" fill="none" stroke="#2c5a3a" stroke-width="4"/>' + bulbs + '</svg>';
  })();
  ART.teams = '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round">' +
    '<path d="M6 40 Q16 18 26 40 T46 40 T66 40"/><path d="M6 58 Q11 48 16 58 T26 58 T36 58 T46 58 T56 58 T66 58" opacity=".6"/></svg>';
  ART.coop = '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="currentColor"><circle cx="18" cy="24" r="9"/><circle cx="54" cy="24" r="9"/>' +
    '<circle cx="36" cy="16" r="9"/><path d="M4 60 Q6 40 18 40 Q30 40 32 60Z M40 60 Q42 40 54 40 Q66 40 68 60Z M22 52 Q24 32 36 32 Q48 32 50 52Z"/></svg>';
  ART.resume = '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="currentColor"><path d="M22 12 L60 36 L22 60Z"/></svg>';
  function art(cls, svg, parent) { var d = el('div', cls, null, parent); d.innerHTML = svg; return d; }

  /* -------------------------------------------------------------- the dial */
  /* geometry (px inside .dial, 1000x590): centre (500,500); window r=400; scale ring 400..470; brass rim 470..500 */
  var DC = 500, R_WIN = 400, R_SCALE = 470, R_RIM = 500;
  var PAIRS = [['#2f86a6', '#e0743a'], ['#5d9450', '#d9a531'], ['#7a5aa6', '#e2584e'], ['#2d8b7a', '#e8a13a'],
    ['#3d6fb6', '#d9603b'], ['#a04f7c', '#e0b13c'], ['#4a7fa0', '#c8553d'], ['#6c8a3a', '#d07a35']];
  function pairOf(card) {
    var key = card && card.key ? card.key : '', h = 0;
    for (var i = 0; i < key.length; i++) { h = (h * 31 + key.charCodeAt(i)) % 9973; }
    return PAIRS[h % PAIRS.length];
  }
  var dialSeq = 0;
  function makeDial(parent) {
    var id = 'dg' + (++dialSeq);
    var box = el('div', 'dial', null, parent);
    var s = '<svg class="dial-face" viewBox="0 0 1000 590" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2f86a6"/><stop offset="1" stop-color="#e0743a"/></linearGradient>' +
      '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2cf86"/><stop offset="1" stop-color="#9b6a2b"/></linearGradient></defs>' +
      '<path d="' + sector(DC, DC, R_SCALE, R_RIM, 0, 100) + '" fill="url(#' + id + 'b)"/>' +
      '<path d="' + sector(DC, DC, R_WIN, R_SCALE, 0, 100) + '" fill="#f4e6c6"/>' +
      '<path d="' + sector(DC, DC, R_SCALE - 16, R_SCALE - 4, 0, 100) + '" fill="url(#' + id + ')" class="dial-spectrum"/>';
    for (var v = 0; v <= 100; v += 2) {
      var major = v % 10 === 0, a = polar(DC, DC, R_SCALE - 18, v), b = polar(DC, DC, major ? R_SCALE - 38 : R_SCALE - 28, v);
      s += '<line x1="' + f1(a[0]) + '" y1="' + f1(a[1]) + '" x2="' + f1(b[0]) + '" y2="' + f1(b[1]) + '" stroke="#5a3d22" stroke-width="' + (major ? 4 : 2) + '"/>';
    }
    for (v = 10; v <= 90; v += 10) {
      var p = polar(DC, DC, R_WIN + 14, v);
      s += '<text x="' + f1(p[0]) + '" y="' + f1(p[1] + 10) + '" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="30" fill="#6b4a2a">' + v + '</text>';
    }
    s += '<rect x="0" y="500" width="1000" height="16" rx="8" fill="#3a2414"/></svg>';
    box.innerHTML = s;
    var win = el('div', 'dial-window', null, box);
    var tgt = el('div', 'dial-target', null, win);
    var cover = el('div', 'dial-cover', null, win);
    var shade = el('div', 'dial-shade', null, win);
    var needleWrap = el('div', 'dial-needle', null, box);
    el('i', 'dial-needle-bar', null, needleWrap);
    var nums = el('div', 'dial-nums', null, box);       /* band numbers sit above the needle so it never hides them */
    var knob = el('div', 'dial-knob', null, box);
    var read = el('div', 'dial-read', '50', knob);
    var flag = el('div', 'dial-flag', null, box);
    var d = {
      el: box, needle: -1,
      setNeedle: function (v) {
        if (v === d.needle) { return; }
        d.needle = v;
        needleWrap.style.transform = 'rotate(' + (v * 1.8 - 90).toFixed(1) + 'deg)';
        read.textContent = String(v);
      },
      setCard: function (card) {
        var pr = pairOf(card), stops = box.querySelectorAll('#' + id + ' stop');
        stops[0].setAttribute('stop-color', pr[0]); stops[1].setAttribute('stop-color', pr[1]);
        return pr;
      },
      /* put the target bands under the cover (only when it may be seen) */
      showTarget: function (t) {
        var n = '', h = '<svg viewBox="0 0 800 400" xmlns="http://www.w3.org/2000/svg">', bands = Volna.BANDS, col = { 2: '#3cc8b4', 3: '#f4b63f', 4: '#e4572e' };
        for (var i = bands.length - 1; i >= 0; i--) {
          var a = Math.max(0, t - bands[i].half - 0.5), b = Math.min(100, t + bands[i].half + 0.5);
          h += '<path d="' + sector(400, 400, 0, 400, a, b) + '" fill="' + col[bands[i].pts] + '" stroke="#f4e6c6" stroke-width="2"/>';
        }
        for (i = 0; i < bands.length; i++) {
          var lo = i ? bands[i - 1].half : -bands[0].half, mid = i ? (lo + bands[i].half) / 2 + 0.5 : 0;
          var sides = i ? [t - mid, t + mid] : [t];
          for (var k = 0; k < sides.length; k++) {
            if (sides[k] < 1 || sides[k] > 99) { continue; }
            var p = polar(400, 400, 350, sides[k]);
            n += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="25" fill="#f4e6c6" stroke="' + col[bands[i].pts] + '" stroke-width="4"/>' +
              '<text x="' + f1(p[0]) + '" y="' + f1(p[1] + 13) + '" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#2a170c">' + bands[i].pts + '</text>';
          }
        }
        tgt.innerHTML = h + '</svg>';
        nums.innerHTML = '<svg viewBox="0 0 800 400" xmlns="http://www.w3.org/2000/svg">' + n + '</svg>';
        nums.classList.remove('is-on'); void nums.offsetWidth; nums.classList.add('is-on');
        tgt.setAttribute('data-target', '');
      },
      hideTarget: function () { tgt.innerHTML = ''; nums.innerHTML = ''; nums.classList.remove('is-on'); tgt.removeAttribute('data-target'); },
      open: function (on, instant) {
        if (instant) { box.classList.add('is-instant'); }
        box.classList.toggle('is-open', !!on);
        if (instant) { void box.offsetWidth; box.classList.remove('is-instant'); }
      },
      /* highlight one side of the needle (the bet) */
      shade: function (side, color) {
        if (!side) { shade.innerHTML = ''; return; }
        var v = d.needle, a = side === 'left' ? 0 : v, b = side === 'left' ? v : 100;
        if (b - a < 0.5) { shade.innerHTML = ''; return; }
        shade.innerHTML = '<svg viewBox="0 0 800 400" xmlns="http://www.w3.org/2000/svg"><path d="' + sector(400, 400, 0, 400, a, b) +
          '" fill="' + color + '" opacity=".55"/></svg>';
      },
      flag: function (text, side) {
        flag.textContent = text || '';
        flag.className = 'dial-flag' + (text ? ' is-on' : '') + (side ? ' dial-flag--' + side : '');
      }
    };
    d.setNeedle(50);
    return d;
  }

  /* =================================================================== hub */
  var hub = { state: 'checking', room: null, code: '', joinUrl: '', link: '' };
  function phonesUsable() { return !!(hub.room && hub.code && hub.link !== 'offline'); }
  function notify() { var d = currentDef(); if (d && d.onHub) { d.onHub(); } }

  function hubCheck(done) {
    if (!window.Party) { hub.state = 'off'; notify(); if (done) { done(false); } return; }
    if (hub.state !== 'on') { hub.state = 'checking'; notify(); }
    Party.available(function (ok) {
      if (ok) { hub.state = 'on'; if (!hub.room) { openRoom(); } }
      else if (!hub.room) { hub.state = 'off'; }
      notify();
      if (done) { done(ok); }
    });
  }

  function openRoom() {
    hub.room = Party.host({ game: 'volna', title: 'Одной волной' }, {
      onReady: function (info) {
        hub.joinUrl = info.joinUrl;
        var saved = TV.store.get('game', null), was = hub.code;
        if ((saved && saved.code && saved.code !== info.code) || (was && was !== info.code)) {
          /* the hub lost the room: players come back with new ids → they join again as new players */
          if (G) { var ids = G.order.slice(); for (var i = 0; i < ids.length; i++) { Volna.removePlayer(G, ids[i]); } }
          prefs.lteams = {}; savePrefs();
          if (was) { TV.toast('Комната пересоздана — подключите телефоны по новому коду'); }
        }
        hub.code = info.code;
        sent = {};
        changed();
      },
      onJoin: function (p) { joined(p); },
      onRejoin: function (p) { joined(p); },
      onLeave: function (p) {
        if (p.gone) { dropPlayer(p.id); }
        changed();
      },
      onPlayers: function () { sent = {}; changed(); },
      onEvent: onPhoneEvent,
      onStatus: function (s) { hub.link = s; notify(); changed(); },
      onError: function () { /* onStatus tells the screens */ }
    });
  }

  function roomPlayers() {
    var out = [], list = hub.room ? hub.room.players() : [];
    for (var i = 0; i < list.length; i++) { if (!list[i].gone) { out.push(list[i]); } }
    return out;
  }
  function online(pid) { var p = hub.room && hub.room.player(pid); return !!(p && p.online !== false && !p.gone && hub.link !== 'offline'); }
  function nameOf(pid) {
    if (G && G.P[pid]) { return G.P[pid].name; }
    var p = hub.room && hub.room.player(pid);
    return p ? p.name : '?';
  }
  function hubLabel() {
    if (hub.state === 'checking') { return 'Ищем хаб…'; }
    if (!phonesUsable()) { return 'Без телефонов'; }
    var n = 0, list = roomPlayers();
    for (var i = 0; i < list.length; i++) { if (list[i].online !== false) { n++; } }
    return n ? 'Телефонов: ' + n : 'Хаб на связи';
  }
  /* team of a lobby player (before the game) */
  function lobbyTeam(pid) {
    var t = prefs.lteams[pid];
    if (t === 0 || t === 1) { return t; }
    var c = [0, 0], list = roomPlayers();
    for (var i = 0; i < list.length; i++) { var x = prefs.lteams[list[i].id]; if (x === 0 || x === 1) { c[x]++; } }
    t = c[1] < c[0] ? 1 : 0;
    prefs.lteams[pid] = t; savePrefs();
    return t;
  }

  /* ================================================================== game */
  var G = null;           /* Volna state of the running game (persisted) */
  var inGame = false;
  var live = freshLive();
  function freshLive() { return { tvStep: 'away', showUntil: 0, revealAt: 0, revealed: false, num: {}, confirm: {}, digits: '', digitsAt: 0 }; }
  var dirty = false;

  function save() { if (G && inGame) { TV.store.set('game', { code: hub.code, G: G }); } }
  function savedGame() {
    var s = TV.store.get('game', null);
    return s && s.G && s.G.v === 1 && s.G.card && s.G.phase !== 'over' ? s : null;
  }

  function changed() {
    save();
    phonesDirty = true;
    dirty = true;
    flushPaint();
  }
  function flushPaint() {
    if (!dirty || TV.dialogOpen()) { return; }
    dirty = false;
    var d = currentDef();
    if (d && d.onState) { d.onState(); }
  }

  function joined(p) {
    if (G && inGame && G.phase !== 'over') {
      if (!G.P[p.id] || G.P[p.id].gone) {
        var was = !!G.P[p.id];
        var pl = Volna.addPlayer(G, p, G.P[p.id] ? G.P[p.id].team : undefined);
        if (!was) { TV.toast(p.name + ' в игре' + (G.cfg.mode === 'teams' ? ' — команда ' + q(teamName(pl.team)) : '')); }
      } else if (G.P[p.id].name !== p.name) { G.P[p.id].name = p.name; }
    } else if (prefs.cfg && !G) {
      lobbyTeam(p.id);
    }
    changed();
  }
  function dropPlayer(pid) {
    delete prefs.lteams[pid]; savePrefs();
    if (G && G.P[pid]) { Volna.removePlayer(G, pid); }
    delete sent[pid];
    changed();
  }
  function kick(pid) {
    if (hub.room) { hub.room.kick(pid); }
    dropPlayer(pid);
  }

  function recentCards() { var r = TV.store.get('recent', []); return r instanceof Array ? r : []; }
  function rememberCard(key) {
    var r = recentCards();
    if (r.indexOf(key) < 0) { r.push(key); }
    if (r.length > 160) { r = r.slice(r.length - 160); }
    TV.store.set('recent', r);
  }

  function startGame(again) {
    var cfg, teamsOf = {};
    if (again && G) {
      cfg = Volna.copy(G.cfg);
      for (var id in G.P) { if (G.P.hasOwnProperty(id) && !G.P[id].gone) { teamsOf[id] = G.P[id].team; } }
    } else {
      cfg = Volna.copy(lobbyCfg());
      for (var k in prefs.lteams) { if (prefs.lteams.hasOwnProperty(k)) { teamsOf[k] = prefs.lteams[k]; } }
    }
    G = Volna.newGame(cfg, SETS, rng, recentCards());
    var list = roomPlayers();
    for (var i = 0; i < list.length; i++) { Volna.addPlayer(G, list[i], cfg.mode === 'teams' ? (teamsOf[list[i].id] === 1 ? 1 : teamsOf[list[i].id] === 0 ? 0 : undefined) : 0); }
    G.turn = again && cfg.mode === 'teams' ? Math.floor(rng() * 2) : 0;
    Volna.startTurn(G, SETS, rng, online);
    rememberCard(G.card.key);
    live = freshLive();
    inGame = true;
    stats.games++; saveStats();
    save();
    if (again) { TV.replace('game'); } else { TV.go('game'); }
    TV.sfx('ok');
    changed();
  }
  function resumeGame() {
    var s = savedGame();
    if (!s) { return; }
    G = s.G;
    if (hub.code && s.code && s.code !== hub.code) {
      var ids = G.order.slice();
      for (var i = 0; i < ids.length; i++) { Volna.removePlayer(G, ids[i]); }
    }
    if (G.phase === 'prep' && G.show === 'phone' && (!G.psychic || !online(G.psychic))) { /* keep: the TV offers «цель на ТВ» */ }
    live = freshLive();
    live.revealed = true;
    inGame = true;
    TV.go('game');
    changed();
  }
  function leaveGame(keep) {
    inGame = false;
    if (!keep) { G = null; TV.store.remove('game'); }
    live = freshLive();
    changed();
  }

  /* --------------------------------------------------------- game actions */
  function act(fn) { if (!G || !inGame) { return false; } var r = fn(); if (r) { changed(); } return r; }
  function doSwap() {
    return act(function () {
      var ok = Volna.swapCard(G, SETS);
      if (ok) { rememberCard(G.card.key); TV.sfx('move'); }
      return ok;
    });
  }
  function doClue() { return act(function () { var ok = Volna.clueGiven(G); if (ok) { hideTvTarget(); TV.sfx('ok'); } return ok; }); }
  function doNeedle(v) {
    if (!G || G.phase !== 'guess') { return false; }
    if (Volna.setNeedle(G, v)) { TV.sfx('tick'); changed(); return true; }
    return false;
  }
  function doLock() {
    return act(function () {
      var ok = Volna.lock(G);
      if (ok) { live.num = {}; live.confirm = {}; if (G.phase === 'reveal') { afterResolve(); } else { TV.sfx('ok'); } }
      return ok;
    });
  }
  function doBet(side, by) {
    return act(function () {
      var ok = Volna.placeBet(G, side, by);
      if (ok) { afterResolve(); }
      return ok;
    });
  }
  function afterResolve() {
    live.revealAt = now() + 1500;
    live.revealed = false;
    stats.turns++;
    if (G.last.pts === 4) { stats.bulls++; }
    if (Volna.isOver(G)) {
      if (G.cfg.mode === 'teams') { stats.wins[G.winner]++; } else if (G.coop.total > stats.coopBest) { stats.coopBest = G.coop.total; G.last.record = true; }
    }
    saveStats();
  }
  function doNext() {
    return act(function () {
      if (G.phase !== 'reveal') { return false; }
      Volna.next(G, SETS, rng, online);
      live = freshLive();
      if (G.phase === 'over') {
        var c = TV.current();
        if (c && c.name === 'game') { TV.replace('result'); }
      } else { rememberCard(G.card.key); }
      return true;
    });
  }
  function doSkip() {
    return act(function () {
      var ok = Volna.skip(G, SETS, rng, online);
      if (ok) { rememberCard(G.card.key); live = freshLive(); TV.toast('Новая карточка и новая цель'); }
      return ok;
    });
  }
  function useTvForTarget() {
    return act(function () { if (G.phase !== 'prep') { return false; } G.show = 'tv'; live.tvStep = 'away'; return true; });
  }
  function showTvTarget() {
    if (!G || G.phase !== 'prep' || G.show !== 'tv') { return; }
    live.tvStep = 'show';
    live.showUntil = now() + 5000;
    changed();
  }
  function hideTvTarget() {
    if (live.tvStep === 'show') { live.tvStep = 'hidden'; dirty = true; }
  }

  /* ---------------------------------------------------------------- clock */
  var phonesDirty = false, lastPhoneSync = 0;
  function tick() {
    var t = now();
    if (live.tvStep === 'show' && t >= live.showUntil) { live.tvStep = 'hidden'; dirty = true; TV.sfx('tick'); }
    if (G && inGame && G.phase === 'reveal' && !live.revealed && t >= live.revealAt) {
      live.revealed = true; dirty = true; phonesDirty = true;
      TV.sfx(G.last.pts >= 3 ? 'win' : G.last.pts ? 'good' : 'bad');
    }
    if (live.digits && t - live.digitsAt > 1600) {
      if (live.digits.length === 1) { doNeedle(parseInt(live.digits, 10)); }
      live.digits = ''; dirty = true;
    }
    if (phonesDirty && t - lastPhoneSync >= 180) { phonesDirty = false; lastPhoneSync = t; syncPhones(); }
    if (dirty) { flushPaint(); }
    var d = currentDef();
    if (d && d.onTick) { d.onTick(t); }
  }
  setInterval(tick, 100);

  /* =============================================================== phones */
  var NONCE = Math.floor(Math.random() * 1e9).toString(36);
  var sent = {};    /* pid -> {base, json, id, kind} */
  var vseq = 0, uniq = 0;

  function header(pid) {
    var fest = (G && inGame) ? G.cfg.festive : lobbyFest;
    var h = (fest ? '❄ ' : '') + 'Одной волной';
    if (G && inGame && G.cfg.mode === 'teams' && G.P[pid]) { h += ' · ' + Volna.TEAMS[G.P[pid].team].short; }
    return h;
  }
  function scoreText(pid) {
    if (!G || !inGame) { return undefined; }
    var hold = G.phase === 'reveal' && !live.revealed && G.last;
    if (G.cfg.mode === 'coop') { return pts(G.coop.total - (hold ? G.last.got : 0)); }
    var p = G.P[pid], t = p ? p.team : 0, sc = [G.teams[0].score, G.teams[1].score];
    if (hold) { sc[G.last.team] -= G.last.pts; if (G.last.betOk) { sc[1 - G.last.team] -= 1; } }
    return sc[t] + ' : ' + sc[1 - t];
  }
  function spectrum() { return G.card.l + ' ↔ ' + G.card.r; }
  function activeTeam() { return G.cfg.mode === 'teams' ? G.turn : 0; }
  function isGuesser(pid) {
    var p = G.P[pid];
    return !!p && !p.gone && pid !== G.psychic && (G.cfg.mode === 'coop' || p.team === G.turn);
  }

  function psychicView(pid, withActions) {
    var v = { type: 'card', warn: withActions ? 'Не показывай экран!' : 'Молчи — команда думает', hint: 'Цель — только для тебя',
      word: String(G.target), sub: Volna.gauge(G.target), title: 'Ты экстрасенс',
      text: spectrum() + ' · цель ' + Volna.placeWords(G.target) };
    if (withActions) {
      v.actions = [{ id: 'said', text: 'Подсказка сказана', color: 'green' }];
      if (G.swaps < Volna.MAX_SWAPS) { v.actions.push({ id: 'swap', text: 'Другая карточка', color: 'gray' }); }
    }
    return v;
  }

  /* returns {base, kind, view}: same base → same view id (in-place update) */
  function viewFor(pid) {
    if (!G || !inGame) {
      if (lobbyCfg().mode === 'teams') {
        var lt = lobbyTeam(pid);
        return { base: 'lobby-team', kind: 'team', view: { type: 'choice', repeat: true, title: 'Ты в команде ' + q(teamName(lt)),
          text: 'Можно поменять, пока игра не началась', options: [{ id: 't0', text: teamName(0), color: Volna.TEAMS[0].phone }, { id: 't1', text: teamName(1), color: Volna.TEAMS[1].phone }] } };
      }
      return { base: 'lobby', kind: 'lobby', view: { type: 'lobby', text: 'Играем все вместе. Смотри на экран телевизора — скоро начнём' } };
    }
    var p = G.P[pid], T = G.cfg.mode === 'teams', at = activeTeam(), tn = G.turnNo;
    if (!p || p.gone) { return { base: 'wait', kind: 'msg', view: { type: 'lobby', text: 'Игра уже идёт — подключим тебя со следующего хода' } }; }
    var mine = !T || p.team === at, psy = G.psychic === pid, who = G.psychic ? nameOf(G.psychic) : 'экстрасенс';
    switch (G.phase) {
      case 'prep':
        if (psy && G.show === 'phone') { return { base: 'psy:' + tn + ':' + G.swaps, kind: 'psy', view: psychicView(pid, true) }; }
        return { base: 'prep:' + tn + ':' + G.swaps + ':' + G.show, kind: 'msg', view: { type: 'message', icon: '?',
          title: G.show === 'phone' ? who + ' смотрит цель' : 'Экстрасенс смотрит цель',
          text: spectrum() + '\n' + (mine ? 'Слушайте подсказку и крутите стрелку вместе' : 'Ходит команда ' + q(teamName(at)) + '. Потом ваша ставка') } };
      case 'guess':
        if (psy && G.show === 'phone') { return { base: 'psy2:' + tn, kind: 'psy', view: psychicView(pid, false) }; }
        if (isGuesser(pid)) {
          var title = 'Стрелка: ' + G.needle;
          if (live.confirm[pid]) {
            return { base: 'conf:' + tn + ':' + live.confirm[pid], kind: 'conf', view: { type: 'choice', title: title, text: 'Зафиксировать стрелку на ' + G.needle + '?',
              options: [{ id: 'yes', text: 'Да, фиксируем', color: 'green' }, { id: 'no', text: 'Ещё покрутим', color: 'gray' }] } };
          }
          if (live.num[pid]) {
            return { base: 'num:' + tn + ':' + live.num[pid], kind: 'num', view: { type: 'number', title: title, text: 'Куда поставить стрелку? 0 — ' + q(G.card.l) + ', 100 — ' + q(G.card.r),
              min: 0, max: 100, button: 'ОК' } };
          }
          var tc = T ? Volna.TEAMS[at].phone : 'orange';
          return { base: 'ctl:' + tn, kind: 'ctl', view: { type: 'choice', repeat: true, title: title, text: spectrum(),
            options: [{ id: 'm1', text: '◀ 1', color: tc }, { id: 'p1', text: '1 ▶', color: tc }, { id: 'm10', text: '◀◀ 10', color: tc }, { id: 'p10', text: '10 ▶▶', color: tc },
              { id: 'num', text: 'Ввести число', color: 'blue' }, { id: 'lock', text: 'Готово ✓', color: 'green' }] } };
        }
        return { base: 'gwait:' + tn, kind: 'msg', view: { type: 'message', icon: '◐', title: T && !mine ? 'Соперники крутят стрелку' : 'Команда крутит стрелку',
          text: spectrum() + (T && !mine ? '\nПотом ваша ставка: цель левее или правее' : '') } };
      case 'bet':
        if (psy && G.show === 'phone') { return { base: 'psy3:' + tn, kind: 'psy', view: psychicView(pid, false) }; }
        if (T && !mine) {
          return { base: 'bet:' + tn, kind: 'bet', view: { type: 'choice', title: 'Ставка команды ' + q(teamName(p.team)),
            text: 'Стрелка на ' + G.needle + '. Цель левее или правее?', options: [{ id: 'left', text: '◀ Левее', color: 'blue' }, { id: 'right', text: 'Правее ▶', color: 'red' }] } };
        }
        return { base: 'bwait:' + tn, kind: 'msg', view: { type: 'message', icon: '◐', title: 'Соперники ставят', text: 'Левее или правее стрелки? Сейчас узнаем' } };
      case 'reveal':
        if (!live.revealed) { return { base: 'rwait:' + tn, kind: 'msg', view: { type: 'message', icon: '◐', title: 'Открываем…', text: 'Смотри на экран телевизора' } }; }
        return { base: 'rev:' + tn, kind: 'msg', view: revealView(p) };
      case 'over':
        return { base: 'over', kind: 'msg', view: overView(p) };
    }
    return { base: 'none', kind: 'msg', view: { type: 'lobby' } };
  }
  function revealView(p) {
    var L = G.last, line = 'Цель ' + L.target + ', стрелка ' + L.needle;
    if (G.cfg.mode === 'coop') {
      return { type: 'message', state: L.got ? 'good' : 'bad', icon: '+' + L.got, title: L.got ? '+' + pts(L.got) : 'Мимо!',
        text: line + (L.bonus ? '\nВ яблочко! Ещё одна карточка в колоду' : '') + '\nВсего: ' + pts(G.coop.total) };
    }
    var mine = p.team === L.team, got = mine ? L.pts : (L.betOk ? 1 : 0);
    var text = line;
    if (!mine) { text += '\n' + (L.pts === 4 ? 'Яблочко — ставка не играет' : L.betOk ? 'Ставка сыграла: +1' : 'Ставка не сыграла'); }
    if (L.extra) { text += '\n' + (mine ? 'Яблочко! Вы отстаёте — ходите ещё раз' : 'Соперники ходят ещё раз'); }
    return { type: 'message', state: got ? 'good' : 'bad', icon: '+' + got, title: got ? '+' + pts(got) : (mine ? 'Мимо!' : 'Без очков'),
      text: text + '\nСчёт ' + G.teams[p.team].score + ' : ' + G.teams[1 - p.team].score };
  }
  function overView(p) {
    if (G.cfg.mode === 'coop') {
      var r = Volna.rating(G.coop.total);
      return { type: 'message', state: 'good', icon: '★', title: r.title, text: 'Вместе: ' + pts(G.coop.total) + '\n' + r.text };
    }
    var win = p.team === G.winner;
    return { type: 'message', state: win ? 'good' : 'neutral', icon: win ? '★' : '♪', title: win ? 'Победа!' : 'В этот раз — соперники',
      text: 'Счёт ' + G.teams[p.team].score + ' : ' + G.teams[1 - p.team].score + '\nСмотри итоги на телевизоре' };
  }

  function push(pid) {
    if (!hub.room) { return; }
    var r = viewFor(pid), v = r.view;
    v.header = header(pid);
    var sc = scoreText(pid);
    if (sc !== undefined) { v.score = sc; }
    var json = JSON.stringify(v), prev = sent[pid];
    if (prev && prev.base === r.base && prev.json === json) { return; }
    var id = prev && prev.base === r.base ? prev.id : ('v' + NONCE + '-' + (++vseq));
    v.id = id;
    sent[pid] = { base: r.base, json: json, id: id, kind: r.kind };
    hub.room.send(pid, v);
  }
  function syncPhones() {
    if (!hub.room) { return; }
    var list = roomPlayers();
    for (var i = 0; i < list.length; i++) { push(list[i].id); }
  }

  function onPhoneEvent(player, ev) {
    var pid = player.id, s = sent[pid];
    if (!s || ev.view_id !== s.id) { return; }        /* an old screen */
    var val = ev.value;
    if (s.kind === 'team') {
      if ((val === 't0' || val === 't1') && !(G && inGame)) { prefs.lteams[pid] = val === 't1' ? 1 : 0; savePrefs(); TV.sfx('move'); }
      changed();
      return;
    }
    if (!G || !inGame) { return; }
    if (s.kind === 'psy') {
      if (pid !== G.psychic || G.phase !== 'prep') { return; }
      if (val === 'said') { doClue(); }
      else if (val === 'swap') { if (!doSwap()) { sent[pid] = null; changed(); } }
      return;
    }
    if (s.kind === 'ctl' && G.phase === 'guess' && isGuesser(pid)) {
      var steps = { m1: -1, p1: 1, m10: -10, p10: 10 };
      if (steps[val]) { doNeedle(G.needle + steps[val]); }
      else if (val === 'num') { live.num[pid] = ++uniq; changed(); }
      else if (val === 'lock') { live.confirm[pid] = ++uniq; changed(); }
      return;
    }
    if (s.kind === 'num' && G.phase === 'guess') {
      delete live.num[pid];
      if (typeof val === 'number') { doNeedle(val); }
      changed();
      return;
    }
    if (s.kind === 'conf' && G.phase === 'guess') {
      delete live.confirm[pid];
      if (val === 'yes') { doLock(); } else { changed(); }
      return;
    }
    if (s.kind === 'bet' && G.phase === 'bet' && G.P[pid] && G.P[pid].team !== G.turn) {
      doBet(val === 'left' ? 'left' : 'right', pid);
    }
  }

  /* ================================================================ UI bits */
  function hubChip() { var c = el('div', 'tv-chip hub-chip', hubLabel()); c.setAttribute('data-hubchip', ''); return c; }
  function paintHubChips(root) {
    var list = root.querySelectorAll('[data-hubchip]');
    for (var i = 0; i < list.length; i++) { list[i].textContent = hubLabel(); list[i].classList.toggle('is-off', !phonesUsable()); }
  }
  function inlineFlake(parent) { var d = el('span', 'ny-inline', null, parent); d.innerHTML = ART.flake; return d; }

  function joinDialog() {
    if (!phonesUsable()) {
      TV.dialog({ title: 'Телефоны недоступны', text: 'Хаб не отвечает. Играйте с пульта: цель покажем на телевизоре, когда все отвернутся.', buttons: [{ label: 'Понятно', primary: true }] });
      return;
    }
    var box = el('div', 'join-box');
    var qr = el('div', 'qr-img qr-img--dialog', null, box);
    qr.appendChild(Party.qr(hub.joinUrl, 300));
    var side = el('div', 'join-side', null, box);
    el('div', 'tv-eyebrow', 'Код комнаты', side);
    el('div', 'join-code', hub.code, side);
    el('div', 'tv-small tv-dim', 'или открой ' + hub.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, ''), side);
    TV.dialog({ title: 'Подключить телефоны', content: box, wide: true, buttons: [{ label: 'Готово', primary: true }] });
  }

  /* =================================================================== home */
  function homeKey() { var s = savedGame(); return (s ? 'g' + s.G.turnNo + ':' + s.G.teams[0].score + ':' + s.G.teams[1].score + ':' + s.G.coop.total : '-') + nyVisible() + prefs.cfg.cards; }
  screen('home', {
    render: function (root) {
      var ui = TV.layout(root, { right: hubChip(), hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']] });
      var wrap = el('div', 'home', null, ui.body);
      var left = el('div', 'home-left', null, wrap);
      art('home-radio', ART.radio, left);
      var h = el('h1', 'tv-hero home-title', null, left);
      h.innerHTML = 'Одной <span>волной</span>';
      el('p', 'tv-lead home-lead', 'Один знает, где цель. Остальные ловят его волну.', left);
      var row = el('div', 'tv-row home-btns', null, left);
      row.appendChild(btn('Как играть', function () { TV.go('how'); }, null, 'how'));
      row.appendChild(btn('Настройки', function () { TV.go('prefs'); }, null, 'prefs'));
      var tiles = el('div', 'home-tiles tv-stagger', null, wrap);
      var saved = savedGame();
      this.key = homeKey();
      function tile(id, icon, title, sub, fn, cls, auto) {
        var t = focusable(el('div', 'tv-tile tv-tile--row mode-tile' + (cls ? ' ' + cls : ''), null, tiles), id, auto);
        art('tv-tile-mark mode-ico', icon, t);
        var tx = el('div', 'mode-text', null, t);
        el('div', 'tv-tile-title', title, tx);
        el('div', 'tv-tile-sub', sub, tx);
        t.addEventListener('click', fn);
        return t;
      }
      if (saved) {
        var sg = saved.G, sub = sg.cfg.mode === 'teams' ? 'Счёт ' + sg.teams[0].score + ' : ' + sg.teams[1].score + ' · до ' + sg.cfg.goal :
          'Карточка ' + Math.min(sg.coop.played + 1, sg.coop.cards) + ' из ' + sg.coop.cards + ' · ' + pts(sg.coop.total);
        tile('resume', ART.resume, 'Продолжить игру', sub, resumeGame, 'mode-tile--resume', true);
      }
      if (nyVisible()) {
        var ny = tile('mode-ny', ART.flake, 'Новогодняя волна', 'Праздничные шкалы — сюрприз', function () { lobbyFest = true; TV.go('lobby'); }, 'mode-tile--ny', !saved);
        el('div', 'ny-tile-snow', null, ny).innerHTML = snowHtml(12, 'ny-tflake', true);
      }
      tile('mode-teams', ART.teams, 'Две команды', 'Классика: экстрасенс, подсказка, стрелка, ставка соперников', function () { lobbyFest = false; prefs.cfg.mode = 'teams'; savePrefs(); TV.go('lobby'); }, null, !saved && !nyVisible());
      tile('mode-coop', ART.coop, 'Все вместе', 'Одна команда, ' + prefs.cfg.cards + ' карточек — сколько наберёте?', function () { lobbyFest = false; prefs.cfg.mode = 'coop'; savePrefs(); TV.go('lobby'); });
    },
    onShow: function (root) {
      if (this.key !== homeKey()) { TV.refresh(); return; }
      paintHubChips(root);
    },
    onHub: function () { var c = TV.current(); if (c) { paintHubChips(c.root); } },
    onState: function () { var c = TV.current(); if (c) { paintHubChips(c.root); } }
  });

  /* ============================================================ how to play */
  screen('how', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['▲ ▼', 'листать'], ['Назад', 'в меню']] });
      var sc = el('div', 'tv-scroll how', null, ui.body);
      var steps = [
        ['1', 'Цель видит только экстрасенс', 'На шкале спрятан сектор: 4 очка в центре, по краям 3 и 2. Экстрасенс видит его на своём телефоне — или на телевизоре, пока все отвернулись.'],
        ['2', 'Подсказка — вслух', 'На карточке два края, например «Холодное ↔ Горячее». Экстрасенс называет что-то, что, по его мнению, лежит как раз там, где цель. Одна мысль, без чисел.'],
        ['3', 'Команда крутит стрелку', 'Спорьте и двигайте стрелку: ◀ ▶ на пульте или кнопки на телефонах. Экстрасенс молчит! OK — зафиксировать.'],
        ['4', 'Ставка соперников', 'Другая команда угадывает: цель левее или правее стрелки? Угадали — +1 очко. Если стрелка попала в центр (4), ставка не играет.'],
        ['5', 'Открываем шкалу', 'Шторка уезжает, видно цель. Кто первым наберёт нужное число очков (обычно 10), тот победил. Попали в центр и всё ещё отстаёте — ходите ещё раз.'],
        ['★', 'Все вместе', 'Без соперников: одна команда, несколько карточек. Центр даёт 3 очка и ещё одну карточку. В конце — оценка вашей «настройки».']
      ];
      for (var i = 0; i < steps.length; i++) {
        var row = focusable(el('div', 'how-row', null, sc), 'how' + i, i === 0);
        el('div', 'how-num', steps[i][0], row);
        var tx = el('div', 'how-text', null, row);
        el('div', 'tv-label', steps[i][1], tx);
        el('div', 'tv-text tv-dim', steps[i][2], tx);
        if (i === 0) { var mini = el('div', 'how-mini', null, row); var md = makeDial(mini); md.showTarget(64); md.open(true, true); md.setNeedle(60); }
      }
    }
  });

  /* ================================================================ prefs */
  screen('prefs', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'в меню']] });
      var col = el('div', 'prefs', null, ui.body);
      function row(label, value, id, fn, auto) {
        var b = focusable(el('div', 'opt', null, col), id, auto);
        el('span', 'opt-label', label, b);
        el('span', 'opt-value', value, b);
        b.addEventListener('click', function () { fn(b); TV.refresh(); });
        return b;
      }
      row('Звук', TV.sound() ? 'включён' : 'выключен', 'sound', function () { TV.sound(!TV.sound()); }, true);
      row('Новогодний режим', NY_MODES[nyMode()], 'nymode', function () { TV.store.set('nymode', NY_NEXT[nyMode()]); });
      row('Снег', snowOn() ? 'идёт' : 'выключен', 'snow', function () { TV.store.set('snow', !snowOn()); });
      row('Сбросить статистику', '', 'reset', function () {
        TV.dialog({ title: 'Сбросить статистику?', text: 'Сыгранные партии, попадания в центр и рекорд «Все вместе» обнулятся.',
          buttons: [{ label: 'Нет', primary: true }, { label: 'Сбросить', onPick: function () { stats = { games: 0, turns: 0, bulls: 0, coopBest: 0, wins: [0, 0] }; saveStats(); TV.refresh(); } }] });
      });
      var st = el('div', 'tv-stats prefs-stats', null, ui.body);
      function stat(v, l) { var s = el('div', 'tv-stat', null, st); el('div', 'tv-stat-value', String(v), s); el('div', 'tv-stat-label', l, s); }
      stat(stats.games, 'партий');
      stat(stats.turns, 'ходов');
      stat(stats.bulls, 'в центр');
      stat(stats.coopBest, 'рекорд «Все вместе»');
      var hubLine = el('div', 'tv-small tv-dim prefs-hub', null, ui.body);
      hubLine.textContent = 'Хаб: ' + (phonesUsable() ? 'на связи (' + Party.url().replace(/^https?:\/\//, '') + ')' : hub.state === 'checking' ? 'ищем…' : 'не отвечает (' + Party.url().replace(/^https?:\/\//, '') + ') — играйте с пульта');
    }
  });

  /* ================================================================ lobby */
  screen('lobby', {
    render: function (root) {
      var self = this, cfg = lobbyCfg();
      phonesDirty = true;
      var ui = TV.layout(root, { sub: lobbyFest ? 'Новогодняя волна' : 'Сбор игроков', right: hubChip(),
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'изменить'], ['OK на игроке', 'команда'], ['Назад', 'в меню']] });
      if (lobbyFest) { inlineFlake(ui.title); }
      var wrap = el('div', 'lobby', null, ui.body);
      var left = el('div', 'join-card', null, wrap);
      self.left = left;
      var right = el('div', 'lobby-right', null, wrap);
      self.players = el('div', 'lobby-players', null, right);
      var opts = el('div', 'lobby-opts', null, right);
      function opt(id, label, value, fn) {
        var b = focusable(el('div', 'opt', null, opts), id);
        el('span', 'opt-label', label, b);
        el('span', 'opt-value', value, b);
        b.addEventListener('click', function () { fn(); savePrefs(); changed(); TV.refresh(); });
        return b;
      }
      opt('opt-mode', 'Режим', cfg.mode === 'teams' ? 'Две команды' : 'Все вместе', function () { cfg.mode = cfg.mode === 'teams' ? 'coop' : 'teams'; sent = {}; });
      var ch = setChoices();
      opt('opt-set', 'Карточки', Volna.SET_NAMES[cfg.set], function () { cfg.set = ch[(ch.indexOf(cfg.set) + 1) % ch.length]; });
      if (cfg.mode === 'teams') {
        opt('opt-goal', 'Играем до', pts(cfg.goal), function () { var g = Volna.GOALS; cfg.goal = g[(g.indexOf(cfg.goal) + 1) % g.length]; });
      } else {
        opt('opt-cards', 'Карточек', String(cfg.cards), function () { var c = Volna.COOP_CARDS; cfg.cards = c[(c.indexOf(cfg.cards) + 1) % c.length]; });
      }
      var go = btn('Начать игру', function () { startGame(false); }, 'tv-btn--primary lobby-start', 'start', true);
      opts.appendChild(go);
      self.paintLeft();
      self.paintPlayers();
    },
    paintLeft: function () {
      var left = this.left, key = phonesUsable() + ':' + hub.code + ':' + hub.state;
      if (this.leftKey === key) { return; }
      this.leftKey = key;
      TV.clear(left);
      if (phonesUsable()) {
        left.className = 'join-card';
        var qr = el('div', 'qr-img', null, left);
        qr.appendChild(Party.qr(hub.joinUrl, 340));
        el('div', 'tv-eyebrow join-eyebrow', 'Код комнаты', left);
        el('div', 'join-code', hub.code, left);
        el('div', 'tv-small tv-dim', 'или открой ' + hub.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, ''), left);
      } else {
        left.className = 'join-card join-card--off';
        el('div', 'tv-eyebrow', hub.state === 'checking' ? 'Ищем хаб…' : 'Без телефонов', left);
        el('div', 'tv-label', 'Можно и так!', left);
        el('div', 'tv-text tv-dim', 'Цель покажем на телевизоре: экстрасенс смотрит, остальные отворачиваются. Стрелку крутите пультом.', left);
        if (hub.state !== 'checking') {
          left.appendChild(btn('Проверить хаб', function () { hubCheck(); }, 'tv-btn--small', 'recheck'));
        }
      }
    },
    paintPlayers: function () {
      var box = this.players, cfg = lobbyCfg(), list = roomPlayers();
      var key = cfg.mode + ':' + JSON.stringify(list.map ? list.map(function (p) { return [p.id, p.name, p.online, cfg.mode === 'teams' ? lobbyTeam(p.id) : 0]; }) : []);
      if (this.playersKey === key) { return; }
      this.playersKey = key;
      var had = TV.focused(), hadId = had ? had.getAttribute('data-id') : null;
      TV.clear(box);
      box.classList.toggle('is-many', list.length > 8);
      function chip(p, parent) {
        var c = focusable(el('div', 'pl' + (p.online === false ? ' is-off' : ''), null, parent), 'pl-' + p.id);
        el('span', 'pl-name', p.name, c);
        c.addEventListener('click', function () { playerMenu(p.id); });
        return c;
      }
      if (cfg.mode === 'teams') {
        var cols = el('div', 'teams', null, box);
        for (var t = 0; t < 2; t++) {
          var col = el('div', 'team team--' + t, null, cols);
          var hd = el('div', 'team-head', null, col);
          el('span', 'team-dot', null, hd);
          el('span', 'team-name', teamName(t), hd);
          var chips = el('div', 'team-chips', null, col);
          var n = 0;
          for (var i = 0; i < list.length; i++) { if (lobbyTeam(list[i].id) === t) { chip(list[i], chips); n++; } }
          if (!n) { el('div', 'team-empty', phonesUsable() ? 'Пока без телефонов' : 'Играет с пульта', chips); }
        }
      } else {
        el('div', 'tv-h2 lobby-h', 'Игроки · ' + list.length, box);
        var all = el('div', 'coop-chips', null, box);
        for (var k = 0; k < list.length; k++) { chip(list[k], all); }
        if (!list.length) { el('div', 'team-empty', phonesUsable() ? 'Подключайтесь по QR-коду — или играйте с пульта' : 'Экстрасенсы — по очереди, цель на телевизоре', all); }
      }
      if (hadId && hadId.indexOf('pl-') === 0) { if (!TV.focus('[data-id="' + hadId + '"]', true)) { TV.focus('[data-id="start"]', true); } }
    },
    onHub: function () { this.paintLeft(); this.paintPlayers(); paintHubChips(TV.current().root); },
    onState: function () { this.paintLeft(); this.paintPlayers(); paintHubChips(TV.current().root); },
    onShow: function () { this.leftKey = null; this.playersKey = null; this.paintLeft(); this.paintPlayers(); }
  });
  function playerMenu(pid) {
    var cfg = lobbyCfg(), buttons = [];
    if (cfg.mode === 'teams') {
      var t = lobbyTeam(pid);
      buttons.push({ label: 'В команду ' + q(teamName(1 - t)), primary: true, onPick: function () { prefs.lteams[pid] = 1 - t; savePrefs(); changed(); } });
    }
    buttons.push({ label: 'Убрать из игры', onPick: function () { kick(pid); } });
    buttons.push({ label: 'Отмена', primary: cfg.mode !== 'teams' });
    TV.dialog({ title: nameOf(pid), text: cfg.mode === 'teams' ? 'Сейчас в команде ' + q(teamName(lobbyTeam(pid))) + '.' : 'Играет со всеми.', buttons: buttons });
  }

  /* ================================================================= game */
  function hintsFor(phase) {
    if (!G) { return [['Назад', 'пауза']]; }
    if (phase === 'guess') { return [['◀ ▶', 'стрелка'], ['0–9', 'число'], ['OK', 'зафиксировать'], ['Назад', 'пауза']]; }
    if (phase === 'bet') { return [['◀ ▶', 'левее / правее'], ['OK', 'ставка'], ['Назад', 'пауза']]; }
    return [['▲ ▼', 'выбор'], ['OK', 'нажать'], ['Назад', 'пауза']];
  }

  screen('game', {
    render: function (root) {
      var self = this;
      self.ui = TV.layout(root, { sub: G ? (G.cfg.mode === 'teams' ? 'до ' + pts(G.cfg.goal) : 'Все вместе') : ' ', right: el('div', 'hdr-right'), hints: hintsFor(G && G.phase) });
      if (G && G.cfg.festive) { inlineFlake(self.ui.title); }
      var board = el('div', 'board', null, self.ui.body);
      var area = el('div', 'dial-area', null, board);
      self.dial = makeDial(area);
      self.lblL = el('div', 'spec spec--l', null, area);
      self.lblR = el('div', 'spec spec--r', null, area);
      self.panel = el('div', 'panel', null, board);
      self.key = '';
      self.open = null;
      self.paint(true);
    },
    onShow: function () { this.key = ''; this.paint(true); },
    onState: function () { this.paint(false); },
    onHub: function () { this.paint(false); },
    onTick: function () {
      if (this.countEl && live.tvStep === 'show') { this.countEl.textContent = String(Math.max(1, Math.ceil((live.showUntil - now()) / 1000))); }
    },
    paint: function (force) {
      if (!G || !TV.current() || TV.current().name !== 'game') { return; }
      var self = this, d = self.dial, root = TV.current().root;
      /* header */
      var right = root.querySelector('.hdr-right');
      var hk = (hub.code || '') + phonesUsable();
      if (self.hk !== hk) {
        self.hk = hk; TV.clear(right);
        if (phonesUsable()) { el('div', 'tv-chip', null, right).innerHTML = 'Код <b>' + hub.code + '</b>'; }
        self.turnChip = el('div', 'tv-chip', null, right);
      }
      self.turnChip.innerHTML = G.cfg.mode === 'teams' ? 'Ход <b>' + G.turnNo + '</b>' : 'Карточка <b>' + Math.min(G.coop.played + (G.phase === 'reveal' || G.phase === 'over' ? 0 : 1), G.coop.cards) + '</b> из ' + G.coop.cards;
      var sub = root.querySelector('.tv-title-sub');
      if (sub) { sub.textContent = G.cfg.mode === 'teams' ? 'до ' + pts(G.cfg.goal) : 'Все вместе'; }
      /* dial */
      if (self.cardKey !== G.card.key) {
        self.cardKey = G.card.key;
        var pr = d.setCard(G.card);
        self.lblL.textContent = G.card.l; self.lblR.textContent = G.card.r;
        self.lblL.style.background = pr[0]; self.lblR.style.background = pr[1];
        self.lblL.className = 'spec spec--l' + (G.card.l.length > 18 ? ' spec--long' : '');
        self.lblR.className = 'spec spec--r' + (G.card.r.length > 18 ? ' spec--long' : '');
      }
      d.setNeedle(G.needle);
      var wantOpen = (G.phase === 'reveal' || G.phase === 'over') ? 'rev' : (G.phase === 'prep' && G.show === 'tv' && live.tvStep === 'show') ? 'tv' : '';
      if (wantOpen !== self.open) {
        if (wantOpen) { d.showTarget(G.target); d.open(true, wantOpen === 'rev' && live.revealed); }
        else { d.open(false, true); d.hideTarget(); }
        self.open = wantOpen;
      }
      if (G.phase !== 'bet') { d.shade(null); }
      d.flag(G.phase === 'reveal' && live.revealed && G.last.bet ? (G.last.bet === 'left' ? 'Ставка: ◀ левее' : 'Ставка: правее ▶') : '', G.last && G.last.bet);
      /* panel */
      var key = [G.phase, G.turnNo, G.swaps, G.show, live.tvStep, G.psychic, G.psychic && online(G.psychic), live.revealed, phonesUsable(), G.turn, G.card.key].join('|');
      if (key !== self.key || force) {
        self.key = key;
        self.buildPanel();
        TV.hints(hintsFor(G.phase), root);
        if (!force || TV.focused() === null || !self.panel.contains(TV.focused())) {
          var af = self.panel.querySelector('[data-autofocus]') || self.panel.querySelector('[data-focus]');
          if (af) { TV.focus(af, true); }
        }
      }
      if (self.lockBtn) { self.lockBtn.textContent = 'Зафиксировать на ' + G.needle; }
      if (self.digitsEl) { self.digitsEl.textContent = live.digits ? 'Набираете: ' + live.digits + '…' : ''; }
      if (self.scoreEls) { self.paintScores(); }
    },
    paintScores: function () {
      var s = this.scoreEls, hold = G.phase === 'reveal' && !live.revealed && G.last;
      if (G.cfg.mode === 'teams') {
        for (var t = 0; t < 2; t++) {
          var v = G.teams[t].score;
          if (hold) { v -= t === G.last.team ? G.last.pts : (G.last.betOk ? 1 : 0); }
          s[t].num.textContent = String(v);
          s[t].row.classList.toggle('is-turn', G.turn === t && G.phase !== 'over');
          s[t].bar.style.setProperty('--p', Math.min(1, v / G.cfg.goal));
        }
      } else {
        s[0].num.textContent = String(G.coop.total - (hold ? G.last.got : 0));
      }
    },
    buildPanel: function () {
      var self = this, P = self.panel, T = G.cfg.mode === 'teams', at = activeTeam();
      TV.clear(P);
      self.lockBtn = null; self.countEl = null; self.digitsEl = null;
      /* scoreboard */
      var sb = el('div', 'scores', null, P);
      self.scoreEls = [];
      if (T) {
        for (var t = 0; t < 2; t++) {
          var row = el('div', 'score score--' + t, null, sb);
          el('span', 'score-dot', null, row);
          el('span', 'score-name', teamName(t), row);
          var num = el('span', 'score-num', '0', row);
          var bar = el('div', 'tv-progress score-bar', null, row); el('div', 'tv-progress-bar', null, bar);
          self.scoreEls.push({ row: row, num: num, bar: bar });
        }
      } else {
        var crow = el('div', 'score score--coop', null, sb);
        el('span', 'score-name', 'Вместе', crow);
        self.scoreEls.push({ row: crow, num: el('span', 'score-num', '0', crow) });
        el('span', 'score-of', 'карточка ' + Math.min(G.coop.played + (G.phase === 'reveal' ? 0 : 1), G.coop.cards) + ' из ' + G.coop.cards + (G.coop.bonus ? ' (+' + G.coop.bonus + ')' : ''), crow);
      }
      self.paintScores();
      var box = el('div', 'phase tv-anim-rise', null, P);
      function eyebrow(text) { var e = el('div', 'tv-eyebrow phase-eyebrow', text, box); if (T) { e.style.color = Volna.TEAMS[at].color; } return e; }
      function title(text) { return el('div', 'phase-title', text, box); }
      function text(t) { return el('div', 'phase-text', t, box); }
      var btns = el('div', 'phase-btns', null, P);
      function b(label, fn, cls, id, auto) { var x = btn(label, fn, 'tv-btn--wide ' + (cls || ''), id, auto); btns.appendChild(x); return x; }
      var turnLine = T ? 'Ход команды ' + q(teamName(at)) : 'Все вместе';
      var swapsLeft = Volna.MAX_SWAPS - G.swaps;
      var swapLabel = 'Другая карточка' + (swapsLeft ? ' · ещё ' + swapsLeft : '');
      switch (G.phase) {
        case 'prep':
          eyebrow(turnLine);
          if (G.show === 'phone') {
            var on = online(G.psychic);
            title('Экстрасенс — ' + nameOf(G.psychic));
            text(on ? 'Цель — у тебя на телефоне. Скажи подсказку вслух: одна мысль, без чисел.' : 'Телефон экстрасенса не на связи. Можно показать цель на телевизоре.');
            b('Подсказка сказана', doClue, 'tv-btn--primary', 'said', true);
            var sw = b(swapLabel, doSwap, '', 'swap');
            if (!swapsLeft) { sw.setAttribute('data-disabled', ''); sw.classList.add('is-disabled'); }
            b('Цель на телевизоре', useTvForTarget, '', 'tvshow');
          } else if (live.tvStep === 'away') {
            title(G.psychic ? nameOf(G.psychic) + ' — к экрану!' : 'Экстрасенс — к экрану!');
            text('Все остальные — отвернитесь и не подглядывайте. Цель появится на 5 секунд.');
            b('Показать цель', showTvTarget, 'tv-btn--primary', 'show', true);
            var sw2 = b(swapLabel, doSwap, '', 'swap');
            if (!swapsLeft) { sw2.setAttribute('data-disabled', ''); sw2.classList.add('is-disabled'); }
            box.classList.add('phase--away');
          } else if (live.tvStep === 'show') {
            title('Запоминай цель!');
            var cd = el('div', 'phase-count', null, box);
            self.countEl = el('span', 'tv-num tv-num--s', '5', cd);
            el('span', 'phase-text', 'секунд — потом спрячем', cd);
            b('Спрятать', function () { hideTvTarget(); changed(); }, 'tv-btn--primary', 'hide', true);
          } else {
            title('Цель спрятана');
            text('Можно поворачиваться! Экстрасенс говорит подсказку вслух — одну мысль, без чисел.');
            b('Подсказка сказана', doClue, 'tv-btn--primary', 'said', true);
            b('Показать ещё раз', function () { live.tvStep = 'away'; changed(); }, '', 'again');
            var sw3 = b(swapLabel, doSwap, '', 'swap');
            if (!swapsLeft) { sw3.setAttribute('data-disabled', ''); sw3.classList.add('is-disabled'); }
          }
          break;
        case 'guess':
          eyebrow(turnLine);
          title('Крутите стрелку!');
          text(phonesUsable() && roomPlayers().length ? '◀ ▶ на пульте (держите — быстрее) или кнопки на телефонах. Экстрасенс молчит.' : '◀ ▶ на пульте (держите — быстрее), цифры — сразу на число. Экстрасенс молчит.');
          self.digitsEl = el('div', 'phase-digits', '', box);
          self.lockBtn = b('Зафиксировать на ' + G.needle, confirmLock, 'tv-btn--primary', 'lock', true);
          break;
        case 'bet':
          var o = 1 - G.turn;
          var e = el('div', 'tv-eyebrow phase-eyebrow', 'Ставка: ' + q(teamName(o)), box); e.style.color = Volna.TEAMS[o].color;
          title('Цель левее или правее стрелки?');
          text('Угадаете — +1 очко. Если стрелка попала в центр, ставка не играет.');
          var two = el('div', 'bet-row', null, btns);
          var L = btn('◀ Левее', function () { doBet('left', null); }, 'bet-btn', 'bet-left', true);
          var R = btn('Правее ▶', function () { doBet('right', null); }, 'bet-btn', 'bet-right');
          two.appendChild(L); two.appendChild(R);
          L.addEventListener('tv:focus', function () { self.dial.shade('left', Volna.TEAMS[o].color); });
          R.addEventListener('tv:focus', function () { self.dial.shade('right', Volna.TEAMS[o].color); });
          setTimeout(function () { var f = TV.focused(); if (f === R) { self.dial.shade('right', Volna.TEAMS[o].color); } else { self.dial.shade('left', Volna.TEAMS[o].color); } }, 0);
          break;
        case 'reveal':
          if (!live.revealed) { eyebrow(turnLine); title('Открываем…'); break; }
          self.buildReveal(box, btns, b);
          break;
        default:
          title('Игра окончена');
          b('Итоги', function () { TV.replace('result'); }, 'tv-btn--primary', 'res', true);
      }
      if (btns.children.length >= 3) { btns.classList.add('phase-btns--3'); }
    },
    buildReveal: function (box, btns, b) {
      var L = G.last, T = G.cfg.mode === 'teams';
      box.classList.add('phase--reveal');
      var big = el('div', 'rev-big', null, box);
      var got = T ? L.pts : L.got;
      var n = el('span', 'rev-pts' + (got ? '' : ' is-zero'), got ? '+' + got : '0', big);
      if (T) { n.style.color = got ? Volna.TEAMS[L.team].color : ''; }
      var bt = el('div', 'rev-text', null, big);
      el('div', 'rev-title', L.pts === 4 ? 'В яблочко!' : L.pts === 3 ? 'Очень близко!' : L.pts === 2 ? 'Рядом!' : 'Мимо!', bt);
      el('div', 'phase-text', T ? pts(L.pts) + ' команде ' + q(teamName(L.team)) : pts(L.got) + (L.bonus ? ' и ещё одна карточка!' : ''), bt);
      el('div', 'rev-line', 'Цель — ' + L.target + ', стрелка — ' + L.needle, box);
      if (T) {
        var o = 1 - L.team, bl = el('div', 'rev-line', null, box);
        bl.textContent = !L.bet ? 'Ставки не было' : L.pts === 4 ? 'Ставка ' + q(teamName(o)) + ' не играет — центр' : (L.betOk ? q(teamName(o)) + ' угадала ' + (L.bet === 'left' ? '«левее»' : '«правее»') + ': +1' : q(teamName(o)) + ' не угадала ' + (L.bet === 'left' ? '«левее»' : '«правее»'));
        if (L.betOk) { bl.classList.add('is-yes'); }
        if (L.extra) { el('div', 'rev-line is-yes', 'Центр, а вы отстаёте — ходите ещё раз!', box); }
        if (G.overtime && G.winner < 0) { el('div', 'rev-line is-yes', 'Ничья на финише — играем ещё круг', box); }
      } else if (L.record) {
        el('div', 'rev-line is-yes', 'Новый рекорд!', box);
      }
      b(Volna.isOver(G) ? 'Итоги' : 'Дальше', doNext, 'tv-btn--primary', 'next', true);
    },
    onKey: function (key, ev) {
      if (!G) { return false; }
      if (key === K.BACK) { pauseMenu(); return true; }
      if (G.phase === 'guess') {
        if (key === K.LEFT || key === K.RIGHT) {
          var rep = ev && ev.repeat;
          this.held = rep ? (this.held || 0) + 1 : 0;
          var step = this.held > 12 ? 3 : this.held > 5 ? 2 : 1;
          doNeedle(G.needle + (key === K.LEFT ? -step : step));
          return true;
        }
        var dg = TV.digit(key);
        if (dg >= 0) {
          var t = now();
          live.digits = (t - live.digitsAt < 1600 ? live.digits : '') + dg;
          live.digitsAt = t;
          var v = parseInt(live.digits, 10);
          if (live.digits.length >= 3 || (live.digits.length === 2 && live.digits !== '10')) { doNeedle(Math.min(100, v)); live.digits = ''; }
          else if (live.digits === '10') { doNeedle(10); }
          dirty = true; flushPaint();
          return true;
        }
      }
      return false;
    }
  });
  function confirmLock() {
    if (!G || G.phase !== 'guess') { return; }
    TV.dialog({ title: 'Зафиксировать на ' + G.needle + '?', text: G.cfg.mode === 'teams' ? 'Потом соперники ставят: цель левее или правее.' : 'Стрелку больше не сдвинуть — открываем шкалу.',
      buttons: [{ label: 'Да, фиксируем', primary: true, onPick: doLock }, { label: 'Ещё покрутим' }] });
  }
  function pauseMenu() {
    if (!G) { TV.back(); return; }
    if (live.tvStep === 'show') { hideTvTarget(); changed(); }
    var buttons = [{ label: 'Продолжить', primary: true }];
    if (phonesUsable()) { buttons.push({ label: 'Подключить телефоны', onPick: joinDialog }); }
    if (G.phase !== 'reveal') { buttons.push({ label: 'Другая цель и карточка', onPick: doSkip }); }
    buttons.push({ label: 'В меню (игра сохранится)', onPick: function () { leaveGame(true); TV.home(); } });
    buttons.push({ label: 'Закончить игру', onPick: function () {
      TV.dialog({ title: 'Закончить игру?', text: 'Счёт пропадёт.', buttons: [{ label: 'Нет', primary: true }, { label: 'Закончить', onPick: function () { leaveGame(false); TV.home(); } }] });
    } });
    TV.dialog({ title: 'Пауза', buttons: buttons });
  }

  /* ================================================================ result */
  screen('result', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Итоги', hints: [['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'в меню']] });
      if (G && G.cfg.festive) { inlineFlake(ui.title); }
      var box = el('div', 'result', null, ui.body);
      if (!G) { return; }
      var T = G.cfg.mode === 'teams';
      var bulls = 0, bets = 0, i;
      for (i = 0; i < G.hist.length; i++) { if (G.hist[i].pts === 4) { bulls++; } if (G.hist[i].betOk) { bets++; } }
      if (T) {
        var w = G.winner;
        el('div', 'tv-eyebrow', 'Победа!', box).style.color = Volna.TEAMS[w].color;
        var h = el('div', 'tv-h1 result-title', q(teamName(w)), box);
        h.style.color = Volna.TEAMS[w].color;
        var sc = el('div', 'result-score', null, box);
        var a = el('span', null, String(G.teams[0].score), sc); a.style.color = Volna.TEAMS[0].color;
        el('span', 'result-colon', ':', sc);
        var c = el('span', null, String(G.teams[1].score), sc); c.style.color = Volna.TEAMS[1].color;
        var names = el('div', 'result-names', null, box);
        el('span', null, teamName(0), names); el('span', null, teamName(1), names);
      } else {
        var r = Volna.rating(G.coop.total);
        el('div', 'tv-eyebrow', 'Все вместе', box);
        el('div', 'tv-h1 result-title', r.title, box);
        var sc2 = el('div', 'result-score', null, box);
        el('span', null, String(G.coop.total), sc2);
        el('div', 'tv-lead', r.text + ' · ' + pts(G.coop.total) + ' за ' + G.coop.cards + ' ' + Volna.plural(G.coop.cards, 'карточку', 'карточки', 'карточек'), box);
      }
      var st = el('div', 'tv-stats result-stats', null, box);
      function stat(v, l) { var s = el('div', 'tv-stat', null, st); el('div', 'tv-stat-value', String(v), s); el('div', 'tv-stat-label', l, s); }
      stat(G.hist.length, Volna.plural(G.hist.length, 'ход', 'хода', 'ходов'));
      stat(bulls, 'в центр');
      if (T) { stat(bets, Volna.plural(bets, 'ставка сыграла', 'ставки сыграли', 'ставок сыграло')); }
      else { stat(stats.coopBest, 'рекорд'); }
      var row = el('div', 'tv-row tv-row--center tv-mt-3', null, box);
      row.appendChild(btn('Ещё партия', function () { startGame(true); }, 'tv-btn--primary', 'again', true));
      row.appendChild(btn('В меню', function () { leaveGame(false); TV.home(); }, null, 'menu'));
    },
    onKey: function (key) {
      if (key === K.BACK) { leaveGame(false); TV.home(); return true; }
      return false;
    }
  });

  /* ================================================================ start */
  window.VolnaApp = {
    state: function () { return G; },
    live: function () { return live; },
    hub: function () { return { state: hub.state, code: hub.code, usable: phonesUsable(), url: hub.joinUrl }; },
    prefs: function () { return prefs; },
    stats: function () { return stats; },
    sent: function () { return sent; },
    lobbyCfg: function () { return lobbyCfg(); }
  };

  TV.go('home');
  hubCheck();
})();
