/* «Танцуем» — injected layer, core.
   This bundle is written into the justdancenow.com page by the local loader (src/launcher.js) BEFORE the
   site's own scripts. It never copies or changes the site's content; it only adds a TV layer on top:
   remote-control navigation, our own menu, hints, splash, IME guard, network screen, debug probe.
   ES5 only (the TV engine is conservative). Every global lives under window.__jdtv. */
var T = window.__jdtv = {
  t0: Date.now(),
  cfg: window.__jdtvCfg || {},
  written: !!window.__jdtvWritten,
  logN: 0
};
var NL = '\n';
var K = T.K = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 10009, ESC: 27, BKSP: 8, EXIT: 10182,
  RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, LGBACK: 461, IME_DONE: 65376, IME_CANCEL: 65385 };
K.isBack = function (k) { return k === K.BACK || k === K.ESC || k === K.LGBACK; };
K.isArrow = function (k) { return k >= 37 && k <= 40; };
K.dir = function (k) { return k === K.LEFT ? 'L' : k === K.UP ? 'U' : k === K.RIGHT ? 'R' : k === K.DOWN ? 'D' : null; };

/* ---------- utilities ---------- */
var U = T.u = {};
U.el = function (tag, cls, text, parent) {
  var e = document.createElement(tag);
  if (cls) { e.className = cls; }
  if (text !== undefined && text !== null) { e.textContent = text; }
  if (parent) { parent.appendChild(e); }
  return e;
};
U.ours = function (e) { return !!(e && e.closest && e.closest('.jdtv')); };
U.txt = function (e) { return e ? String(e.innerText || e.textContent || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '') : ''; };
U.rect = function (e) { try { return e.getBoundingClientRect(); } catch (x) { return null; } };
U.visible = function (e) {
  var r = U.rect(e);
  if (!r || r.width < 4 || r.height < 4) { return null; }
  if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) { return null; }
  var cs = getComputedStyle(e);
  if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.05) { return null; }
  return r;
};
U.overlap = function (a, b) { return a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; };
U.stop = function (ev) { ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) { ev.stopImmediatePropagation(); } };
U.short = function (s, n) { s = String(s); return s.length > n ? s.slice(0, n) + '…' : s; };
/* where the layer's DOM goes: <html> works before <body> exists and is not touched by the site's renderers */
U.host = function () { return document.documentElement; };

/* ---------- bridge to the local loader page (the opener) ---------- */
T.post = function (m) {
  m.jdtv = 1;
  try { var w = window.opener || (window.parent !== window ? window.parent : null); if (w) { w.postMessage(m, '*'); return true; } } catch (x) {}
  return false;
};
T.hasParent = function () { try { return !!(window.opener && window.opener !== window); } catch (x) { return false; } };
/* no loader (desktop console, tools/probe_cdp.py): lines stay in window.__jdtv.buf */
T.buf = [];
T.log = function (m) {
  if (!T.cfg.debug) { return; }
  var line = '[' + ((Date.now() - T.t0) / 1000).toFixed(1) + 's] ' + String(m);
  if (!T.hasParent() && !T.written) { T.buf.push(line); if (T.buf.length > 3000) { T.buf.shift(); } return; }
  T.post({ action: 'log', msg: line });
};
T.exit = function () { T.post({ action: 'exit' }); };
T.toMenu = function () { T.post({ action: 'menu' }); };
T.reload = function () { T.log('reload requested'); if (!T.post({ action: 'reload' })) { location.reload(); } };
T.nav = function (url) { if (!T.post({ action: 'nav', url: url })) { window.__jdtvPass = true; location.href = url; } };

/* every module registers its start function; main.js runs them in order once the DOM exists */
T.starts = [];
T.onStart = function (fn) { T.starts.push(fn); };
