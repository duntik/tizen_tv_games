/* Remote control over the site: a focus ring that moves between the site's clickable elements by geometry
   (arrows + OK), and a virtual cursor for pages that draw their UI into a canvas (Yellow toggles it; it also
   switches on by itself when there is nothing clickable on screen). */
(function () {
  var N = T.nav = { cur: null, last: null, mode: 'focus', cx: 960, cy: 540, cache: null, cacheAt: 0 };
  var SEL = 'a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],' +
    '[role=option],[role=checkbox],[role=switch],[role=radio],[onclick],[tabindex]';
  var ring = null, ptr = null;

  function clickable(e) {
    if (U.ours(e) || e.disabled || e.getAttribute('aria-disabled') === 'true') { return false; }
    if (e.tagName === 'INPUT' && e.type === 'hidden') { return false; }
    if (e.getAttribute('tabindex') === '-1' && !e.getAttribute('role') && ['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].indexOf(e.tagName) < 0) { return false; }
    return true;
  }
  function rectOf(e) {
    var r = U.visible(e);
    if (!r) { return null; }
    if (getComputedStyle(e).pointerEvents === 'none') { return null; }
    return r;
  }
  /* a site dialog (cookie banner, modal) limits the scope */
  function scope() {
    var d = document.querySelectorAll('[role=dialog],[role=alertdialog],[aria-modal=true]');
    for (var i = d.length - 1; i >= 0; i--) {
      if (!U.ours(d[i]) && rectOf(d[i]) && d[i].querySelector(SEL)) { return d[i]; }
    }
    return document;
  }
  N.scopeName = function () { var s = scope(); return s === document ? 'page' : s.tagName + '#' + (s.id || ''); };
  N.candidates = function () {
    var now = Date.now();
    if (N.cache && now - N.cacheAt < 120) { return N.cache; }
    var root = scope(), out = [], seen = [];
    var els = root.querySelectorAll(SEL), i, e, r;
    for (i = 0; i < els.length; i++) {
      e = els[i];
      if (!clickable(e)) { continue; }
      r = rectOf(e);
      if (r) { out.push({ e: e, r: r }); seen.push(e); }
    }
    /* elements that only look clickable (cursor: pointer), outermost only */
    var any = root.querySelectorAll('div,span,li,img,svg,p,h1,h2,h3,label');
    for (i = 0; i < any.length && i < 2500; i++) {
      e = any[i];
      if (U.ours(e)) { continue; }
      var cs = getComputedStyle(e);
      if (cs.cursor !== 'pointer') { continue; }
      var p = e.parentElement;
      if (p && getComputedStyle(p).cursor === 'pointer') { continue; }
      var inside = false;
      for (var j = 0; j < seen.length; j++) { if (seen[j].contains(e) || e.contains(seen[j])) { inside = true; break; } }
      if (inside) { continue; }
      r = rectOf(e);
      if (r && r.width < innerWidth * 0.9) { out.push({ e: e, r: r }); }
    }
    N.cache = out; N.cacheAt = now;
    return out;
  };
  N.invalidate = function () { N.cache = null; };

  function setCur(e, why) {
    N.cur = e;
    try { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (x) {}
    try { e.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, view: window })); } catch (x) {}
    N.draw();
    if (why) { T.log('focus ' + why + ' -> ' + e.tagName + ' "' + U.short(U.txt(e), 30) + '"'); }
  }
  N.pick = function () {
    var c = N.candidates(), p = N.last, best = null, bs = 1e12;
    for (var i = 0; i < c.length; i++) {
      var r = c[i].r, s;
      if (p) { s = Math.abs(r.left + r.width / 2 - p.x) + Math.abs(r.top + r.height / 2 - p.y); }
      else { s = r.top * 3 + r.left; }
      if (s < bs) { bs = s; best = c[i].e; }
    }
    if (best) { setCur(best); }
    return best;
  };
  /* nearest element in direction d: distance along the axis first, then the sideways offset */
  N.move = function (d) {
    N.invalidate();
    if (!N.cur || !document.documentElement.contains(N.cur) || !rectOf(N.cur)) { N.cur = null; return !!N.pick(); }
    var c = N.candidates(), a = N.cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = null, bs = 1e12;
    for (var i = 0; i < c.length; i++) {
      var x = c[i];
      if (x.e === N.cur || x.e.contains(N.cur) || N.cur.contains(x.e)) { continue; }
      var r = x.r, cx = r.left + r.width / 2, cy = r.top + r.height / 2, pri, gap, cd;
      if (d === 'L' || d === 'R') {
        if (d === 'R' ? cx - ax <= 2 : ax - cx <= 2) { continue; }
        pri = d === 'R' ? Math.max(0, r.left - a.right) : Math.max(0, a.left - r.right);
        gap = Math.max(0, Math.max(r.top - a.bottom, a.top - r.bottom)); cd = Math.abs(cy - ay);
      } else {
        if (d === 'D' ? cy - ay <= 2 : ay - cy <= 2) { continue; }
        pri = d === 'D' ? Math.max(0, r.top - a.bottom) : Math.max(0, a.top - r.bottom);
        gap = Math.max(0, Math.max(r.left - a.right, a.left - r.right)); cd = Math.abs(cx - ax);
      }
      var s = pri + gap * 2.5 + cd * 0.3;
      if (s < bs) { bs = s; best = x.e; }
    }
    if (best) { setCur(best); return true; }
    if (d === 'D' || d === 'U') {
      var y0 = window.scrollY;
      window.scrollBy(0, d === 'D' ? 300 : -300);
      return window.scrollY !== y0;
    }
    return false;
  };

  /* press a real site element: pointer + mouse events, then click (React and friends listen to all of them) */
  N.fire = function (e, px, py) {
    if (!e) { return; }
    var r = e.getBoundingClientRect();
    var x = px === undefined ? r.left + r.width / 2 : px, y = py === undefined ? r.top + r.height / 2 : py;
    var o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y,
      button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    var P = window.PointerEvent;
    try { if (P) { e.dispatchEvent(new P('pointerdown', o)); } } catch (z) {}
    try { e.dispatchEvent(new MouseEvent('mousedown', o)); } catch (z) {}
    o.buttons = 0;
    try { if (P) { e.dispatchEvent(new P('pointerup', o)); } } catch (z) {}
    try { e.dispatchEvent(new MouseEvent('mouseup', o)); } catch (z) {}
    try { e.dispatchEvent(new MouseEvent('click', o)); } catch (z) { try { e.click(); } catch (z2) {} }
  };
  N.press = function () {
    var e = N.cur;
    if (!e || !document.documentElement.contains(e)) { N.pick(); return; }
    T.log('press ' + e.tagName + ' "' + U.short(U.txt(e), 30) + '"');
    if (T.guard.isText(e)) { T.guard.focusField(e); return; }
    if (e.tagName === 'SELECT') { try { e.focus(); } catch (x) {} return; }
    N.fire(e);
    N.invalidate();
  };

  /* ---------- virtual cursor ---------- */
  var held = { k: 0, n: 0, t: 0 };
  N.setMode = function (m, why) {
    N.mode = m;
    T.log('nav mode ' + m + (why ? ' (' + why + ')' : ''));
    if (m === 'cursor' && N.cur) { var r = N.cur.getBoundingClientRect(); N.cx = r.left + r.width / 2; N.cy = r.top + r.height / 2; }
    N.draw();
  };
  N.cursorMove = function (d) {
    var now = Date.now();
    if (held.k === d && now - held.t < 220) { held.n++; } else { held.n = 0; }
    held.k = d; held.t = now;
    var step = Math.min(90, 24 + held.n * 8);
    if (d === 'L') { N.cx -= step; } else if (d === 'R') { N.cx += step; } else if (d === 'U') { N.cy -= step; } else { N.cy += step; }
    N.cx = Math.max(4, Math.min(innerWidth - 4, N.cx));
    N.cy = Math.max(4, Math.min(innerHeight - 4, N.cy));
    var e = document.elementFromPoint(N.cx, N.cy);
    if (e && !U.ours(e)) {
      try { e.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, view: window, clientX: N.cx, clientY: N.cy })); } catch (x) {}
    }
    N.draw();
  };
  N.cursorPress = function () {
    var e = document.elementFromPoint(N.cx, N.cy);
    T.log('cursor press at ' + Math.round(N.cx) + ',' + Math.round(N.cy) + ' -> ' + (e ? e.tagName + '#' + (e.id || '') : 'nothing'));
    if (!e || U.ours(e)) { return; }
    if (T.guard.isText(e)) { T.guard.focusField(e); return; }
    N.fire(e, N.cx, N.cy);
  };

  N.key = function (k) {
    var d = K.dir(k);
    if (N.mode === 'cursor') {
      if (d) { N.cursorMove(d); } else if (k === K.OK) { N.cursorPress(); }
      return;
    }
    if (d) {
      if (!N.move(d) && !N.cur && !N.candidates().length) {
        /* nothing clickable on screen: the page is probably a canvas — switch to the cursor */
        N.setMode('cursor', 'no clickable elements');
        if (T.ui) { T.ui.toast('Курсор: стрелки — двигать, OK — нажать. Жёлтая — обычный режим'); }
        N.cursorMove(d);
      }
    } else if (k === K.OK) { N.press(); }
  };

  N.draw = function () {
    if (!ring) {
      ring = U.el('div', 'jdtv jdtv-ring', null, U.host());
      ptr = U.el('div', 'jdtv jdtv-ptr', null, U.host());
    }
    var hide = T.ui && T.ui.covering();
    ptr.style.display = !hide && N.mode === 'cursor' ? 'block' : 'none';
    if (N.mode === 'cursor') {
      ptr.style.transform = 'translate(' + Math.round(N.cx) + 'px,' + Math.round(N.cy) + 'px)';
      ring.style.display = 'none';
      return;
    }
    var e = N.cur;
    if (e && !document.documentElement.contains(e)) { N.cur = e = null; }
    if (!e || hide || !N.shown) { ring.style.display = 'none'; return; }
    var r = e.getBoundingClientRect();
    if (r.width < 2) { ring.style.display = 'none'; return; }
    N.last = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    ring.style.display = 'block';
    ring.style.left = (r.left - 8) + 'px'; ring.style.top = (r.top - 8) + 'px';
    ring.style.width = (r.width + 16) + 'px'; ring.style.height = (r.height + 16) + 'px';
  };
  /* the ring appears with the first arrow press, so it does not sit on top of the room code from the start */
  N.shown = false;
  T.onStart(function () {
    setInterval(function () { N.draw(); }, 250);
  });
})();
