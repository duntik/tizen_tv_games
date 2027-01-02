/* The `map` view of the phone page (phone page 1.10): a world map to drop a pin on — for «Гео» («Where is it?»).
   Loaded by index.html only when the first `map` view arrives; the map itself is in map-world.js (loaded from here).
   The phone page gives its helpers (api); this file knows nothing else about the page.

   View:  {type: 'map', id, title, text, map: {window: [x0, y0, x1, y1], set: 'ru' | 'us' | null}, button, timer, reveal}
          map units are those of map-world.js (Miller projection, 2000 wide, as in the game «Гео»)
   Event: answer "pin:x,y" (map units, one decimal) — once; the view is locked after it
   Reveal: reveal.target = [x, y] (the right place, drawn in gold with a line to the pin), reveal.text, reveal.result
   Touch: drag = move the map, two fingers = zoom, a tap = put the pin there (again = move it), «+» / «−» buttons;
          the big button under the map hands the pin in. ES5. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var TXT = {
    ru: { loading: 'Загружаем карту…', failed: 'Карта не загрузилась. Проверь Wi-Fi и открой страницу заново.', here: 'Здесь',
      tap: 'Коснись карты, где это', move: 'Можно сдвинуть: коснись ещё раз', sent: 'Булавка стоит — ждём остальных', late: 'Время вышло' },
    en: { loading: 'Loading the map…', failed: 'The map did not load. Check the Wi-Fi and open the page again.', here: 'Here',
      tap: 'Tap the map where it is', move: 'Tap again to move it', sent: 'Your pin is in — waiting for the others', late: 'Time is up' }
  };
  var st = {}, svgCache = null, dataState = 0, waiting = [];

  function loadData(cb) {
    if (window.PartyMapData) { cb(true); return; }
    waiting.push(cb);
    if (dataState === 1) { return; }
    dataState = 1;
    var s = document.createElement('script');
    s.src = 'map-world.js';
    s.onload = function () { dataState = 2; var w = waiting; waiting = []; for (var i = 0; i < w.length; i++) { w[i](!!window.PartyMapData); } };
    s.onerror = function () { dataState = 0; var w = waiting; waiting = []; for (var i = 0; i < w.length; i++) { w[i](false); } };
    document.head.appendChild(s);
  }
  function css() {
    if (document.getElementById('mv-css')) { return; }
    var s = document.createElement('style');
    s.id = 'mv-css';
    s.textContent = '.mv{display:flex;flex-direction:column;min-height:0;flex:1 1 auto}' +
      '.mv-box{position:relative;flex:1 1 auto;min-height:300px;margin-top:10px;border-radius:18px;overflow:hidden;background:#081221;border:2px solid rgba(255,255,255,.1);touch-action:none}' +
      '.mv-box svg{position:absolute;left:0;top:0;width:100%;height:100%;display:block}' +
      '.mv-land{fill:#1b3154;stroke:none}.mv-b{fill:none;stroke:#3a5a8c;stroke-width:1;vector-effect:non-scaling-stroke}' +
      '.mv-adm{fill:none;stroke:#5a7fb8;stroke-width:.8;stroke-opacity:.8;vector-effect:non-scaling-stroke}' +
      '.mv-pin{fill:var(--accent,#ffcc33);stroke:#fff;stroke-width:2.5;vector-effect:non-scaling-stroke}' +
      '.mv-tgt{fill:#1fa85c;stroke:#fff;stroke-width:2.5;vector-effect:non-scaling-stroke}' +
      '.mv-line{stroke:#fff;stroke-width:2;stroke-dasharray:6 5;vector-effect:non-scaling-stroke}' +
      '.mv-zoom{position:absolute;right:10px;top:10px;display:flex;flex-direction:column}' +
      '.mv-zoom button{width:48px;height:48px;margin-bottom:8px;border-radius:14px;border:0;background:rgba(11,13,23,.85);color:#fff;font-size:26px;font-weight:800}' +
      '.mv-hint{position:absolute;left:10px;bottom:10px;right:70px;padding:6px 10px;border-radius:10px;background:rgba(11,13,23,.8);font-size:14px;color:#cbd2e6;pointer-events:none}' +
      '.mv-hint:empty{display:none}.mv-go{margin-top:12px}.mv-root{display:flex;flex-direction:column}';
    document.head.appendChild(s);
  }
  function svgEl(tag, cls) { var e = document.createElementNS(NS, tag); if (cls) { e.setAttribute('class', cls); } return e; }
  /* one SVG with the map for all views: built once, the view moves its viewBox */
  function mapSvg() {
    if (svgCache) { return svgCache; }
    var D = window.PartyMapData, svg = svgEl('svg'), p;
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    p = svgEl('path', 'mv-land'); p.setAttribute('d', D.land); svg.appendChild(p);
    p = svgEl('path', 'mv-b'); p.setAttribute('d', D.borders); svg.appendChild(p);
    var adm = {}, k;
    for (k in D.adm) { if (Object.prototype.hasOwnProperty.call(D.adm, k)) { p = svgEl('path', 'mv-adm'); p.setAttribute('d', D.adm[k]); p.style.display = 'none'; svg.appendChild(p); adm[k] = p; } }
    var marks = svgEl('g'); svg.appendChild(marks);
    svgCache = { svg: svg, adm: adm, marks: marks };
    return svgCache;
  }
  function okWindow(w, D) {
    return w instanceof Array && w.length === 4 && w.every(function (x) { return typeof x === 'number' && isFinite(x); }) && w[2] > w[0] && w[3] > w[1] ? w : [0, 0, D.w, D.h];
  }

  window.PartyMapView = function (v, root, api) {
    var T = TXT[api.lang] || TXT.en, m = v.map && typeof v.map === 'object' ? v.map : {};
    css();
    root.className = 'mv-root';
    if (!window.PartyMapData) {
      var wait = api.el('div', 'center');
      api.add(wait, api.el('h1', 'title', v.text || ''), api.el('p', 'text', T.loading));
      api.add(root, wait);
      loadData(function (ok) {
        if (ok) { api.render(); return; }
        wait.lastChild.textContent = T.failed;
      });
      return;
    }
    var D = window.PartyMapData, full = okWindow(m.window, D), s = st[v.id];
    if (!s) { s = st[v.id] = { vb: full.slice(), pin: null }; for (var old in st) { if (old !== v.id) { delete st[old]; } } }
    var done = api.done(v), act = api.canAct(v, done);
    if (done && typeof done.value === 'string' && /^pin:/.test(done.value) && !s.pin) { var xy = done.value.slice(4).split(','); s.pin = [+xy[0], +xy[1]]; }

    var box = api.el('div', 'mv');
    var rb = api.result(v, done, v.reveal && v.reveal.result === 'good' ? true : (v.reveal && v.reveal.result === 'bad' ? false : null));
    api.add(box, rb, api.prompt(v));
    var mb = api.el('div', 'mv-box'), M = mapSvg(), svg = M.svg, k;
    for (k in M.adm) { if (Object.prototype.hasOwnProperty.call(M.adm, k)) { M.adm[k].style.display = m.set === k ? '' : 'none'; } }
    mb.appendChild(svg);
    var hint = api.el('div', 'mv-hint', done ? (v.reveal ? '' : T.sent) : (act ? (s.pin ? T.move : T.tap) : ''));
    var zoom = api.el('div', 'mv-zoom'), zin = api.el('button', null, '+'), zout = api.el('button', null, '−');
    zin.type = zout.type = 'button';
    api.add(zoom, zin, zout);
    api.add(mb, hint, zoom);
    api.add(box, mb);
    var go = api.el('button', 'btn primary mv-go', v.button || T.here);
    go.type = 'button';
    go.disabled = !act || !s.pin;
    api.add(box, go, api.status(v, done));
    api.add(root, box);

    function setVb() {
      var b = s.vb;
      svg.setAttribute('viewBox', b[0] + ' ' + b[1] + ' ' + (b[2] - b[0]) + ' ' + (b[3] - b[1]));
      marks();
    }
    function unit() { return (s.vb[2] - s.vb[0]) / 400; }
    function marks() {
      var g = M.marks, u = unit(), c;
      while (g.firstChild) { g.removeChild(g.firstChild); }
      var tg = v.reveal && v.reveal.target instanceof Array ? v.reveal.target : null;
      if (tg && s.pin) { c = svgEl('line', 'mv-line'); c.setAttribute('x1', s.pin[0]); c.setAttribute('y1', s.pin[1]); c.setAttribute('x2', tg[0]); c.setAttribute('y2', tg[1]); g.appendChild(c); }
      if (s.pin) { c = svgEl('circle', 'mv-pin'); c.setAttribute('cx', s.pin[0]); c.setAttribute('cy', s.pin[1]); c.setAttribute('r', 6 * u); g.appendChild(c); }
      if (tg) { c = svgEl('circle', 'mv-tgt'); c.setAttribute('cx', tg[0]); c.setAttribute('cy', tg[1]); c.setAttribute('r', 7 * u); g.appendChild(c); }
    }
    /* screen px -> map units (the SVG is fitted with "meet") */
    function toMap(cx, cy) {
      var r = mb.getBoundingClientRect(), b = s.vb, w = b[2] - b[0], h = b[3] - b[1], k2 = Math.min(r.width / w, r.height / h);
      var ox = (r.width - w * k2) / 2, oy = (r.height - h * k2) / 2;
      return [b[0] + (cx - r.left - ox) / k2, b[1] + (cy - r.top - oy) / k2, k2];
    }
    function clamp() {
      var b = s.vb, w = b[2] - b[0], h = b[3] - b[1], fw = full[2] - full[0], fh = full[3] - full[1];
      if (w > fw) { w = fw; h = fh; }
      if (w < fw / 14) { var f = (fw / 14) / w; w *= f; h *= f; }
      var x0 = Math.max(full[0], Math.min(full[2] - w, b[0])), y0 = Math.max(full[1], Math.min(full[3] - h, b[1]));
      s.vb = [x0, y0, x0 + w, y0 + h];
    }
    function zoomAt(px, py, f) {
      var p = toMap(px, py), b = s.vb;
      s.vb = [p[0] - (p[0] - b[0]) / f, p[1] - (p[1] - b[1]) / f, p[0] + (b[2] - p[0]) / f, p[1] + (b[3] - p[1]) / f];
      clamp(); setVb();
    }
    function zoomMid(f) { var r = mb.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, f); }
    zin.onclick = function () { zoomMid(1.8); };
    zout.onclick = function () { zoomMid(1 / 1.8); };

    var ptrs = {}, n = 0, startAt = 0, moved = 0, last = null, pinch = null;
    function pts() { var out = [], id; for (id in ptrs) { if (Object.prototype.hasOwnProperty.call(ptrs, id)) { out.push(ptrs[id]); } } return out; }
    function down(e) {
      if (e.target.closest && e.target.closest('button')) { return; }
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      n = pts().length;
      if (n === 1) { startAt = Date.now(); moved = 0; last = { x: e.clientX, y: e.clientY }; }
      if (n === 2) { var a = pts(); pinch = { d: Math.max(20, Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y)) }; moved = 99; }
      try { mb.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      e.preventDefault();
    }
    function move(e) {
      if (!ptrs[e.pointerId]) { return; }
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      var a = pts();
      if (a.length >= 2 && pinch) {
        var d = Math.max(20, Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y));
        zoomAt((a[0].x + a[1].x) / 2, (a[0].y + a[1].y) / 2, d / pinch.d);
        pinch.d = d;
        return;
      }
      if (a.length === 1 && last) {
        var dx = e.clientX - last.x, dy = e.clientY - last.y, k2 = toMap(0, 0)[2];
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 8) {
          s.vb = [s.vb[0] - dx / k2, s.vb[1] - dy / k2, s.vb[2] - dx / k2, s.vb[3] - dy / k2];
          clamp(); setVb();
        }
        last = { x: e.clientX, y: e.clientY };
      }
    }
    function up(e) {
      if (!ptrs[e.pointerId]) { return; }
      var tap = pts().length === 1 && moved <= 8 && Date.now() - startAt < 450;
      delete ptrs[e.pointerId];
      if (pts().length < 2) { pinch = null; }
      if (!pts().length) { last = null; }
      if (tap && e.type === 'pointerup' && api.canAct(api.view(), api.done(api.view()))) {
        var p = toMap(e.clientX, e.clientY);
        s.pin = [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
        marks();
        go.disabled = false;
        hint.textContent = T.move;
      }
    }
    if (window.PointerEvent) {
      mb.addEventListener('pointerdown', down);
      mb.addEventListener('pointermove', move);
      mb.addEventListener('pointerup', up);
      mb.addEventListener('pointercancel', up);
    }
    mb.addEventListener('touchstart', function (e) { if (!(e.target.closest && e.target.closest('button'))) { e.preventDefault(); } }, { passive: false });
    mb.addEventListener('wheel', function (e) { e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.25 : 0.8); }, { passive: false });
    go.onclick = function () {
      if (!s.pin || go.disabled) { return; }
      go.disabled = true;
      api.emit('answer', 'pin:' + s.pin[0] + ',' + s.pin[1]);
    };
    setVb();
  };
  /* for tests: the state of a view (its viewBox and pin) */
  window.PartyMapView.state = function (id) { return st[id] || null; };
})();
