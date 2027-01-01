/* ==========================================================================
   tvkit.js — tiny dependency-free kit for remote-controlled TV games.
   Plain ES5, no build step. Exposes one global: TV.
   See README.md for the contract.
   ========================================================================== */
(function (window, document) {
  'use strict';

  var STAGE_W = 1920;
  var STAGE_H = 1080;

  var TV = {};
  TV.version = '1.4.0';

  /* ------------------------------------------------------------------------
     Platform: 'tizen' (Samsung), 'webos' (LG) or 'browser' (desktop testing)
     ------------------------------------------------------------------------ */
  function detectPlatform() {
    var ua = '';
    try { ua = String(window.navigator.userAgent || ''); } catch (e) { ua = ''; }
    if (window.tizen || /Tizen/i.test(ua)) { return 'tizen'; }
    if (window.webOSSystem || window.PalmSystem || /Web0S|webOS/i.test(ua)) { return 'webos'; }
    return 'browser';
  }
  var PLATFORM = detectPlatform();
  TV.platform = PLATFORM;

  /* ------------------------------------------------------------------------
     Language (kit 1.3): 'en' or 'ru', known as soon as this file has run (before TV.init).
     One global choice for all games: localStorage['tv.lang'] (plain 'en' / 'ru'). The first start is
     English. '?lang=ru' / '?lang=en' in the page address overrides it for debugging (not stored).
       TV.L('Играть', 'Play')  -> the string for the current language (no `en` -> the Russian one)
       TV.setLang('ru')        -> store the choice and reload the page (the game redraws in that language)
       TV.langButton(cls?)     -> a focusable kit button «Language: English» / «Язык: Русский» that switches
     ------------------------------------------------------------------------ */
  var LANG_KEY = 'tv.lang';
  function validLang(l) {
    l = String(l === undefined || l === null ? '' : l).replace(/^["'\s]+|["'\s]+$/g, '').toLowerCase();
    return l === 'en' || l === 'ru' ? l : null;
  }
  function urlLang() {
    var m = null;
    try { m = /[?&]lang=([^&#]*)/.exec(String(window.location.search || '')); } catch (e) { m = null; }
    return m ? validLang(decodeURIComponent(m[1])) : null;
  }
  function storedLang() {
    try { return validLang(window.localStorage.getItem(LANG_KEY)); } catch (e) { return null; }
  }
  TV.lang = urlLang() || storedLang() || 'en';
  try { document.documentElement.lang = TV.lang; } catch (e) { /* ignore */ }

  TV.L = function (ru, en) {
    if (TV.lang === 'en' && en !== undefined && en !== null) { return en; }
    return ru;
  };

  /* TV.setLang('en'|'ru' [, noReload]) -> false for an unknown language. Stores the choice and reloads the page;
     a '?lang=' in the address is rewritten to the new value, so the reload does not switch back. */
  TV.setLang = function (lang, noReload) {
    var l = validLang(lang);
    if (!l) { return false; }
    try { window.localStorage.setItem(LANG_KEY, l); } catch (e) { /* storage full / disabled: this session only */ }
    var fromUrl = urlLang();
    if (l === TV.lang && !fromUrl) { return true; }
    if (noReload) {
      TV.lang = l;
      try { document.documentElement.lang = l; } catch (e2) { /* ignore */ }
      return true;
    }
    try {
      if (fromUrl) {
        var loc = window.location;
        var search = String(loc.search).replace(/([?&]lang=)[^&#]*/, '$1' + l);
        loc.replace(loc.pathname + search + (loc.hash || ''));
      } else {
        window.location.reload();
      }
    } catch (e3) { /* ignore */ }
    return true;
  };

  /* TV.langButton('tv-btn--small') -> «Language: English» / «Язык: Русский»; OK switches to the other one */
  TV.langButton = function (extraClass) {
    var label = TV.lang === 'en' ? 'Language: English' : 'Язык: Русский';
    var b = TV.button(label, function () {
      TV.setLang(TV.lang === 'en' ? 'ru' : 'en');
    }, 'tv-btn--lang' + (extraClass ? ' ' + extraClass : ''), { id: 'tv-lang' });
    b.setAttribute('lang', TV.lang);
    return b;
  };

  /* ------------------------------------------------------------------------
     Keys
     ------------------------------------------------------------------------ */
  var KEY = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40,
    OK: 13,
    BACK: 10009,
    EXIT: 10182,
    PLAY: 415, PAUSE: 19, PLAYPAUSE: 10252,
    STOP: 413, REWIND: 412, FASTFWD: 417,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406,
    D0: 48, D1: 49, D2: 50, D3: 51, D4: 52, D5: 53, D6: 54, D7: 55, D8: 56, D9: 57
  };
  TV.KEY = KEY;

  /* webOS TV 1.x reports the Magic Remote cursor appearing/disappearing as keys */
  var WEBOS_CURSOR_SHOW = 1536;
  var WEBOS_CURSOR_HIDE = 1537;

  var TIZEN_KEYS = [
    'MediaPlayPause', 'MediaPlay', 'MediaPause',
    'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
    'Exit'
  ];

  function registerTizenKeys() {
    if (!window.tizen || !window.tizen.tvinputdevice) { return; }
    for (var i = 0; i < TIZEN_KEYS.length; i++) {
      try { window.tizen.tvinputdevice.registerKey(TIZEN_KEYS[i]); } catch (e) { /* key not supported */ }
    }
  }

  function isTextField(el) {
    if (!el || !el.tagName) { return false; }
    var t = el.tagName.toLowerCase();
    return t === 'input' || t === 'textarea' || t === 'select' || el.isContentEditable === true;
  }

  /* Map a keyboard event to a TV.KEY code. Unknown keys pass through as keyCode. */
  function normalizeKey(ev) {
    var c = ev.keyCode || ev.which || 0;
    if (c >= 96 && c <= 105) { return c - 48; }                    /* numpad digits */
    if ((c === 27 || c === 8) && !isTextField(document.activeElement)) { return KEY.BACK; }
    if (c === 461) { return KEY.BACK; }                             /* LG webOS "back" */
    return c;
  }

  /* 0..9 for a digit key, otherwise -1 */
  TV.digit = function (key) {
    return (key >= 48 && key <= 57) ? key - 48 : -1;
  };

  function isArrow(k) { return k === KEY.LEFT || k === KEY.RIGHT || k === KEY.UP || k === KEY.DOWN; }

  /* ------------------------------------------------------------------------
     Small DOM helpers
     ------------------------------------------------------------------------ */
  /* TV.el('div', 'tv-card', 'text')  |  TV.el('div', 'x', [child, child])  |  TV.el('div', 'x', {attr: value}) */
  TV.el = function (tag, className, content, parent) {
    var el = document.createElement(tag || 'div');
    if (className) { el.className = className; }
    if (content !== undefined && content !== null) {
      if (typeof content === 'string' || typeof content === 'number') {
        el.textContent = String(content);
      } else if (content.nodeType) {
        el.appendChild(content);
      } else if (Object.prototype.toString.call(content) === '[object Array]') {
        for (var i = 0; i < content.length; i++) {
          if (content[i] === null || content[i] === undefined || content[i] === false) { continue; }
          el.appendChild(content[i].nodeType ? content[i] : document.createTextNode(String(content[i])));
        }
      } else if (typeof content === 'object') {
        for (var k in content) {
          if (!Object.prototype.hasOwnProperty.call(content, k)) { continue; }
          if (k === 'text') { el.textContent = String(content[k]); }
          else if (k === 'html') { el.innerHTML = String(content[k]); }
          else if (k === 'onPick') { el.addEventListener('click', content[k]); }
          else if (content[k] !== false && content[k] !== null && content[k] !== undefined) {
            el.setAttribute(k, content[k] === true ? '' : String(content[k]));
          }
        }
      }
    }
    if (parent) { parent.appendChild(el); }
    return el;
  };

  /* A focusable button. TV.button('Играть', onPick, 'tv-btn--primary', {autofocus:true}) */
  TV.button = function (label, onPick, extraClass, opts) {
    var b = TV.el('div', 'tv-btn' + (extraClass ? ' ' + extraClass : ''), label);
    b.setAttribute('data-focus', '');
    if (opts && opts.autofocus) { b.setAttribute('data-autofocus', ''); }
    if (opts && opts.id) { b.setAttribute('data-id', opts.id); }
    if (onPick) { b.addEventListener('click', function (ev) { onPick(b, ev); }); }
    return b;
  };

  TV.clear = function (el) {
    while (el && el.firstChild) { el.removeChild(el.firstChild); }
    return el;
  };

  function closest(el, test) {
    while (el && el.nodeType === 1) {
      if (test(el)) { return el; }
      el = el.parentNode;
    }
    return null;
  }

  function hasAttr(name) {
    return function (el) { return el.hasAttribute && el.hasAttribute(name); };
  }

  function contains(root, el) {
    return !!(root && el && (root === el || root.contains(el)));
  }

  /* ------------------------------------------------------------------------
     State
     ------------------------------------------------------------------------ */
  var cfg = { id: 'tvgame', title: '', autoSfx: true, exitConfirm: true, pointer: null, keepAwake: true };
  var inited = false;
  var stage = null;
  var scale = 1;
  var screens = {};        /* name -> definition */
  var stack = [];          /* entries: {name, def, root, params, lastFocus, timers} */
  var dialogs = [];        /* open dialogs: {layer, box, prevFocus, onClose} */
  var focused = null;
  var renderingEntry = null;

  function top() { return stack.length ? stack[stack.length - 1] : null; }
  function topDialog() { return dialogs.length ? dialogs[dialogs.length - 1] : null; }

  /* The element that currently owns the remote: open dialog or current screen */
  function scopeRoot() {
    var d = topDialog();
    if (d) { return d.layer; }
    var t = top();
    return t ? t.root : null;
  }

  /* ------------------------------------------------------------------------
     Keep the screen awake (kit 1.2). Party games are played from phones, so the remote may stay untouched
     for a long time and the TV would start its screensaver / "auto protection". While a kit app is in the
     foreground the kit asks the TV to keep the screen on, and gives it back when the app is hidden or exits.
       Samsung: tizen.power.request('SCREEN', 'SCREEN_NORMAL') (privilege http://tizen.org/privilege/power,
                in config.template.xml) + webapis.appcommon.setScreenSaver(SCREEN_SAVER_OFF) (webapis.js, which
                build.py adds to index.html of the .wgt as <script src="$WEBAPIS/webapis/webapis.js">; without it
                only the power request is made). If "Auto Protection Time" is off in the TV settings, the
                screensaver call has no effect (Samsung guide) — nothing to keep on then.
       LG webOS: no runtime API for web apps (LG: "the screensaver always works except while playing a video in
                full screen"). build.py writes "screenSaverProperties": {"preferredType": 2} into appinfo.json
                (documented; OLED + webOS 5+: 30-minute timeout, dims instead of the full screensaver).
     TV.init({keepAwake: false}) opts out; TV.keepAwake(false/true) switches it at run time.
     ------------------------------------------------------------------------ */
  var awake = { want: false, on: false, wapi: 'none', log: [] };
  function awakeLog(s) { awake.log.push(s); if (awake.log.length > 30) { awake.log.shift(); } }
  /* webapis.js is put into the .wgt by build.py (Samsung documents a static <script> in index.html). The kit
     does not load it on its own: a missing file would only add console noise on a desktop with a tizen shim. */
  function withWebapis(cb) {
    var w = window.webapis;
    if (w && w.appcommon && typeof w.appcommon.setScreenSaver === 'function') { awake.wapi = 'loaded'; cb(w); return; }
    if (awake.wapi !== 'missing') { awake.wapi = 'missing'; awakeLog('webapis.appcommon not available'); }
  }
  function applyAwake(on) {
    on = !!on;
    if (on === awake.on) { return; }
    awake.on = on;
    if (PLATFORM !== 'tizen') { return; }
    try {
      if (window.tizen && window.tizen.power) {
        if (on) { window.tizen.power.request('SCREEN', 'SCREEN_NORMAL'); } else { window.tizen.power.release('SCREEN'); }
        awakeLog('power ' + (on ? 'request SCREEN_NORMAL' : 'release SCREEN'));
      }
    } catch (e) { awakeLog('power failed: ' + e); }
    withWebapis(function (w) {
      try {
        var st = w.appcommon.AppCommonScreenSaverState || {};
        w.appcommon.setScreenSaver(awake.on ? st.SCREEN_SAVER_OFF : st.SCREEN_SAVER_ON,
          function () { awakeLog('screensaver ' + (awake.on ? 'off' : 'on')); },
          function (err) { awakeLog('screensaver failed: ' + (err && err.message)); });
      } catch (e) { awakeLog('screensaver failed: ' + e); }
    });
  }
  function syncAwake() { applyAwake(awake.want && !document.hidden && !TV.exited); }
  /* TV.keepAwake(true|false) — switch; TV.keepAwake() -> {want, on, platform, webapis, log} */
  TV.keepAwake = function (on) {
    if (on !== undefined) { awake.want = !!on; syncAwake(); }
    return { want: awake.want, on: awake.on, platform: PLATFORM, webapis: awake.wapi, log: awake.log.slice(0) };
  };

  /* ------------------------------------------------------------------------
     Init / stage
     ------------------------------------------------------------------------ */
  TV.init = function (options) {
    options = options || {};
    for (var k in options) {
      if (Object.prototype.hasOwnProperty.call(options, k)) { cfg[k] = options[k]; }
    }
    if (!document.body) {
      throw new Error('TV.init: document.body is not ready — put the <script> tags at the end of <body>.');
    }
    if (inited) { return TV; }
    inited = true;

    stage = document.querySelector('.tv-stage');
    if (!stage) {
      stage = TV.el('div', 'tv-stage');
      document.body.appendChild(stage);
    }
    if (cfg.accent) { document.documentElement.style.setProperty('--accent', cfg.accent); }
    if (cfg.accentInk) { document.documentElement.style.setProperty('--accent-ink', cfg.accentInk); }
    if (cfg.title && !document.title) { document.title = cfg.title; }

    soundOn = TV.store.get('tvkit.sound', true) !== false;

    registerTizenKeys();
    fit();
    window.addEventListener('resize', fit);
    document.addEventListener('keydown', onKeyDown, false);
    document.addEventListener('keyup', onKeyUp, false);
    window.addEventListener('blur', function () { held = {}; });
    document.addEventListener('visibilitychange', function () { held = {}; });
    /* keep the screen on while the app is in the foreground (see TV.keepAwake) */
    awake.want = cfg.keepAwake !== false;
    document.addEventListener('visibilitychange', syncAwake);
    window.addEventListener('pagehide', function () { applyAwake(false); });
    syncAwake();
    stage.addEventListener('click', onStageClickCapture, true);
    stage.addEventListener('click', onStageClick, false);
    /* Magic Remote pointer (LG): on by default on webOS; TV.init({pointer: true}) forces it elsewhere */
    pointer.enabled = cfg.pointer === true || (cfg.pointer !== false && PLATFORM === 'webos');
    if (pointer.enabled) { initPointer(); }
    return TV;
  };

  TV.stage = function () { return stage; };
  TV.config = function () { return cfg; };

  /* Scale the 1920x1080 stage to the window (1:1 on the TV and in 1920x1080 screenshots). */
  function fit() { fitStage(stage); }
  function fitStage(el) {
    if (!el) { return; }
    var w = window.innerWidth || STAGE_W;
    var h = window.innerHeight || STAGE_H;
    var s = Math.min(w / STAGE_W, h / STAGE_H);
    if (!(s > 0)) { s = 1; }
    scale = s;
    var ox = Math.round((w - STAGE_W * s) / 2);
    var oy = Math.round((h - STAGE_H * s) / 2);
    if (s === 1 && ox === 0 && oy === 0) {
      el.style.transform = '';
      el.style.webkitTransform = '';
    } else {
      var t = 'translate(' + ox + 'px,' + oy + 'px) scale(' + s + ')';
      el.style.transform = t;
      el.style.webkitTransform = t;
    }
  }
  TV.fit = fit;

  /* ------------------------------------------------------------------------
     First paint (kit 1.4)
     The page is "ready" once its first screen is on the stage and has settled: no DOM changes in the
     stage for READY_QUIET ms (a home screen redrawn when the hub answers, a loading screen replaced by
     the real one…), at most READY_MAX ms after the first screen. Short entrance animations still running
     then are finished (under the TV shell only), and after two frames the kit fires `tvkit:ready` on document, adds the class
     `tv-ready` to <html> and calls the TV.onReady callbacks. The TV shell keeps its launch screen up
     until then, so the first thing the player sees is the finished screen, not the page being built.
     window.TV_BOOT_BUSY (a function, set by the shell) can hold the ready while the page's first
     requests to the hub are still running (also capped by READY_MAX).
     The very first screen also has no entrance animation.
     ------------------------------------------------------------------------ */
  var READY_QUIET = 200;
  var READY_MAX = 2000;
  var boot = { started: false, done: false, cbs: [], first: true };
  TV.isReady = function () { return boot.done; };
  TV.onReady = function (cb) {
    if (typeof cb !== 'function') { return TV; }
    if (boot.done) { window.setTimeout(cb, 0); } else { boot.cbs.push(cb); }
    return TV;
  };

  function nextFrame(fn) {
    /* rAF, or a timer when the page is not being drawn (hidden WebView, background tab) */
    var called = false;
    function once() { if (!called) { called = true; fn(); } }
    try { if (window.requestAnimationFrame) { window.requestAnimationFrame(once); } } catch (e) { /* ignore */ }
    window.setTimeout(once, 250);
  }

  function finishEntranceAnimations() {
    if (!document.getAnimations) { return; }
    var list;
    try { list = document.getAnimations(); } catch (e) { return; }
    for (var i = 0; i < list.length; i++) {
      try {
        var t = list[i].effect && list[i].effect.getComputedTiming ? list[i].effect.getComputedTiming() : null;
        if (t && isFinite(t.endTime) && t.endTime <= READY_MAX && list[i].playState === 'running') { list[i].finish(); }
      } catch (e2) { /* infinite or detached: leave it */ }
    }
  }

  function bootReady() {
    if (boot.done) { return; }
    boot.done = true;
    try { document.documentElement.classList.add('tv-ready'); } catch (e) { /* ignore */ }
    var ev;
    try { ev = new window.CustomEvent('tvkit:ready'); } catch (e2) {
      try { ev = document.createEvent('Event'); ev.initEvent('tvkit:ready', false, false); } catch (e3) { ev = null; }
    }
    if (ev) { try { document.dispatchEvent(ev); } catch (e4) { report(e4); } }
    var cbs = boot.cbs; boot.cbs = [];
    for (var i = 0; i < cbs.length; i++) { try { cbs[i](); } catch (e5) { report(e5); } }
  }

  function bootWatch() {
    if (boot.started) { return; }
    boot.started = true;
    var t0 = new Date().getTime(), last = t0, obs = null, timer = null;
    function now() { return new Date().getTime(); }
    function busy() {
      try { return typeof window.TV_BOOT_BUSY === 'function' && !!window.TV_BOOT_BUSY(); } catch (e) { return false; }
    }
    function check() {
      timer = null;
      var t = now();
      if (t - t0 < READY_MAX && (t - last < READY_QUIET || busy())) {
        timer = window.setTimeout(check, Math.max(30, READY_QUIET - (t - last)));
        return;
      }
      if (obs) { try { obs.disconnect(); } catch (e) { /* ignore */ } }
      /* only under the TV shell, which covers the page until now; in a browser they play out */
      if (window.TV_SHELL) { finishEntranceAnimations(); }
      nextFrame(function () { nextFrame(bootReady); });
    }
    if (window.MutationObserver && stage) {
      try {
        obs = new window.MutationObserver(function () { last = now(); });
        obs.observe(stage, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
      } catch (e) { obs = null; }
    }
    timer = window.setTimeout(check, READY_QUIET);
  }

  /* Scale the stage before the first paint: tvkit.js is loaded right after <div class="tv-stage"> */
  try { fitStage(document.querySelector('.tv-stage')); } catch (e) { /* TV.init fits it again */ }

  /* ------------------------------------------------------------------------
     Storage
     ------------------------------------------------------------------------ */
  function storeKey(key) { return 'tv.' + cfg.id + '.' + key; }

  TV.store = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem(storeKey(key));
        if (raw === null || raw === undefined) { return fallback; }
        return JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      try {
        window.localStorage.setItem(storeKey(key), JSON.stringify(value));
        return true;
      } catch (e) {
        return false;
      }
    },
    remove: function (key) {
      try { window.localStorage.removeItem(storeKey(key)); } catch (e) { /* ignore */ }
    }
  };

  /* ------------------------------------------------------------------------
     Daily seed + RNG
     ------------------------------------------------------------------------ */
  /* Whole days since 2026-01-01 in local time (2026-01-01 -> 0). */
  TV.dayNumber = function (date) {
    var d = date || new Date();
    var a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    var b = Date.UTC(2026, 0, 1);
    return Math.round((a - b) / 86400000);
  };

  function hashString(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul ? Math.imul(h, 16777619) : ((h * 16777619) | 0);
      h = h >>> 0;
    }
    return h >>> 0;
  }

  function imul(a, b) {
    if (Math.imul) { return Math.imul(a, b); }
    var ah = (a >>> 16) & 0xffff, al = a & 0xffff, bh = (b >>> 16) & 0xffff, bl = b & 0xffff;
    return ((al * bl) + (((ah * bl + al * bh) << 16) >>> 0)) | 0;
  }

  /* mulberry32: TV.rng(123)() -> 0..1, deterministic. Seed may be a number or a string. */
  TV.rng = function (seed) {
    var a = (typeof seed === 'string') ? hashString(seed) : (Number(seed) >>> 0);
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = a;
      t = imul(t ^ (t >>> 15), t | 1);
      t ^= t + imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* Returns a NEW shuffled array (Fisher–Yates). */
  TV.shuffle = function (array, rng) {
    var r = rng || Math.random;
    var a = array.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  };

  TV.pick = function (array, rng) {
    var r = rng || Math.random;
    return array[Math.floor(r() * array.length)];
  };

  /* ------------------------------------------------------------------------
     Sound — tiny synthesised blips, no audio files
     ------------------------------------------------------------------------ */
  var soundOn = true;
  var audioCtx = null;
  var audioBroken = false;

  var SFX = {
    /* [type, [[freq, startSec, durSec], ...], gain] */
    move: ['sine', [[520, 0, 0.035]], 0.035],
    ok:   ['triangle', [[660, 0, 0.06], [880, 0.05, 0.08]], 0.06],
    good: ['triangle', [[660, 0, 0.09], [880, 0.09, 0.09], [1320, 0.18, 0.16]], 0.07],
    bad:  ['sawtooth', [[220, 0, 0.13], [165, 0.12, 0.22]], 0.045],
    win:  ['triangle', [[523, 0, 0.11], [659, 0.11, 0.11], [784, 0.22, 0.11], [1047, 0.33, 0.3]], 0.075],
    tick: ['square', [[1000, 0, 0.025]], 0.02],
    back: ['sine', [[440, 0, 0.05], [330, 0.04, 0.07]], 0.04]
  };

  function getAudio() {
    if (audioBroken) { return null; }
    if (audioCtx) { return audioCtx; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { audioBroken = true; return null; }
      audioCtx = new AC();
    } catch (e) {
      audioBroken = true;
      audioCtx = null;
    }
    return audioCtx;
  }

  TV.sfx = function (name) {
    if (!soundOn) { return; }
    var def = SFX[name];
    if (!def) { return; }
    try {
      var ctx = getAudio();
      if (!ctx) { return; }
      if (ctx.state === 'suspended' && ctx.resume) { ctx.resume(); }
      var now = ctx.currentTime + 0.005;
      var notes = def[1];
      for (var i = 0; i < notes.length; i++) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        var t0 = now + notes[i][1];
        var t1 = t0 + notes[i][2];
        osc.type = def[0];
        osc.frequency.setValueAtTime(notes[i][0], t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(def[2], t0 + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t1);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t1 + 0.02);
      }
    } catch (e) { /* sound must never break a game */ }
  };

  /* TV.sound() -> is sound on?   TV.sound(false) -> mute (persisted) */
  TV.sound = function (on) {
    if (on === undefined) { return soundOn; }
    soundOn = !!on;
    TV.store.set('tvkit.sound', soundOn);
    return soundOn;
  };

  /* ------------------------------------------------------------------------
     Timers — owned by the screen that created them; stopped when it hides
     ------------------------------------------------------------------------ */
  function ownerEntry() { return renderingEntry || top(); }

  function track(handle) {
    var e = ownerEntry();
    if (e) { e.timers.push(handle); }
    return handle;
  }

  function untrack(handle) {
    for (var i = 0; i < stack.length; i++) {
      var idx = stack[i].timers.indexOf(handle);
      if (idx >= 0) { stack[i].timers.splice(idx, 1); }
    }
  }

  function stopTimers(entry) {
    var list = entry.timers.slice();
    entry.timers = [];
    for (var i = 0; i < list.length; i++) {
      try { list[i].stop(); } catch (e) { /* ignore */ }
    }
  }

  /* TV.countdown(15, function (left) {...}, function () {...}) -> {stop, pause, resume, left} */
  TV.countdown = function (seconds, onTick, onDone) {
    var total = Math.max(0, Math.round(seconds * 1000));
    var remainingMs = total;
    var startedAt = Date.now();
    var lastShown = null;
    var iv = null;
    var stopped = false;

    function leftMs() { return iv === null ? remainingMs : Math.max(0, remainingMs - (Date.now() - startedAt)); }

    function step() {
      if (stopped) { return; }
      var ms = leftMs();
      var secs = Math.ceil(ms / 1000 - 0.0005);
      if (secs !== lastShown) {
        lastShown = secs;
        if (onTick) { onTick(secs, ms / (total || 1)); }
      }
      if (ms <= 0 && !stopped) {
        handle.stop();
        if (onDone) { onDone(); }
      }
    }

    var handle = {
      stop: function () {
        stopped = true;
        if (iv !== null) { window.clearInterval(iv); iv = null; }
        untrack(handle);
      },
      pause: function () {
        if (stopped || iv === null) { return; }
        remainingMs = leftMs();
        window.clearInterval(iv);
        iv = null;
      },
      resume: function () {
        if (stopped || iv !== null) { return; }
        startedAt = Date.now();
        iv = window.setInterval(step, 100);
      },
      left: function () { return leftMs() / 1000; }
    };

    track(handle);
    iv = window.setInterval(step, 100);
    step();
    return handle;
  };

  /* setTimeout tied to the current screen: TV.after(800, next) -> {stop} */
  TV.after = function (ms, fn) {
    var handle = {
      stop: function () { window.clearTimeout(id); untrack(handle); }
    };
    var id = window.setTimeout(function () { untrack(handle); fn(); }, ms);
    return track(handle);
  };

  /* setInterval tied to the current screen: TV.every(1000, fn) -> {stop} */
  TV.every = function (ms, fn) {
    var handle = {
      stop: function () { window.clearInterval(id); untrack(handle); }
    };
    var id = window.setInterval(fn, ms);
    return track(handle);
  };

  /* ------------------------------------------------------------------------
     Focus + spatial navigation
     ------------------------------------------------------------------------ */
  function isFocusable(el) {
    if (!el || el.nodeType !== 1 || !el.hasAttribute('data-focus')) { return false; }
    if (el.hasAttribute('data-disabled') || el.hasAttribute('hidden')) { return false; }
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function focusables(root) {
    var out = [];
    if (!root) { return out; }
    var nodes = root.querySelectorAll('[data-focus]');
    for (var i = 0; i < nodes.length; i++) {
      if (isFocusable(nodes[i])) { out.push(nodes[i]); }
    }
    return out;
  }
  TV.focusables = function () { return focusables(scopeRoot()); };

  /* Screen rectangle of an element WITHOUT its own transform. The kit owns the transform of
     focusable elements (focus = scale + lift, animated), so navigation must not depend on
     whether that transition has finished. Transforms on ancestors are respected. */
  function rectOf(el) {
    var r = el.getBoundingClientRect();
    var left = r.left, top = r.top, right = r.right, bottom = r.bottom;
    var tf = null;
    try { tf = window.getComputedStyle(el).transform; } catch (e) { tf = null; }
    if (tf && tf !== 'none') {
      var m = /^matrix\(([^)]+)\)$/.exec(tf);
      if (m) {
        var v = m[1].split(',');
        var a = parseFloat(v[0]), d = parseFloat(v[3]), e2 = parseFloat(v[4]), f = parseFloat(v[5]);
        if (a > 0 && d > 0 && !parseFloat(v[1]) && !parseFloat(v[2])) {
          var cx = (left + right) / 2 - e2 * scale;
          var cy = (top + bottom) / 2 - f * scale;
          var hw = (right - left) / (2 * a);
          var hh = (bottom - top) / (2 * d);
          left = cx - hw; right = cx + hw; top = cy - hh; bottom = cy + hh;
        }
      }
    }
    return { left: left, top: top, right: right, bottom: bottom,
             cx: (left + right) / 2, cy: (top + bottom) / 2 };
  }

  function scrollIntoView(el) {
    var box = closest(el.parentNode, function (n) {
      return n.classList && (n.classList.contains('tv-scroll') || n.hasAttribute('data-scroll'));
    });
    if (!box) { return; }
    var pad = 30 * scale;
    var r = rectOf(el);
    var c = box.getBoundingClientRect();
    if (r.top < c.top + pad) { box.scrollTop -= (c.top + pad - r.top) / scale; }
    else if (r.bottom > c.bottom - pad) { box.scrollTop += (r.bottom - (c.bottom - pad)) / scale; }
    if (r.left < c.left + pad) { box.scrollLeft -= (c.left + pad - r.left) / scale; }
    else if (r.right > c.right - pad) { box.scrollLeft += (r.right - (c.right - pad)) / scale; }
  }

  function fire(el, type, detail) {
    var ev;
    try {
      ev = new window.CustomEvent(type, { bubbles: true, detail: detail || null });
    } catch (e) {
      ev = document.createEvent('CustomEvent');
      ev.initCustomEvent(type, true, false, detail || null);
    }
    el.dispatchEvent(ev);
  }

  /* TV.focus(el) — move focus. Fires bubbling 'tv:blur' / 'tv:focus' events. */
  TV.focus = function (el, silent) { return focusEl(el, silent, false); };

  /* noScroll: focus that follows the pointer must not scroll the content under it */
  function focusEl(el, silent, noScroll) {
    if (typeof el === 'string') {
      var root = scopeRoot();
      el = root ? root.querySelector(el) : null;
    }
    if (!el || !isFocusable(el)) { return false; }
    if (focused === el) { return true; }
    var prev = focused;
    if (prev) {
      prev.classList.remove('is-focus');
      if (contains(document.documentElement, prev)) { fire(prev, 'tv:blur'); }
    }
    focused = el;
    el.classList.add('is-focus');
    if (!noScroll) { scrollIntoView(el); }
    var t = top();
    if (t && !topDialog() && contains(t.root, el)) { t.lastFocus = el; }
    fire(el, 'tv:focus');
    if (!silent && cfg.autoSfx) { TV.sfx('move'); }
    return true;
  }

  TV.focused = function () { return focused; };

  function clearFocus() {
    if (focused) { focused.classList.remove('is-focus'); }
    focused = null;
  }

  function initialFocus(root, preferred) {
    clearFocus();
    if (preferred && contains(root, preferred) && isFocusable(preferred)) { return TV.focus(preferred, true); }
    var auto = root.querySelectorAll('[data-autofocus]');
    for (var i = 0; i < auto.length; i++) {
      if (isFocusable(auto[i])) { return TV.focus(auto[i], true); }
    }
    var list = focusables(root);
    if (list.length) { return TV.focus(list[0], true); }
    return false;
  }

  var DIRS = {};
  DIRS[KEY.LEFT] = 'left';
  DIRS[KEY.RIGHT] = 'right';
  DIRS[KEY.UP] = 'up';
  DIRS[KEY.DOWN] = 'down';

  /* gap between two 1-D segments, 0 when they overlap */
  function gap(a1, a2, b1, b2) {
    if (b1 > a2) { return b1 - a2; }
    if (a1 > b2) { return a1 - b2; }
    return 0;
  }

  /* Geometry-based nearest neighbour in a direction. */
  function findNext(cur, dir, list) {
    var c = rectOf(cur);
    var best = null;
    var bestScore = Infinity;
    var EPS = 2 * scale;
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el === cur) { continue; }
      var r = rectOf(el);
      var main, ortho, ahead;
      if (dir === 'right') {
        ahead = r.cx > c.cx + EPS && r.right > c.right + EPS;
        main = Math.max(0, r.left - c.right);
        ortho = gap(c.top, c.bottom, r.top, r.bottom);
      } else if (dir === 'left') {
        ahead = r.cx < c.cx - EPS && r.left < c.left - EPS;
        main = Math.max(0, c.left - r.right);
        ortho = gap(c.top, c.bottom, r.top, r.bottom);
      } else if (dir === 'down') {
        ahead = r.cy > c.cy + EPS && r.bottom > c.bottom + EPS;
        main = Math.max(0, r.top - c.bottom);
        ortho = gap(c.left, c.right, r.left, r.right);
      } else {
        ahead = r.cy < c.cy - EPS && r.top < c.top - EPS;
        main = Math.max(0, c.top - r.bottom);
        ortho = gap(c.left, c.right, r.left, r.right);
      }
      if (!ahead) { continue; }
      /* elements in the "beam" (ortho === 0) win; off-beam ones pay 3x for sideways distance */
      var centre = (dir === 'left' || dir === 'right') ? Math.abs(r.cy - c.cy) : Math.abs(r.cx - c.cx);
      var score = main + ortho * 3 + (ortho > 0 ? 40 * scale : 0) + centre * 0.02;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    return best;
  }

  /* Wrap-around inside the nearest [data-wrap] container ("", "x" or "y"). */
  function findWrap(cur, dir, scope) {
    var horizontal = (dir === 'left' || dir === 'right');
    var box = closest(cur.parentNode, function (n) {
      if (!n.hasAttribute || !n.hasAttribute('data-wrap')) { return false; }
      var v = n.getAttribute('data-wrap');
      return v === '' || v === 'both' || (horizontal ? v === 'x' : v === 'y');
    });
    if (!box || !contains(scope, box)) { return null; }
    var list = focusables(box);
    var c = rectOf(cur);
    var best = null;
    var bestScore = Infinity;
    for (var i = 0; i < list.length; i++) {
      if (list[i] === cur) { continue; }
      var r = rectOf(list[i]);
      var ortho = horizontal ? gap(c.top, c.bottom, r.top, r.bottom) : gap(c.left, c.right, r.left, r.right);
      var pos;
      if (dir === 'right') { pos = r.left; }
      else if (dir === 'left') { pos = -r.right; }
      else if (dir === 'down') { pos = r.top; }
      else { pos = -r.bottom; }
      var score = ortho * 1000 + pos;
      if (score < bestScore) { bestScore = score; best = list[i]; }
    }
    return best;
  }

  /* TV.move('left'|'right'|'up'|'down') -> true if focus moved */
  TV.move = function (dir) {
    var scope = scopeRoot();
    if (!scope) { return false; }
    var list = focusables(scope);
    if (!list.length) { return false; }
    if (!focused || !contains(scope, focused) || !isFocusable(focused)) {
      return initialFocus(scope, null);
    }
    var next = null;
    /* explicit override: data-nav-right="#id" (selector inside the screen), or "none" to block */
    var explicit = focused.getAttribute('data-nav-' + dir);
    if (explicit) {
      if (explicit === 'none') { return false; }
      try { next = scope.querySelector(explicit); } catch (e) { next = null; }
      if (next && !isFocusable(next)) { next = null; }
    }
    if (!next) { next = findNext(focused, dir, list); }
    if (!next) { next = findWrap(focused, dir, scope); }
    if (!next) { return false; }
    return TV.focus(next);
  };

  /* OK on the focused element: fires its click handlers and data-action. */
  var synthClick = 0;      /* > 0 while TV.activate dispatches its own click */

  TV.activate = function (el) {
    el = el || focused;
    if (!el || !isFocusable(el)) { return false; }
    if (cfg.autoSfx && !el.hasAttribute('data-silent')) { TV.sfx('ok'); }
    synthClick++;
    try { el.click(); } finally { synthClick--; }
    return true;
  };

  function runAction(el) {
    var name = el.getAttribute('data-action');
    if (!name) { return; }
    var t = top();
    if (!t) { return; }
    var actions = t.def.actions;
    if (actions && typeof actions[name] === 'function') {
      actions[name].call(t.def, el, el.getAttribute('data-value'));
    }
  }

  /* One path for remote OK (el.click()), a Magic Remote pointer click and a mouse click on the desktop.
     Capture phase: a clicked element gets the focus BEFORE its own click handlers run, so a handler
     that moves the focus elsewhere (or reads TV.focused()) is not overridden afterwards. */
  function onStageClickCapture(ev) {
    var el = closest(ev.target, hasAttr('data-focus'));
    if (!el || !isFocusable(el)) { return; }
    if (!contains(scopeRoot(), el)) { return; }
    if (focused !== el) { focusEl(el, true, pointer.enabled && !synthClick); }
    if (pointer.enabled && !synthClick && cfg.autoSfx && !el.hasAttribute('data-silent')) { TV.sfx('ok'); }
  }

  /* Bubble phase, after the element's own click handlers: data-action. */
  function onStageClick(ev) {
    var el = closest(ev.target, hasAttr('data-focus'));
    if (!el || !isFocusable(el)) { return; }
    var scope = scopeRoot();
    if (!contains(scope, el)) { return; }
    runAction(el);
  }

  /* ------------------------------------------------------------------------
     Magic Remote pointer (LG webOS). The remote has two modes:
     - 5-way: arrows + OK, no cursor — handled exactly like the Samsung remote;
     - pointer: a cursor like a mouse. Hovering a focusable focuses it (no scrolling, no blip);
       OK clicks what is under the cursor. webOS may deliver BOTH a keydown 13 and a click for one
       press, so in pointer mode the keydown activates the hovered element and the click that
       follows is swallowed — one press, one activation, whichever of the two arrives.
     Focus stays on the last hovered element when the cursor leaves it, so switching back to the
     arrows continues from there. A DOM change under a still cursor never steals the focus.
     ------------------------------------------------------------------------ */
  var pointer = { enabled: false, on: false, x: null, y: null, over: null, swallow: 0, swallowUntil: 0 };

  function setPointer(on) {
    on = !!on;
    if (!on) { pointer.over = null; }
    if (pointer.on === on) { return; }
    pointer.on = on;
    if (stage) {
      if (on) { stage.classList.add('tv-pointer'); } else { stage.classList.remove('tv-pointer'); }
    }
  }

  /* TV.pointer() -> is the Magic Remote cursor in use right now */
  TV.pointer = function () { return pointer.on; };

  function onCursorState(ev) {
    var d = ev && ev.detail;
    setPointer(!!(d && d.visibility));
  }

  function onPointerMove(ev) {
    var x = ev.clientX, y = ev.clientY;
    /* the engine sends mousemove/mouseover when the DOM changes under a still cursor: ignore */
    if (x === pointer.x && y === pointer.y) { return; }
    var first = pointer.x === null;
    pointer.x = x;
    pointer.y = y;
    /* the very first event only gives the position: engines send one at load without any movement */
    if (first) { return; }
    setPointer(true);
    var el = closest(ev.target, hasAttr('data-focus'));
    var scope = scopeRoot();
    if (!el || !contains(scope, el) || !isFocusable(el)) { pointer.over = null; return; }
    pointer.over = el;
    if (focused !== el) { focusEl(el, true, true); }
  }

  function onPointerLeave() { pointer.over = null; }

  /* A user click (not TV.activate) that belongs to an OK press already handled as a key: drop it. */
  function onClickSwallow(ev) {
    if (synthClick) { return; }
    if (pointer.swallow > 0 && Date.now() <= pointer.swallowUntil) {
      pointer.swallow--;
      if (ev.stopPropagation) { ev.stopPropagation(); }
      if (ev.preventDefault) { ev.preventDefault(); }
      return;
    }
    pointer.swallow = 0;
  }

  /* The wheel scrolls the .tv-scroll / [data-scroll] box under the cursor. */
  function onWheel(ev) {
    var box = closest(ev.target, function (n) {
      return n.classList && (n.classList.contains('tv-scroll') || n.hasAttribute('data-scroll'));
    });
    if (!box || !contains(scopeRoot(), box)) { return; }
    var dy = ev.deltaY;
    if (typeof dy !== 'number') { dy = -(ev.wheelDelta || 0); }
    if (ev.deltaMode === 1) { dy *= 40; }
    box.scrollTop += dy / (scale || 1);
    if (ev.preventDefault) { ev.preventDefault(); }
  }

  function initPointer() {
    document.addEventListener('cursorStateChange', onCursorState, false);
    document.addEventListener('mousemove', onPointerMove, true);
    document.addEventListener('mouseleave', onPointerLeave, false);
    document.addEventListener('click', onClickSwallow, true);
    stage.addEventListener('wheel', onWheel, false);
    document.addEventListener('visibilitychange', function () { if (document.hidden) { setPointer(false); } });
  }

  /* Pointer mode: what the remote's keys mean. Returns true when the key is fully handled here. */
  function pointerKey(key, ev) {
    if (key === WEBOS_CURSOR_SHOW) { setPointer(true); return true; }
    if (key === WEBOS_CURSOR_HIDE) { setPointer(false); return true; }
    if (!pointer.on) { return false; }
    if (isArrow(key)) { setPointer(false); return false; }   /* the TV hides the cursor: back to 5-way */
    if (key !== KEY.OK) { return false; }
    /* OK while the cursor is shown: one click is coming (or not) — swallow it */
    pointer.swallow = 1;
    pointer.swallowUntil = Date.now() + 1500;
    var over = pointer.over;
    if (over && (!contains(scopeRoot(), over) || !isFocusable(over))) { over = null; }
    if (!over) {
      /* cursor over nothing: the screen may still use OK ("OK — дальше"), the kit activates nothing */
      if (!topDialog()) {
        var t = top();
        if (t && t.def.onKey) {
          try { t.def.onKey.call(t.def, key, ev); } catch (e) { report(e); }
        }
      }
      return true;
    }
    if (focused !== over) { focusEl(over, true, true); }
    return false;                    /* normal OK handling on the hovered (= focused) element */
  }

  /* ------------------------------------------------------------------------
     Screens
     ------------------------------------------------------------------------ */
  /* TV.screen('home', {render: function (root, params) {}, onKey, onShow, onHide, actions: {}}) */
  TV.screen = function (name, def) {
    screens[name] = def || {};
    return TV;
  };

  function need(name) {
    if (!inited) { throw new Error('TV: call TV.init({id: ...}) first'); }
    var def = screens[name];
    if (!def) { throw new Error('TV: unknown screen "' + name + '"'); }
    return def;
  }

  function closeAllDialogs() {
    while (dialogs.length) { closeDialog(topDialog(), true); }
  }

  function hideEntry(entry) {
    stopTimers(entry);
    if (entry.def.onHide) {
      try { entry.def.onHide.call(entry.def, entry.root); } catch (e) { report(e); }
    }
    entry.root.hidden = true;
  }

  function destroyEntry(entry) {
    hideEntry(entry);
    if (entry.root.parentNode) { entry.root.parentNode.removeChild(entry.root); }
  }

  function report(e) {
    if (window.console && window.console.error) { window.console.error(e); }
  }

  function renderEntry(entry) {
    renderingEntry = entry;
    try {
      if (entry.def.render) { entry.def.render.call(entry.def, entry.root, entry.params); }
    } finally {
      renderingEntry = null;
    }
  }

  function showEntry(entry, restoreFocus) {
    entry.root.hidden = false;
    bootWatch();
    /* a dialog opened from render() keeps the focus */
    if (!topDialog()) { initialFocus(entry.root, restoreFocus ? entry.lastFocus : null); }
    if (entry.def.onShow) {
      renderingEntry = entry;
      try { entry.def.onShow.call(entry.def, entry.root, entry.params); } finally { renderingEntry = null; }
    }
  }

  function createEntry(name, params) {
    var def = need(name);
    var root = TV.el('div', 'tv-screen');
    root.setAttribute('data-screen', name);
    /* the very first screen appears without the kit's entrance animation (see "First paint") */
    if (boot.first) { boot.first = false; root.className += ' tv-screen--first'; }
    var entry = { name: name, def: def, root: root, params: params || {}, lastFocus: null, timers: [] };
    stage.appendChild(root);
    return entry;
  }

  /* TV.go('game', {level: 2}) — push a screen */
  TV.go = function (name, params) {
    need(name);
    closeAllDialogs();
    var prev = top();
    if (prev) { hideEntry(prev); }
    var entry = createEntry(name, params);
    stack.push(entry);
    renderEntry(entry);
    if (top() === entry) { showEntry(entry, false); }
    return TV;
  };

  /* TV.replace('result', {score: 3}) — swap the current screen (Back will not return to it) */
  TV.replace = function (name, params) {
    need(name);
    closeAllDialogs();
    var prev = stack.pop();
    if (prev) { destroyEntry(prev); }
    var entry = createEntry(name, params);
    stack.push(entry);
    renderEntry(entry);
    if (top() === entry) { showEntry(entry, false); }
    return TV;
  };

  /* TV.back() — pop; at the root screen asks «Выйти из игры?» / “Exit the game?” */
  TV.back = function () {
    if (topDialog()) { closeDialog(topDialog()); return TV; }
    if (stack.length <= 1) {
      if (cfg.exitConfirm === false) { TV.exit(); return TV; }
      confirmExit();
      return TV;
    }
    var entry = stack.pop();
    destroyEntry(entry);
    var prev = top();
    showEntry(prev, true);
    return TV;
  };

  /* TV.home() — pop everything down to the root screen */
  TV.home = function () {
    closeAllDialogs();
    if (stack.length <= 1) { return TV; }
    while (stack.length > 1) { destroyEntry(stack.pop()); }
    showEntry(top(), true);
    return TV;
  };

  /* TV.refresh() — re-run render() of the current screen, keep focus by data-id when possible */
  TV.refresh = function (params) {
    var entry = top();
    if (!entry) { return TV; }
    var keep = focused && contains(entry.root, focused) ? focused.getAttribute('data-id') : null;
    if (params) { entry.params = params; }
    stopTimers(entry);
    clearFocus();
    TV.clear(entry.root);
    renderEntry(entry);
    if (top() !== entry) { return TV; }
    var target = null;
    if (keep !== null) {
      var nodes = entry.root.querySelectorAll('[data-id]');
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].getAttribute('data-id') === keep) { target = nodes[i]; break; }
      }
    }
    if (!topDialog()) { initialFocus(entry.root, target); }
    return TV;
  };

  TV.current = function () {
    var t = top();
    return t ? { name: t.name, root: t.root, params: t.params, depth: stack.length } : null;
  };

  function confirmExit() {
    TV.dialog({
      title: TV.L('Выйти из игры?', 'Exit the game?'),
      text: cfg.title ? TV.L('«' + cfg.title + '» закроется.', '“' + cfg.title + '” will close.') : '',
      buttons: [
        { label: TV.L('Остаться', 'Stay'), primary: true },
        { label: TV.L('Выйти', 'Exit'), onPick: function () { TV.exit(); } }
      ]
    });
  }

  /* TV.exit() — close the app */
  TV.exit = function () {
    TV.exited = true;
    applyAwake(false);
    try {
      if (window.tizen && window.tizen.application) {
        window.tizen.application.getCurrentApplication().exit();
        return;
      }
    } catch (e) { /* fall through */ }
    try { window.close(); } catch (e2) { /* ignore */ }
    if (PLATFORM === 'webos') {
      /* LG: an app with its own exit dialog closes with window.close(). If the page is still
         alive a moment later, hand Back to the system (exit popup / Home launcher). */
      window.setTimeout(function () {
        try {
          if (window.webOS && typeof window.webOS.platformBack === 'function') { window.webOS.platformBack(); return; }
          var sys = window.webOSSystem || window.PalmSystem;
          if (sys && typeof sys.platformBack === 'function') { sys.platformBack(); }
        } catch (e3) { /* ignore */ }
      }, 400);
    }
  };

  /* ------------------------------------------------------------------------
     Dialog / toast / hints / layout
     ------------------------------------------------------------------------ */
  /* TV.dialog({title, text, buttons: [{label, primary, onPick}], onClose, wide, column}) -> {close, el} */
  TV.dialog = function (opts) {
    opts = opts || {};
    if (!inited) { throw new Error('TV: call TV.init({id: ...}) first'); }
    var layer = TV.el('div', 'tv-dialog-layer');
    var box = TV.el('div', 'tv-dialog' + (opts.wide ? ' tv-dialog--wide' : ''), null, layer);
    if (opts.title) { TV.el('h2', 'tv-dialog-title', opts.title, box); }
    if (opts.text) { TV.el('p', 'tv-dialog-text', opts.text, box); }
    if (opts.content) { box.appendChild(opts.content); }

    var d = { layer: layer, box: box, prevFocus: focused, onClose: opts.onClose || null, closed: false };
    var buttons = opts.buttons && opts.buttons.length ? opts.buttons : [{ label: 'OK', primary: true }];
    var column = opts.column === undefined ? buttons.length > 3 : !!opts.column;   /* 4+ buttons stack */
    var row = TV.el('div', 'tv-dialog-buttons' + (column ? ' tv-dialog-buttons--col' : ''), null, box);
    var first = null;

    function add(b) {
      var btn = TV.el('div', 'tv-btn' + (b.primary ? ' tv-btn--primary' : ''), b.label, row);
      btn.setAttribute('data-focus', '');
      if (b.primary && !first) { first = btn; }
      btn.addEventListener('click', function () {
        if (d.closed) { return; }
        if (b.keepOpen !== true) { closeDialog(d, true); }
        if (b.onPick) { b.onPick(); }
      });
    }
    for (var i = 0; i < buttons.length; i++) { add(buttons[i]); }

    if (focused) { focused.classList.remove('is-focus'); }
    focused = null;
    dialogs.push(d);
    stage.appendChild(layer);
    initialFocus(layer, first);
    return { close: function () { closeDialog(d, true); }, el: box };
  };

  function closeDialog(d, silent) {
    if (!d || d.closed) { return; }
    d.closed = true;
    var idx = dialogs.indexOf(d);
    if (idx >= 0) { dialogs.splice(idx, 1); }
    if (d.layer.parentNode) { d.layer.parentNode.removeChild(d.layer); }
    clearFocus();
    var scope = scopeRoot();
    if (scope) {
      var t = top();
      var want = d.prevFocus && contains(scope, d.prevFocus) ? d.prevFocus : (t ? t.lastFocus : null);
      initialFocus(scope, want);
    }
    if (!silent && d.onClose) { d.onClose(); }
  }

  TV.dialogOpen = function () { return dialogs.length > 0; };

  /* TV.toast('Сохранено') — short message at the top, disappears by itself */
  var toastEl = null;
  var toastTimer = null;
  TV.toast = function (text, ms) {
    if (!inited) { return; }
    if (toastEl && toastEl.parentNode) { toastEl.parentNode.removeChild(toastEl); }
    window.clearTimeout(toastTimer);
    var el = TV.el('div', 'tv-toast');
    TV.el('div', 'tv-toast-box', text, el);
    stage.appendChild(el);
    toastEl = el;
    toastTimer = window.setTimeout(function () {
      el.classList.add('is-out');
      toastTimer = window.setTimeout(function () {
        if (el.parentNode) { el.parentNode.removeChild(el); }
        if (toastEl === el) { toastEl = null; }
      }, 260);
    }, ms || 2200);
    return el;
  };

  /* key caps the kit translates by itself in English: ['Назад', 'выход'] shows «Back» */
  var KEY_CAPS_EN = { 'Назад': 'Back', 'назад': 'Back', 'ОК': 'OK', 'Ок': 'OK' };
  function keyCap(cap) {
    if (TV.lang === 'en' && typeof cap === 'string' && Object.prototype.hasOwnProperty.call(KEY_CAPS_EN, cap)) {
      return KEY_CAPS_EN[cap];
    }
    return cap;
  }

  var KBD_COLORS = { red: 'tv-kbd--red', green: 'tv-kbd--green', yellow: 'tv-kbd--yellow', blue: 'tv-kbd--blue' };

  /* TV.hints([['◀ ▶','выбор'],['OK','ответить'],['Назад','выход']], parent?) -> footer element.
     A third item colours the key cap: ['A', 'подсказка', 'red']. With `parent`, replaces its old hint line. */
  TV.hints = function (list, parent) {
    var el = TV.el('div', 'tv-hints');
    list = list || [];
    for (var i = 0; i < list.length; i++) {
      var item = TV.el('div', 'tv-hint', null, el);
      var cls = 'tv-kbd' + (list[i][2] && KBD_COLORS[list[i][2]] ? ' ' + KBD_COLORS[list[i][2]] : '');
      TV.el('span', cls, keyCap(list[i][0]), item);
      TV.el('span', '', list[i][1], item);
    }
    if (parent) {
      var old = null;
      for (var c = 0; c < parent.children.length; c++) {
        if (parent.children[c].classList.contains('tv-hints')) { old = parent.children[c]; }
      }
      if (old) { parent.replaceChild(el, old); } else { parent.appendChild(el); }
    }
    return el;
  };

  /* Standard screen skeleton: header + body + hints.
     var ui = TV.layout(root, {title, sub, right, hints, bodyClass});  ui.body.appendChild(...) */
  TV.layout = function (root, opts) {
    opts = opts || {};
    var header = TV.el('div', 'tv-header', null, root);
    var title = TV.el('div', 'tv-title', opts.title === undefined ? cfg.title : opts.title, header);
    if (opts.sub) { TV.el('span', 'tv-title-sub', opts.sub, title); }
    var right = TV.el('div', 'tv-header-right', null, header);
    if (opts.right !== undefined && opts.right !== null) {
      if (opts.right.nodeType) { right.appendChild(opts.right); } else { right.textContent = String(opts.right); }
    }
    var body = TV.el('div', 'tv-body' + (opts.bodyClass ? ' ' + opts.bodyClass : ''), null, root);
    var hints = TV.hints(opts.hints || [['OK', TV.L('выбрать', 'select')], ['Назад', TV.L('назад', 'back')]], root);
    return { header: header, title: title, right: right, body: body, hints: hints };
  };

  /* ------------------------------------------------------------------------
     Key handling
     ------------------------------------------------------------------------ */
  var held = {};           /* keyCode -> time of last keydown, cleared on keyup */

  function onKeyUp(ev) {
    delete held[normalizeKey(ev)];
  }

  function isRepeat(ev, key) {
    var now = Date.now();
    var rep = ev.repeat === true;
    /* fallback for runtimes without ev.repeat: a keydown with no keyup in between.
       The 700 ms window means a lost keyup can never lock a key for good. */
    if (!rep && held[key] && now - held[key] < 700) { rep = true; }
    held[key] = now;
    return rep;
  }

  function onKeyDown(ev) {
    if (!inited) { return; }
    var key = normalizeKey(ev);
    var repeat = isRepeat(ev, key);
    if (handleKey(key, ev, repeat)) {
      ev.preventDefault();
    }
  }

  function handleKey(key, ev, repeat, programmatic) {
    if (key === KEY.EXIT) { TV.exit(); return true; }

    /* never auto-repeat OK / BACK */
    if (repeat && (key === KEY.OK || key === KEY.BACK)) { return true; }

    /* LG Magic Remote in pointer mode */
    if (pointer.enabled && !programmatic && pointerKey(key, ev)) { return true; }

    /* typing into a real text field (desktop debugging only): keep out of the way */
    if (isTextField(document.activeElement) && key !== KEY.BACK) { return false; }

    /* open dialog owns the remote */
    if (topDialog()) {
      if (isArrow(key)) { TV.move(DIRS[key]); return true; }
      if (key === KEY.OK) { TV.activate(); return true; }
      if (key === KEY.BACK) {
        if (cfg.autoSfx) { TV.sfx('back'); }
        closeDialog(topDialog());
        return true;
      }
      return false;
    }

    var t = top();
    if (!t) { return false; }

    /* the screen gets first refusal */
    if (t.def.onKey) {
      var handled = false;
      try { handled = t.def.onKey.call(t.def, key, ev) === true; } catch (e) { report(e); }
      if (handled) { return true; }
    }

    if (isArrow(key)) { TV.move(DIRS[key]); return true; }
    if (key === KEY.OK) { TV.activate(); return true; }
    if (key === KEY.BACK) {
      if (cfg.autoSfx) { TV.sfx('back'); }
      TV.back();
      return true;
    }
    return false;
  }

  /* TV.press(TV.KEY.OK) — feed a key programmatically (tests, phone remotes) */
  TV.press = function (key) {
    return handleKey(key, { keyCode: key, repeat: false, preventDefault: function () {} }, false, true);
  };

  window.TV = TV;
})(window, document);
