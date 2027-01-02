/* «Гео» 1.2.0 — the one-TV screens of two new modes: «Где это?» (a pin on the map, screen "pin") and «Соседи»
 * (mark every neighbour, screen "nb"). The other new modes run in the quiz screen of game.js. ES5 only. */
(function () {
  'use strict';
  var U = GeoUI, G = U.G, M = GeoModes, P = GeoPlaces, L = U.L, EN = U.EN;
  var PIN_SECONDS = { 0: 0, 10: 20, 15: 25, 20: 30 };     /* moving a cross with a remote takes longer than picking an answer */
  var ZOOM = 3;                                            /* the first OK on the world map zooms in this much */

  function pinPause(ok) {
    var a = U.settings.after;
    if (a === 'ok') { return 0; }
    if (a === 's3') { return 3600; }
    if (a === 's1') { return 2600; }
    return ok ? 2000 : 2400;
  }
  function clampBox(cx, cy, w, h, lim) {
    var x0 = Math.max(lim[0], Math.min(lim[2] - w, cx - w / 2)), y0 = Math.max(lim[1], Math.min(lim[3] - h, cy - h / 2));
    return [x0, y0, x0 + w, y0 + h];
  }

  /* ================================================================ Where is it? */
  U.reg('pin', {
    render: function (root, params) {
      var self = this, st, ui;
      st = self.st = { p: params, i: 0, score: 0, right: 0, results: [], streak: 0, bestStreak: 0, locked: true, done: false, timer: null, nextT: null,
        seconds: PIN_SECONDS[U.settings.timer] === undefined ? 25 : PIN_SECONDS[U.settings.timer], hist: U.histName('pin', params.region), token: 0 };
      st.qs = M.pinRound({ type: params.type, region: params.region, diff: params.diff, count: U.ROUND, rng: Math.random, hist: st.hist });
      self.root = root;
      ui = TV.layout(root, { sub: U.subTitle({ mode: 'pin', type: params.type, region: params.region, diff: params.diff }), hints: self.hintList(false) });
      self.steps = TV.el('div', 'tv-steps', null, ui.right);
      self.scoreChip = TV.el('div', 'tv-chip tv-chip--accent', [L('Очки', 'Score'), TV.el('b', '', '0')], ui.right);
      var wrap = TV.el('div', 'pin', null, ui.body);
      var head = TV.el('div', 'pin-head', null, wrap);
      var txt = TV.el('div', 'pin-text', null, head);
      self.what = TV.el('div', 'tv-eyebrow', '', txt);
      self.name = TV.el('div', 'pin-name', '', txt);
      var side = TV.el('div', 'pin-side', null, head);
      self.num = TV.el('div', 'tv-num', '', side);
      self.bar = TV.el('div', 'tv-progress q-bar pin-bar', [TV.el('div', 'tv-progress-bar')], side);
      if (!st.seconds) { self.bar.classList.add('is-hidden'); }
      self.panel = TV.el('div', 'pin-map', null, wrap);
      self.map = new U.MapView(G.ADM_REGIONS[params.region] || null);
      self.map.svg.setAttribute('class', 'clue-map pin-svg');
      self.panel.appendChild(self.map.svg);
      self.cross = TV.el('div', 'pin-cross', null, self.panel);
      self.help = TV.el('div', 'pin-help', '', self.panel);
      self.answer = TV.el('div', 'clue-answer pin-answer is-snap', null, self.panel);
      self.full = P.WINDOWS[params.region] || P.WINDOWS.world;
      /* LG Magic Remote / a mouse: a click on the map puts the cross there (and the pin, unless the map must zoom first) */
      self.panel.addEventListener('click', function (ev) { self.click(ev); });
      Gfx.scene('pin');
      if (!st.qs.length) { TV.after(10, function () { TV.back(); }); return; }
      TV.after(30, function () { self.ask(); });
    },
    hintList: function (revealed) {
      if (revealed) { return [['OK', L('дальше', 'next')], [L('Назад', 'Back'), L('прервать', 'quit')]]; }
      return [['◀ ▶ ▲ ▼', L('двигать', 'move')], ['OK', this.zoomed || !this.needZoom() ? L('поставить булавку', 'drop the pin') : L('приблизить', 'zoom in')],
        [L('Назад', 'Back'), this.zoomed ? L('отдалить', 'zoom out') : L('прервать', 'quit')]];
    },
    needZoom: function () { return this.st && this.st.p.region === 'world'; },
    /* map units <-> pixels of the panel (the SVG is fitted with "meet") */
    fit: function () {
      var b = this.map.vb, w = this.panel.clientWidth, h = this.panel.clientHeight, k = Math.min(w / (b[2] - b[0]), h / (b[3] - b[1]));
      this.px = { k: k, ox: (w - (b[2] - b[0]) * k) / 2 - b[0] * k, oy: (h - (b[3] - b[1]) * k) / 2 - b[1] * k };
    },
    toPx: function (x, y) { return [this.px.ox + x * this.px.k, this.px.oy + y * this.px.k]; },
    fromPx: function (x, y) { return [(x - this.px.ox) / this.px.k, (y - this.px.oy) / this.px.k]; },
    setBox: function (b) { this.map.box(b); this.fit(); this.drawCross(); },
    drawCross: function () {
      if (!this.cur || !this.px) { return; }
      var p = this.toPx(this.cur[0], this.cur[1]);
      this.cross.style.transform = 'translate3d(' + Math.round(p[0]) + 'px,' + Math.round(p[1]) + 'px,0)';
    },
    ask: function () {
      var self = this, st = self.st, q = st.qs[st.i], token;
      st.locked = false; st.token++; token = st.token;
      self.zoomed = false; self.held = 0; self.lastKey = 0;
      self.map.clearMarks();
      self.answer.className = 'clue-answer pin-answer is-snap';
      TV.clear(self.answer);
      self.cross.className = 'pin-cross';
      self.what.textContent = L('Вопрос ', 'Question ') + U.outOf(st.i + 1, st.qs.length) + ' · ' + M.pinWhat(q);
      self.name.textContent = M.subjectText(q);
      self.name.className = 'pin-name' + (self.name.textContent.length > 26 ? ' is-long' : '');
      self.help.textContent = L('Где это? Стрелки двигают крестик, OK ставит булавку', 'Where is it? The arrows move the cross, OK drops the pin');
      self.cur = [(self.full[0] + self.full[2]) / 2, (self.full[1] + self.full[3]) / 2];
      self.setBox(self.full);
      self.drawSteps();
      TV.hints(self.hintList(false), self.root);
      if (st.timer) { st.timer.stop(); st.timer = null; }
      self.num.textContent = st.seconds ? String(st.seconds) : '';
      self.num.classList.remove('is-urgent'); self.bar.classList.remove('is-urgent');
      self.bar.classList.add('is-reset'); self.bar.style.setProperty('--p', '1'); void self.bar.offsetWidth; self.bar.classList.remove('is-reset');
      st.askedAt = Date.now();
      GeoHistory.mark(st.hist, q.hk);
      U.whenPainted(self.panel, function () {
        if (st.token !== token || st.done) { return; }
        if (st.seconds) {
          st.timer = TV.countdown(st.seconds, function (left) {
            self.num.textContent = String(left);
            self.bar.style.setProperty('--p', String(Math.max(0, (left - 1) / st.seconds)));
            if (left <= 5) { self.num.classList.add('is-urgent'); self.bar.classList.add('is-urgent'); if (left > 0) { TV.sfx('tick'); } }
          }, function () { self.drop(true); });
        }
      });
    },
    drawSteps: function () {
      var st = this.st, i, cls;
      TV.clear(this.steps);
      for (i = 0; i < st.qs.length; i++) {
        cls = 'tv-step';
        if (i < st.results.length) { cls += st.results[i].ok ? ' is-good' : ' is-bad'; } else if (i === st.i) { cls += ' is-now'; }
        TV.el('div', cls, null, this.steps);
      }
    },
    /* arrows: a step that grows while the key is held (key repeat), up to 5 times */
    move: function (dx, dy) {
      var now = Date.now(), b = this.map.vb, w = b[2] - b[0], h = b[3] - b[1];
      this.held = now - this.lastKey < 220 ? Math.min(this.held + 1, 30) : 0;
      this.lastKey = now;
      var step = w * 0.007 * (1 + this.held * 0.14);
      this.cur[0] = Math.max(b[0], Math.min(b[2], this.cur[0] + dx * step));
      this.cur[1] = Math.max(b[1], Math.min(b[3], this.cur[1] + dy * step));
      this.drawCross();
    },
    zoomIn: function () {
      var f = this.full, w = (f[2] - f[0]) / ZOOM, h = (f[3] - f[1]) / ZOOM;
      this.zoomed = true;
      this.setBox(clampBox(this.cur[0], this.cur[1], w, h, f));
      this.help.textContent = L('Ещё точнее — и OK', 'A bit more precise — then OK');
      TV.hints(this.hintList(false), this.root);
    },
    zoomOut: function () {
      this.zoomed = false;
      this.setBox(this.full);
      this.help.textContent = L('Где это? Стрелки двигают крестик, OK ставит булавку', 'Where is it? The arrows move the cross, OK drops the pin');
      TV.hints(this.hintList(false), this.root);
    },
    click: function (ev) {
      var r = this.panel.getBoundingClientRect(), p, st = this.st;
      if (!st || st.locked || st.done) { return; }
      p = this.fromPx(ev.clientX - r.left, ev.clientY - r.top);
      this.cur = p; this.drawCross();
      if (this.needZoom() && !this.zoomed) { this.zoomIn(); return; }
      this.drop(false);
    },
    onKey: function (key) {
      var st = this.st;
      if (!st) { return false; }
      if (key === TV.KEY.BACK) {
        if (!st.locked && this.zoomed) { this.zoomOut(); return true; }
        this.askQuit(); return true;
      }
      if (st.locked) {
        if (key === TV.KEY.OK && st.revealAt && Date.now() - st.revealAt >= U.SKIP_GUARD_MS) { this.next(); }
        return true;
      }
      if (key === TV.KEY.LEFT) { this.move(-1, 0); return true; }
      if (key === TV.KEY.RIGHT) { this.move(1, 0); return true; }
      if (key === TV.KEY.UP) { this.move(0, -1); return true; }
      if (key === TV.KEY.DOWN) { this.move(0, 1); return true; }
      if (key === TV.KEY.OK) {
        if (Date.now() - st.askedAt < U.ANSWER_GUARD_MS) { return true; }
        if (this.needZoom() && !this.zoomed) { this.zoomIn(); } else { this.drop(false); }
        return true;
      }
      return true;
    },
    askQuit: function () {
      var self = this, st = self.st, wasReveal = st.locked;
      if (st.done) { return; }
      if (st.timer) { st.timer.pause(); }
      if (st.nextT) { st.nextT.stop(); st.nextT = null; }
      function resume() {
        if (wasReveal) { if (pinPause(true)) { self.next(); } } else if (st.timer) { st.timer.resume(); }
      }
      TV.dialog({
        title: L('Прервать игру?', 'Quit the game?'), text: L('Набранные очки не сохранятся.', 'The points you have scored will not be saved.'),
        buttons: [{ label: L('Играть дальше', 'Keep playing'), primary: true, onPick: resume }, { label: L('Выйти', 'Quit'), onPick: function () { st.done = true; TV.back(); } }],
        onClose: resume
      });
    },
    /* the pin goes in (timeUp: the clock ran out — no pin, no points) */
    drop: function (timeUp) {
      var self = this, st = self.st, q = st.qs[st.i], ll, d = null, pts = 0, tp, pp, line, box, ok, ms;
      if (st.locked || st.done) { return; }
      st.locked = true; st.revealAt = Date.now();
      if (st.timer) { st.timer.stop(); st.timer = null; }
      tp = P.project(q.lon, q.lat);
      /* the whole answer in view: the window of the round, or the part of it with both points */
      if (!timeUp) {
        ll = P.unproject(self.cur[0], self.cur[1]);
        d = P.dist(ll[1], ll[0], q.lat, q.lon);
        pts = P.pinPoints(d, st.p.region);
      }
      self.setBox(self.full);
      self.cross.className = 'pin-cross is-off';
      pp = timeUp ? null : self.cur;
      self.drawPins(tp, pp);
      ok = pts >= 500;
      st.results.push({ kind: 'pin', iso: q.iso, ok: ok, pts: pts, km: d, id: q.key, name: M.subjectText(q) });
      st.score += pts; if (ok) { st.right++; st.streak++; st.bestStreak = Math.max(st.bestStreak, st.streak); } else { st.streak = 0; }
      self.scoreChip.querySelector('b').textContent = U.fmt(st.score);
      self.drawSteps();
      TV.clear(self.answer);
      if (q.iso) { self.answer.appendChild(U.flagImg(q.iso)); }
      box = TV.el('div', '', null, self.answer);
      TV.el('div', 'clue-answer-name', M.subjectText(q) + ' — ' + M.pinAnswer(q), box);
      line = timeUp ? L('Время вышло — булавки нет', 'Time is up — no pin') : L('Мимо на ', 'Off by ') + P.km(d) + ' · +' + pts + ' ' + U.plural(pts, 'очко', 'очка', 'очков', 'point', 'points');
      TV.el('div', 'clue-answer-sub', line, box);
      self.answer.className = 'clue-answer pin-answer is-on ' + (ok ? 'is-right' : 'is-wrong');
      self.help.textContent = '';
      TV.sfx(ok ? 'good' : 'bad');
      TV.hints(self.hintList(true), self.root);
      ms = pinPause(ok);
      if (ms) { st.nextT = TV.after(ms, function () { self.next(); }); }
      else { self.help.textContent = L('OK — дальше', 'OK — next'); }
    },
    /* the right place (gold) and the pin (blue), with a line between them */
    drawPins: function (tp, pp) {
      var g = this.map.pins, u = (this.full[2] - this.full[0]) / 1000, ns = U.SVGNS, el;
      while (g.firstChild) { g.removeChild(g.firstChild); }
      if (pp) {
        el = document.createElementNS(ns, 'line');
        el.setAttribute('class', 'pin-line'); el.setAttribute('x1', pp[0]); el.setAttribute('y1', pp[1]); el.setAttribute('x2', tp[0]); el.setAttribute('y2', tp[1]);
        g.appendChild(el);
        el = document.createElementNS(ns, 'circle');
        el.setAttribute('class', 'pin-mine' + (Gfx.at('high') ? ' is-drop' : '')); el.setAttribute('cx', pp[0]); el.setAttribute('cy', pp[1]); el.setAttribute('r', 7 * u);
        g.appendChild(el);
      }
      el = document.createElementNS(ns, 'circle');
      el.setAttribute('class', 'pin-target'); el.setAttribute('cx', tp[0]); el.setAttribute('cy', tp[1]); el.setAttribute('r', 9 * u);
      g.appendChild(el);
      el = document.createElementNS(ns, 'circle');
      el.setAttribute('class', 'pin-target2'); el.setAttribute('cx', tp[0]); el.setAttribute('cy', tp[1]); el.setAttribute('r', 20 * u);
      g.appendChild(el);
    },
    next: function () {
      var st = this.st, p;
      if (st.done || !st.locked) { return; }
      if (st.nextT) { st.nextT.stop(); st.nextT = null; }
      st.i++;
      if (st.i < st.qs.length) { this.ask(); return; }
      st.done = true;
      p = { mode: 'pin', type: st.p.type, region: st.p.region, diff: st.p.diff, score: st.score, right: st.right, results: st.results, bestStreak: st.bestStreak };
      p.out = U.commitRound(p);
      TV.replace('result', p);
    }
  });

  /* ================================================================ Neighbours */
  /* the part of the map the answer is shown in: the country and a band around it (Russia's neighbours reach far) */
  function nbBox(iso) {
    var g = GEO.info[iso], bb = g.bb, w = bb[2] - bb[0], h = bb[3] - bb[1], pad = Math.max(w, h, 40) * 0.9, W = GEO.windows.world;
    var b = [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad];
    if (b[2] - b[0] > W[2] - W[0]) { return W.slice(); }
    return [Math.max(W[0], b[0]), Math.max(W[1], b[1]), Math.min(W[2], b[2]), Math.min(W[3], b[3])];
  }
  GeoUI.nbBox = nbBox;
  var NB_SECONDS = { 0: 0, 10: 20, 15: 25, 20: 30 };
  U.reg('nb', {
    render: function (root, params) {
      var self = this, st, ui;
      st = self.st = { p: params, i: 0, score: 0, right: 0, results: [], streak: 0, bestStreak: 0, locked: true, done: false, timer: null, nextT: null,
        seconds: NB_SECONDS[U.settings.timer] === undefined ? 25 : NB_SECONDS[U.settings.timer], hist: U.histName('nb', params.region), token: 0 };
      st.qs = M.nbRound({ region: params.region, diff: params.diff, count: U.ROUND, rng: Math.random, hist: st.hist });
      self.root = root;
      ui = TV.layout(root, { sub: U.subTitle({ mode: 'nb', type: 'mix', region: params.region, diff: params.diff }), hints: self.hintList() });
      self.steps = TV.el('div', 'tv-steps', null, ui.right);
      self.scoreChip = TV.el('div', 'tv-chip tv-chip--accent', [L('Очки', 'Score'), TV.el('b', '', '0')], ui.right);
      var q = TV.el('div', 'q q--nb', null, ui.body);
      var left = TV.el('div', 'q-left', null, q);
      self.clue = new U.Clue(left, false);
      var right = TV.el('div', 'q-right', null, q);
      var top = TV.el('div', 'q-top', null, right);
      self.eyebrow = TV.el('div', 'tv-eyebrow', '', top);
      self.num = TV.el('div', 'tv-num', '', top);
      self.prompt = TV.el('div', 'q-prompt', '', right);
      self.bar = TV.el('div', 'tv-progress q-bar', [TV.el('div', 'tv-progress-bar')], right);
      if (!st.seconds) { self.bar.classList.add('is-hidden'); }
      self.opts = TV.el('div', 'nb-opts', null, right);
      self.opts.setAttribute('data-wrap', 'y');
      Gfx.scene('question');
      if (!st.qs.length) { TV.after(10, function () { TV.back(); }); return; }
      self.ask();
    },
    hintList: function () { return [['◀ ▶ ▲ ▼', L('выбор', 'choose')], ['OK', L('отметить', 'mark')], ['1–7', L('быстро', 'quick')], [L('Назад', 'Back'), L('прервать', 'quit')]]; },
    ask: function () {
      var self = this, st = self.st, q = st.qs[st.i], i, t, token;
      st.locked = false; st.live = false; st.token++; token = st.token; st.picked = [];
      self.eyebrow.textContent = L('Вопрос ', 'Question ') + U.outOf(st.i + 1, st.qs.length);
      self.prompt.textContent = M.prompt(q);
      self.showSubject(q);
      self.drawSteps();
      TV.clear(self.opts);
      self.tiles = [];
      for (i = 0; i < q.options.length; i++) {
        t = TV.el('div', 'tv-tile tv-tile--row nb-opt' + (q.options[i].length > 18 ? ' is-long' : ''), [TV.el('div', 'tv-tile-mark', String(i + 1)), TV.el('div', 'tv-tile-title', q.options[i])], self.opts);
        U.focusable(t, 'opt-' + i);
        t.setAttribute('data-silent', '');
        t.setAttribute('data-action', 'toggle'); t.setAttribute('data-value', String(i));
        self.tiles.push(t);
      }
      self.done = TV.button(L('Готово', 'Done'), function () { self.finish(false); }, 'tv-btn--primary nb-done', { id: 'done' });
      self.opts.appendChild(self.done);
      TV.focus(self.tiles[0], true);
      TV.hints(self.hintList(), self.root);
      if (st.timer) { st.timer.stop(); st.timer = null; }
      self.num.textContent = st.seconds ? String(st.seconds) : '';
      self.num.classList.remove('is-urgent'); self.bar.classList.remove('is-urgent');
      self.bar.classList.add('is-reset'); self.bar.style.setProperty('--p', '1'); void self.bar.offsetWidth; self.bar.classList.remove('is-reset');
      st.shownAt = Date.now();
      GeoHistory.mark(st.hist, q.hk);
      U.whenPainted(self.clue.body, function () {
        if (st.token !== token || st.done) { return; }
        st.live = true;
        if (st.seconds) {
          st.timer = TV.countdown(st.seconds, function (left) {
            self.num.textContent = String(left);
            self.bar.style.setProperty('--p', String(Math.max(0, (left - 1) / st.seconds)));
            if (left <= 5) { self.num.classList.add('is-urgent'); self.bar.classList.add('is-urgent'); if (left > 0) { TV.sfx('tick'); } }
          }, function () { self.finish(true); });
        }
      });
    },
    /* the country as a silhouette (or the region's outline), with its name: the map comes only with the answer */
    showSubject: function (q) {
      var c = this.clue, b = c.body, st = q.adm ? P.SETS[q.adm] : null, shape = st ? st.shapes[q.id] : GEO.shapes[q.id];
      c.q = q;
      TV.clear(b);
      c.answer.className = 'clue-answer is-snap'; TV.clear(c.answer);
      c.el.classList.remove('clue--pad'); c.el.classList.remove('clue--list');
      c.tag.textContent = M.label(q);
      c.no.textContent = '№ ' + (this.st.i + 1 < 10 ? '0' : '') + (this.st.i + 1) + ' / ' + this.st.qs.length;
      if (shape) { b.appendChild(U.shapeSvg(q.id, 'clue-shape nb-shape', shape)); }
      TV.el('div', 'nb-name', M.subjectText(q), b);
      if (!st) { b.appendChild(U.flagImg(q.id, 'clue-word-flag nb-flag')); }
    },
    drawSteps: function () {
      var st = this.st, i, cls;
      TV.clear(this.steps);
      for (i = 0; i < st.qs.length; i++) {
        cls = 'tv-step';
        if (i < st.results.length) { cls += st.results[i].ok ? ' is-good' : ' is-bad'; } else if (i === st.i) { cls += ' is-now'; }
        TV.el('div', cls, null, this.steps);
      }
    },
    actions: { toggle: function (el, v) { this.toggle(Number(v)); } },
    toggle: function (i) {
      var st = this.st, k;
      if (st.locked || !st.live || Date.now() - st.shownAt < U.ANSWER_GUARD_MS) { return; }
      k = st.picked.indexOf(i);
      if (k >= 0) { st.picked.splice(k, 1); this.tiles[i].classList.remove('is-selected'); this.tiles[i].firstChild.textContent = String(i + 1); }
      else { st.picked.push(i); this.tiles[i].classList.add('is-selected'); this.tiles[i].firstChild.textContent = '✓'; }
      TV.sfx('move');
    },
    onKey: function (key) {
      var st = this.st, d = TV.digit(key);
      if (key === TV.KEY.BACK) { this.askQuit(); return true; }
      if (st.locked) {
        if (key === TV.KEY.OK && st.revealAt && Date.now() - st.revealAt >= U.SKIP_GUARD_MS) { this.next(); }
        return true;
      }
      if (d >= 1 && d <= this.tiles.length) { TV.focus(this.tiles[d - 1], true); this.toggle(d - 1); return true; }
      return false;
    },
    askQuit: function () {
      var self = this, st = self.st, wasReveal = st.locked;
      if (st.done) { return; }
      if (st.timer) { st.timer.pause(); }
      if (st.nextT) { st.nextT.stop(); st.nextT = null; }
      function resume() { if (wasReveal) { if (pinPause(true)) { self.next(); } } else if (st.timer) { st.timer.resume(); } }
      TV.dialog({
        title: L('Прервать игру?', 'Quit the game?'), text: L('Набранные очки не сохранятся.', 'The points you have scored will not be saved.'),
        buttons: [{ label: L('Играть дальше', 'Keep playing'), primary: true, onPick: resume }, { label: L('Выйти', 'Quit'), onPick: function () { st.done = true; TV.back(); } }],
        onClose: resume
      });
    },
    finish: function (timeUp) {
      var self = this, st = self.st, q = st.qs[st.i], r, i, ms, c = self.clue, map, st2 = q.adm ? P.SETS[q.adm] : null, good = [], bad = [], miss = [];
      if (st.locked || st.done || !st.live) { return; }
      st.locked = true; st.revealAt = Date.now();
      if (st.timer) { st.timer.stop(); st.timer = null; }
      r = M.nbPoints(q, st.picked);
      for (i = 0; i < self.tiles.length; i++) {
        var right = q.right.indexOf(i) >= 0, picked = st.picked.indexOf(i) >= 0;
        self.tiles[i].classList.add(right ? (picked ? 'is-good' : 'is-miss') : (picked ? 'is-bad' : 'is-dim'));
        (right ? (picked ? good : miss) : (picked ? bad : [])).push(q.ids[i]);
      }
      self.done.classList.add('is-disabled'); self.done.setAttribute('data-disabled', '');
      /* the answer on the map: the country in gold, the neighbours found in green, the missed ones in yellow, mistakes in red */
      TV.clear(c.body);
      map = c.mapFor(st2 ? st2.key : null);
      c.body.appendChild(map.svg);
      var v = map.show(q.id, c.el.clientWidth, c.el.clientHeight);
      map.paint(good, 'is-good'); map.paint(miss, 'is-miss'); map.paint(bad, 'is-bad');
      if (!st2) { map.box(nbBox(q.id)); }
      void v;
      st.results.push({ kind: 'nb', iso: q.iso, ok: r.perfect, pts: r.pts, id: q.id, adm: q.adm || null });
      st.score += r.pts; if (r.perfect) { st.right++; st.streak++; st.bestStreak = Math.max(st.bestStreak, st.streak); } else { st.streak = 0; }
      self.scoreChip.querySelector('b').textContent = U.fmt(st.score);
      self.drawSteps();
      self.prompt.textContent = (r.perfect ? L('Все верно! +', 'All right! +') : (timeUp ? L('Время вышло · +', 'Time is up · +') : L('Верно ', 'Right: ') + r.good + L(' из ', ' of ') + q.right.length + ' · +')) + r.pts;
      TV.sfx(r.perfect ? 'good' : (r.good ? 'ok' : 'bad'));
      TV.hints([['OK', L('дальше', 'next')], [L('Назад', 'Back'), L('прервать', 'quit')]], self.root);
      ms = pinPause(r.perfect);
      if (ms) { st.nextT = TV.after(Math.max(ms, 2200), function () { self.next(); }); }
      else { TV.el('span', 'q-prompt-next', L('OK — дальше', 'OK — next'), self.prompt); }
    },
    next: function () {
      var st = this.st, p;
      if (st.done || !st.locked) { return; }
      if (st.nextT) { st.nextT.stop(); st.nextT = null; }
      st.i++;
      if (st.i < st.qs.length) { this.ask(); return; }
      st.done = true;
      p = { mode: 'nb', type: 'mix', region: st.p.region, diff: st.p.diff, score: st.score, right: st.right, results: st.results, bestStreak: st.bestStreak };
      p.out = U.commitRound(p);
      TV.replace('result', p);
    }
  });
})();
