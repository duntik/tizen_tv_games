/* «Квиз» 0.3 — the new round types of the phone show: «Картинка», «Правда или ложь», «По порядку»,
   «По подсказкам», «Несколько верных», «Дуэль», «Буквы» («Найди лишнее» is an ordinary question with its own
   intro and needs nothing here). Methods are added to the definition of the 'show' screen (Quiz.showDef), so
   this is that screen and this.s is the current round, exactly as in phones.js. */
(function () {
  'use strict';
  var Q = Quiz, D = Q.showDef, P = Q.P, el = TV.el, L = Quiz.L;
  function G() { return P.G(); }
  function room() { return P.room(); }
  function send(id, v) { P.send(id, v); }        /* 1.2.0: through phones.js, which keeps track of timed views */
  function upd(id, v) { P.update(id, v); }

  /* the question head shared by the new layouts: eyebrow, text, timer on the right, progress bar */
  D.qTop = function (panel, eyebrow, text, size, cat) {
    var top = el('div', 'qz-q-top', null, panel);
    var tw = el('div', 'qz-q-textwrap', null, top);
    /* 1.2.0: the category chip (colour + mark) with the round name in front */
    Q.catChip(cat || this.s.q.cat, eyebrow, tw);
    var h = el('h1', 'qz-q-text tv-anim-rise', text, tw);
    h.style.fontSize = (size || Q.qSize(text)) + 'px';
    this.timer = el('div', 'qz-timer is-hidden', null, top);
    this.num = el('div', 'tv-num tv-num--m', '', this.timer);
    this.numLabel = el('div', 'tv-small tv-dim', L('секунд', 'seconds'), this.timer);
    Q.ring(this.timer);
    this.bar = el('div', 'tv-progress tv-progress--thick qz-bar is-hidden', [el('div', 'tv-progress-bar')], panel);
    return h;
  };
  D.showTimer = function (on) {
    this.timer.classList[on ? 'remove' : 'add']('is-hidden');
    this.bar.classList[on ? 'remove' : 'add']('is-hidden');
  };
  D.eyebrow = function () { return Q.ROUND[this.s.kind].name + ' · '; };
  D.doneAll = function (map) {
    /* everybody online has answered (or is out) */
    var list = this.active(), n = 0, i;
    for (i = 0; i < list.length; i++) {
      if (map[list[i].id] !== undefined) { n++; }
      else if (P.online(list[i].id) && !list[i].gone) { return false; }
    }
    return n > 0;
  };
  D.finishRound = function (whole) {
    this.teamGains(this.s.gains, !!whole);
    this.commit();
  };

  /* ================================================================ «Картинка» */
  /* preload during the intro: the question starts only with the picture in memory; a failure = graceful skip */
  D.preload = function (q) {
    var s = this.s, im = q.image, img = new Image(), done = false;
    s.img = 'loading';
    function fin(ok) {
      if (done) { return; }
      done = true;
      s.img = ok ? 'ok' : 'fail';
      if (ok) { s.imgEl = img; }
    }
    img.onload = function () { fin(img.naturalWidth > 0 || im.kind === 'svg'); };
    img.onerror = function () { fin(false); };
    TV.after(9000, function () { fin(false); });
    if (im.kind === 'svg') { img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(im.svg); }
    else { try { img.setAttribute('referrerpolicy', 'no-referrer'); } catch (e) { /* old engines */ } img.src = Q.imgUrl(im); }
  };
  D.start_image = function () {
    var self = this, s = this.s, t0 = Date.now();
    if (s.img === 'ok') { this.read(); return; }
    if (s.img === 'fail') { this.skipImage(); return; }
    TV.clear(this.body);
    var box = el('div', 'qz-intro tv-anim-fade', null, this.body);
    el('div', 'qz-intro-cat', L('Загружаем картинку…', 'Loading the picture…'), box);
    var poll = TV.every(250, function () {
      if (s.img === 'ok') { poll.stop(); self.read(); }
      else if (s.img === 'fail' || Date.now() - t0 > 9500) { poll.stop(); self.skipImage(); }
    });
  };
  D.skipImage = function () {
    var s = this.s, raw = Q.pick('choice', 1, { cats: Q.cfg.cats, diff: Q.cfg.diff })[0];
    TV.toast(L('Картинка не загрузилась — вместо неё обычный вопрос', 'The picture did not load — an ordinary question instead'), 3200);
    if (!raw) { this.scores(); return; }
    s.kind = 'choice';
    s.q = Q.prepare(raw);
    G().plan[s.i] = { kind: 'choice', q: s.q };
    P.save();
    Q.markSeen(raw.id);
    this.read();
  };
  D.readImage = function () {
    var self = this, s = this.s, q = s.q, i;
    if (s.cd) { s.cd.stop(); }
    s.phase = 'read';
    s.view = null;
    Q.decor('question');
    TV.clear(this.body);
    var panel = el('div', 'qz-q qz-imgq', null, this.body);
    this.qTop(panel, this.eyebrow(), q.text, Math.min(64, Q.qSize(q.text)));
    var main = el('div', 'qz-img-main', null, panel);
    var left = el('div', 'qz-img-left', null, main);
    var frame = this.frame = el('div', 'qz-img-frame' + (q.dark ? ' is-dark' : '') + (q.image.kind === 'flag' ? ' is-flag' : ''), null, left);
    var zoom = this.zoomEl = el('div', 'qz-img-zoom', null, frame);
    var pic = q.image.kind === 'svg' ? el('div', 'qz-img-svg') : el('img', 'qz-img-pic');
    if (q.image.kind === 'svg') { pic.innerHTML = q.image.svg; } else { pic.src = s.imgEl ? s.imgEl.src : Q.imgUrl(q.image); pic.alt = ''; }
    zoom.appendChild(pic);
    this.pic = pic;
    this.credit = el('div', 'qz-img-credit', Q.credit(q.image), left);
    if (!this.credit.textContent) { this.credit.hidden = true; }
    var right = el('div', 'qz-img-right', null, main);
    var grid = el('div', 'qz-answers qz-answers--col', null, right);
    this.tiles = [];
    for (i = 0; i < 4; i++) { this.tiles.push(this.tile(i, q.opts[i], grid)); }
    this.banner = el('div', 'qz-banner is-hidden', '', right);
    this.expl = el('div', 'qz-expl qz-img-expl is-hidden', '', right);
    /* reveal effects: zoomed-in detail that slowly zooms out, or big pixels that get finer (a tiny canvas
       scaled up with image-rendering: pixelated, redrawn a few times — no blur filters, no animation loop) */
    if (q.fx === 'zoom') {
      zoom.style.transformOrigin = q.fxAt[0] + '% ' + q.fxAt[1] + '%';
      zoom.style.transform = 'scale(3.4)';
    } else if (q.fx === 'pixel' && s.imgEl) {
      this.px = el('canvas', 'qz-img-px', null, frame);
      pic.style.visibility = 'hidden';
      this.pixelStep(0);
    }
    this.setHints([['OK', L('показать ответы', 'show the answers')]]);
    this.paintStrip();
    this.wait(Math.max(2200, Q.readTime(q.text) - 800), function () { self.answer(); });
  };
  var PX_COLS = [6, 10, 16, 26, 42, 70];
  D.pixelStep = function (k) {
    var c = this.px, img = this.s.imgEl, fr = this.frame;
    if (!c || !img) { return; }
    var box = fr.getBoundingClientRect(), iw = img.naturalWidth || this.s.q.image.w, ih = img.naturalHeight || this.s.q.image.h;
    var fit = Math.min(box.width / iw, box.height / ih), w = Math.round(iw * fit), h = Math.round(ih * fit);
    var cols = PX_COLS[Math.min(k, PX_COLS.length - 1)], rows = Math.max(2, Math.round(cols * h / w));
    c.width = cols; c.height = rows;
    c.style.width = w + 'px'; c.style.height = h + 'px';
    var x = c.getContext('2d');
    x.imageSmoothingEnabled = true;
    try { x.drawImage(img, 0, 0, cols, rows); } catch (e) { /* tainted or broken image: show it as is */ this.fxEnd(); }
  };
  D.fxStart = function (secs) {
    var self = this, q = this.s.q, k = 0, run = secs * 0.8;
    if (q.fx === 'zoom') {
      var z = this.zoomEl;
      z.offsetWidth;          /* commit the start state before the transition */
      z.style.transition = 'transform ' + run.toFixed(1) + 's linear';
      z.style.transform = 'scale(1)';
      this.zoomAt = Date.now(); this.zoomRun = run * 1000;
    } else if (q.fx === 'pixel' && this.px) {
      this.pxTimer = this.every(Math.round(run * 1000 / PX_COLS.length), function () {
        k++;
        if (k >= PX_COLS.length) { self.fxEnd(); } else { self.pixelStep(k); }
      });
    }
  };
  /* 1.2.0: the pause freezes the slow zoom-out where it is and lets it run on for the time it had left */
  D.fxPause = function () {
    var z = this.zoomEl;
    if (!z || !this.zoomRun || !this.s || this.s.kind !== 'image' || this.s.phase !== 'answer') { return; }
    this.zoomLeft = Math.max(0, this.zoomRun - (Date.now() - this.zoomAt));
    var now = window.getComputedStyle(z).transform;
    z.style.transition = 'none';
    z.style.transform = now && now !== 'none' ? now : 'scale(1)';
  };
  D.fxResume = function () {
    var z = this.zoomEl;
    if (!z || this.zoomLeft === undefined || this.zoomLeft === null) { return; }
    z.offsetWidth;
    z.style.transition = 'transform ' + (this.zoomLeft / 1000).toFixed(1) + 's linear';
    z.style.transform = 'scale(1)';
    this.zoomAt = Date.now(); this.zoomRun = this.zoomLeft; this.zoomLeft = null;
  };
  D.fxEnd = function () {
    this.zoomRun = 0; this.zoomLeft = null;
    if (this.pxTimer) { this.pxTimer.stop(); this.pxTimer = null; }
    if (this.px) { this.px.parentNode.removeChild(this.px); this.px = null; }
    if (this.pic) { this.pic.style.visibility = ''; }
    if (this.zoomEl && this.s.q.fx === 'zoom') {
      this.zoomEl.style.transition = 'transform 500ms ease-out';
      this.zoomEl.style.transform = 'scale(1)';
    }
  };

  /* ================================================================== «Дуэль» */
  D.pickDuel = function () {
    var s = this.s, list = this.active(), on = [], i, a, b;
    for (i = 0; i < list.length; i++) { if (P.online(list[i].id) && !list[i].gone) { on.push(list[i]); } }
    if (on.length < 2) { return false; }
    on = TV.shuffle(on);
    a = on[0];
    b = null;
    if (G().teams) { for (i = 1; i < on.length; i++) { if (on[i].team !== a.team) { b = on[i]; break; } } }
    b = b || on[1];
    s.duel = [a.id, b.id];
    s.duelNames = a.name + L(' против ', ' vs ') + b.name;
    s.bets = {};
    return true;
  };
  D.duelBanner = function () {
    var s = this.s, a = G().players[s.duel[0]], b = G().players[s.duel[1]];
    this.banner.className = 'qz-banner qz-banner--duel tv-anim-pop';
    TV.clear(this.banner);
    el('span', '', L('Дуэль:', 'Duel:'), this.banner);
    el('b', '', a.name, this.banner);
    el('span', '', L('против', 'vs'), this.banner);
    el('b', '', b.name, this.banner);
    this.betNote = el('span', 'qz-banner-note', '', this.banner);
    this.strip.hidden = true;            /* the banner says who duels; the strip would not fit under it */
  };
  D.answerDuel = function () {
    var self = this, s = this.s, q = s.q, i, secs = s.secs, opts = [];
    s.phase = 'answer';
    s.view = s.id;
    s.betView = s.id + '-bet';
    for (i = 0; i < 4; i++) { opts.push({ id: 'o' + i, text: Q.LETTERS[i] + ' \u00b7 ' + q.opts[i], color: Q.ANSWER_COLORS[i] }); }
    var A = G().players[s.duel[0]], B = G().players[s.duel[1]];
    this.toEach(function (e) {
      if (s.duel.indexOf(e.id) >= 0) {
        return { type: 'choice', id: s.view, header: self.header() + L(' · дуэль', ' · duel'), score: P.scoreText(e), title: L('Дуэль: ', 'Duel: ') + s.duelNames,
                 text: q.text, options: opts, timer: { seconds: secs } };
      }
      return { type: 'choice', id: s.betView, header: self.header() + L(' · дуэль', ' · duel'), score: P.scoreText(e), title: L('Ставка на дуэль', 'Bet on the duel'),
               text: L('Кто ответит верно и быстрее? Угадаешь — +', 'Who answers right and faster? A right bet: +') + Q.DUEL_BET + '.',
               options: [{ id: 'd0', text: A.name, color: 'red' }, { id: 'd1', text: B.name, color: 'blue' }], timer: { seconds: secs } };
    });
    this.paintStrip();
    this.countdown(secs, function () { self.revealDuel(); });
  };
  D.ev_duel = function (e, ev) {
    var self = this, s = this.s;
    if (s.phase !== 'answer' || ev.type !== 'answer') { return s.phase === 'answer'; }
    if (ev.view_id === s.view && s.duel.indexOf(e.id) >= 0 && !s.answers[e.id]) {
      s.answers[e.id] = { value: ev.value, ms: ev.ms || 0, at: ev.at };
      TV.sfx('move');
    } else if (ev.view_id === s.betView && s.duel.indexOf(e.id) < 0 && s.bets[e.id] === undefined && /^d[01]$/.test(String(ev.value))) {
      s.bets[e.id] = +String(ev.value).charAt(1);
    } else { return true; }
    this.paintStrip();
    var duelDone = true, i, betters = {}, list = this.active();
    for (i = 0; i < 2; i++) { if (!s.answers[s.duel[i]] && P.online(s.duel[i])) { duelDone = false; } }
    for (i = 0; i < list.length; i++) { if (s.duel.indexOf(list[i].id) < 0) { betters[list[i].id] = s.bets[list[i].id]; } }
    var betsDone = true;
    for (i = 0; i < list.length; i++) {
      if (s.duel.indexOf(list[i].id) < 0 && s.bets[list[i].id] === undefined && P.online(list[i].id) && !list[i].gone) { betsDone = false; }
    }
    if (duelDone && (betsDone || s.answers[s.duel[0]] && s.answers[s.duel[1]])) {
      /* both duelists in: the spectators get a moment more only if they are still betting */
      s.cd.stop();
      this.after(betsDone ? 600 : 2500, function () { if (s.phase === 'answer') { self.revealDuel(); } });
    }
    return true;
  };
  D.revealDuel = function () {
    var self = this, s = this.s, q = s.q, i, k, e, a, right = [];
    if (s.phase !== 'answer') { return; }
    if (s.cd) { s.cd.stop(); }
    s.phase = 'reveal';
    this.showTimer(false);
    for (i = 0; i < 2; i++) {
      a = s.answers[s.duel[i]];
      if (a && +String(a.value).charAt(1) === q.right) { right.push({ k: i, at: a.at }); }
    }
    right.sort(function (x, y) { return x.at - y.at; });
    var win = right.length ? right[0].k : -1, list = this.active();
    for (i = 0; i < right.length; i++) {
      e = G().players[s.duel[right[i].k]];
      var g = i === 0 ? Q.DUEL_WIN : Q.DUEL_SECOND;
      s.gains[e.id] = g; e.score += g; e.right++; e.streak++;
    }
    for (i = 0; i < 2; i++) { if (!s.gains[s.duel[i]]) { G().players[s.duel[i]].streak = 0; } }
    for (i = 0; i < list.length; i++) {
      e = list[i];
      if (s.duel.indexOf(e.id) >= 0) { continue; }
      if (win >= 0 && s.bets[e.id] === win) { s.gains[e.id] = Q.DUEL_BET; e.score += Q.DUEL_BET; }
    }
    this.finishRound(true);
    var votes = [[], [], [], []];
    for (i = 0; i < 2; i++) { a = s.answers[s.duel[i]]; if (a) { k = +String(a.value).charAt(1); if (k >= 0 && k < 4) { votes[k].push(G().players[s.duel[i]]); } } }
    for (i = 0; i < 4; i++) {
      var t = this.tiles[i];
      t.classList.remove('tv-anim-rise');
      t.style.animationDelay = '';
      t.classList.add(i === q.right ? 'is-good' : 'is-dim');
      if (i === q.right) { t.classList.add('tv-anim-pop'); Q.shine(t); }
      this.paintVotes(t, votes[i]);
    }
    var W = win >= 0 ? G().players[s.duel[win]] : null;
    this.banner.className = 'qz-banner tv-anim-pop' + (W ? ' is-win' : '');
    TV.clear(this.banner);
    if (W) { el('b', '', W.name, this.banner); el('span', '', L(' выигрывает дуэль: +', ' wins the duel: +') + Q.DUEL_WIN + (right.length > 1 ? L('. Второй тоже прав: +', '. The other was right too: +') + Q.DUEL_SECOND : ''), this.banner); }
    else { el('span', '', L('Оба мимо — в дуэли нет победителя. Верный ответ: ', 'Both wrong — no winner in the duel. The right answer: '), this.banner); el('b', '', q.opts[q.right], this.banner); }
    this.showExpl(q.expl);
    this.paintStrip(s.gains);
    TV.sfx(W ? 'good' : 'bad');
    this.toEach(function (p) {
      var g = s.gains[p.id] || 0;
      if (s.duel.indexOf(p.id) >= 0) {
        upd(p.id, { reveal: { correct: 'o' + q.right, text: g ? '+' + g : L('Верный ответ: ', 'Right answer: ') + q.opts[q.right] }, score: P.scoreText(p) });
      } else {
        upd(p.id, { reveal: { correct: win >= 0 ? 'd' + win : [], result: g ? 'good' : (s.bets[p.id] === undefined ? 'neutral' : 'bad'),
                              title: g ? L('Угадал! +', 'Right bet! +') + g : (W ? L('Победил ', 'Winner: ') + W.name : L('Никто не победил', 'Nobody won')), text: L('Верный ответ: ', 'Right answer: ') + q.opts[q.right] },
                    score: P.scoreText(p) });
      }
      return null;
    });
    this.afterReveal();
  };
  /* the strip during a duel: the two duelists, and how many spectators have bet */
  var basePaint = D.paintStrip;
  D.paintStrip = function (gains) {
    var s = this.s;
    if (s && s.kind === 'duel' && s.duel && this.betNote && !gains && (s.phase === 'answer' || s.phase === 'read')) {
      var all = this.active(), nb = 0, mb = 0, k;
      for (k = 0; k < all.length; k++) { if (s.duel.indexOf(all[k].id) < 0) { mb++; if (s.bets[all[k].id] !== undefined) { nb++; } } }
      var answered = (s.answers[s.duel[0]] ? 1 : 0) + (s.answers[s.duel[1]] ? 1 : 0);
      this.betNote.textContent = s.phase === 'answer' ? L('· ответили ', '· answered ') + answered + L(' из 2', ' of 2') + (mb ? L(' · ставки ', ' · bets ') + nb + L(' из ', ' of ') + mb : '') : '';
    }
    if (!s || s.kind !== 'duel' || gains || !s.duel || (s.phase !== 'answer' && s.phase !== 'read')) { return basePaint.call(this, gains); }
    TV.clear(this.strip);
    el('div', 'qz-strip-label', L('Дуэль', 'Duel'), this.strip);
    for (var i = 0; i < 2; i++) {
      var e = G().players[s.duel[i]];
      if (!e) { continue; }
      var c = el('div', 'qz-pchip' + (s.answers[e.id] ? ' is-in' : '') + (!P.online(e.id) ? ' is-off' : ''), null, this.strip);
      if (s.answers[e.id]) { el('i', 'qz-pchip-tick', '✓', c); }
      el('span', '', e.name, c);
    }
    var list = this.active(), n = 0, m = 0;
    for (i = 0; i < list.length; i++) { if (s.duel.indexOf(list[i].id) < 0) { m++; if (s.bets[list[i].id] !== undefined) { n++; } } }
    if (m) { el('div', 'qz-strip-label qz-strip-label--right', L('Ставки зрителей ', 'Bets ') + n + L(' из ', ' of ') + m, this.strip); }
  };

  /* ========================================================= «Правда или ложь» */
  D.start_tf = function () { this.s.t = 0; this.tfStep(); };
  D.tfStep = function () {
    var self = this, s = this.s, item = s.q.items[s.t], secs = Q.TF_SECS;
    s.phase = 'answer';
    s.answers = {};
    s.view = s.id + '-t' + s.t;
    Q.decor('question');
    TV.clear(this.body);
    var panel = el('div', 'qz-q qz-tf', null, this.body);
    this.qTop(panel, L('Правда или ложь · ', 'True or false · ') + (s.t + 1) + L(' из ', ' of ') + s.q.items.length + ' · ', item.text, Math.min(72, Q.qSize(item.text) + 4), item.cat);
    var row = el('div', 'qz-tf-row', null, panel);
    this.tfCards = [];
    var names = [[L('Правда', 'True'), 'is-true'], [L('Ложь', 'False'), 'is-false']];
    for (var i = 0; i < 2; i++) {
      var c = el('div', 'qz-tf-card ' + names[i][1] + ' tv-anim-rise', null, row);
      c.style.animationDelay = (i * 80) + 'ms';
      el('div', 'qz-tf-word', names[i][0], c);
      c.votes = el('div', 'qz-tf-votes', '', c);
      this.tfCards.push(c);
    }
    this.expl = el('div', 'qz-expl is-hidden', '', panel);
    this.setHints([]);
    this.showTimer(true);
    this.toEach(function (e) {
      return { type: 'choice', id: s.view, header: self.header() + ' · ' + (s.t + 1) + L(' из ', ' of ') + s.q.items.length, score: P.scoreText(e),
               title: L('Правда или ложь?', 'True or false?'), text: item.text,
               options: [{ id: 't', text: L('Правда', 'True'), color: 'green' }, { id: 'f', text: L('Ложь', 'False'), color: 'red' }], timer: { seconds: secs } };
    });
    this.paintStrip();
    this.countdown(secs, function () { self.tfReveal(); });
  };
  D.ev_tf = function (e, ev) {
    var self = this, s = this.s;
    if (s.phase !== 'answer' || ev.view_id !== s.view || ev.type !== 'answer' || s.answers[e.id]) { return true; }
    s.answers[e.id] = { value: ev.value, ms: ev.ms || 0, at: ev.at };
    TV.sfx('move');
    this.paintStrip();
    if (this.doneAll(s.answers)) { s.cd.stop(); this.after(400, function () { self.tfReveal(); }); }
    return true;
  };
  D.tfReveal = function () {
    var self = this, s = this.s, item = s.q.items[s.t], list = this.active(), i, e, a, got = {}, votes = [[], []];
    if (s.phase !== 'answer') { return; }
    if (s.cd) { s.cd.stop(); }
    s.phase = 'tf-reveal';
    this.showTimer(false);
    var right = item.truth ? 't' : 'f';
    for (i = 0; i < list.length; i++) {
      e = list[i]; a = s.answers[e.id];
      if (a) { votes[a.value === 't' ? 0 : 1].push(e); }
      if (a && a.value === right) {
        got[e.id] = Q.tfPoints(a.ms, Q.TF_SECS);
        e.score += got[e.id];
        s.gains[e.id] = (s.gains[e.id] || 0) + got[e.id];
      }
    }
    for (i = 0; i < 2; i++) {
      var c = this.tfCards[i], isRight = (i === 0) === item.truth;
      c.classList.remove('tv-anim-rise');
      c.classList.add(isRight ? 'is-right' : 'is-dim');
      if (isRight) { c.classList.add('tv-anim-pop'); }
      c.votes.textContent = votes[i].length ? votes[i].length + ' ' + Q.plural(votes[i].length, L('голос', 'vote'), L('голоса', 'votes'), L('голосов', 'votes')) : '';
    }
    this.showExpl((item.truth ? L('Правда. ', 'True. ') : L('Ложь. ', 'False. ')) + (item.expl || ''));
    this.paintStrip(got);
    TV.sfx(votes[item.truth ? 0 : 1].length ? 'good' : 'bad');
    this.toEach(function (p) {
      upd(p.id, { reveal: { correct: right, text: got[p.id] ? '+' + got[p.id] : (item.truth ? L('Это правда', 'It is true') : L('Это ложь', 'It is false')) }, score: P.scoreText(p) });
      return null;
    });
    var last = s.t + 1 >= s.q.items.length;
    this.setHints([['OK', last ? L('к таблице', 'to the scoreboard') : L('следующее утверждение', 'next statement')]]);
    this.wait(3200 + (item.expl ? 1800 : 0), function () {
      if (!last) { s.t++; self.tfStep(); return; }
      s.phase = 'reveal';
      self.finishRound(false);
      self.scores();
    }, true);
  };

  /* ============================================================= «По порядку» */
  D.start_order = function () {
    var self = this, s = this.s, q = s.q, i;
    s.phase = 'read';
    Q.decor('question');
    TV.clear(this.body);
    var panel = el('div', 'qz-q qz-order', null, this.body);
    this.qTop(panel, this.eyebrow(), L('Расставь по порядку: ', 'Put in order: ') + q.text.charAt(0).toLowerCase() + q.text.slice(1), 60);
    var row = this.orderRow = el('div', 'qz-order-row', null, panel);
    this.orderCards = [];
    for (i = 0; i < 4; i++) {
      var it = q.items[q.shown[i]];
      var c = el('div', 'qz-order-card tv-anim-rise', null, row);
      c.style.animationDelay = (i * 70) + 'ms';
      c.mark = el('div', 'qz-order-mark', Q.LETTERS[i], c);
      el('div', 'qz-order-text' + (it.text.length > 26 ? ' is-long' : ''), it.text, c);
      c.val = el('div', 'qz-order-val is-hidden', it.value, c);
      c.slot = i;
      c.item = q.shown[i];
      this.orderCards.push(c);
    }
    this.guesses = el('div', 'qz-order-res', null, panel);
    this.expl = el('div', 'qz-expl is-hidden', '', panel);
    this.setHints([['OK', L('открыть ответы', 'show the answers')]]);
    this.paintStrip();
    this.wait(3200, function () { self.orderOpen(); });
  };
  D.orderOpen = function () {
    var self = this, s = this.s, q = s.q, i, secs = s.secs + 15, items = [];
    s.phase = 'answer';
    s.view = s.id;
    for (i = 0; i < 4; i++) { items.push({ id: q.items[q.shown[i]].id, text: q.items[q.shown[i]].text }); }
    this.setHints([]);
    this.showTimer(true);
    this.toEach(function (e) {
      return { type: 'order', id: s.view, header: self.header() + L(' · по порядку', ' · in order'), score: P.scoreText(e),
               title: L('По порядку', 'In order'), text: q.text + L(' — двигай стрелками и жми «Готово»', ' — move with the arrows and press Done'), items: items, timer: { seconds: secs } };
    });
    this.paintStrip();
    this.countdown(secs, function () { self.orderReveal(); });
  };
  D.ev_order = function (e, ev) {
    var self = this, s = this.s;
    if (s.phase !== 'answer' || ev.view_id !== s.view || ev.type !== 'submit' || s.answers[e.id]) { return true; }
    s.answers[e.id] = { value: ev.value, ms: ev.ms || 0, at: ev.at };
    TV.sfx('move');
    this.paintStrip();
    if (this.doneAll(s.answers)) { s.cd.stop(); this.after(500, function () { self.orderReveal(); }); }
    return true;
  };
  D.orderReveal = function () {
    var self = this, s = this.s, q = s.q, list = this.active(), rows = [], i, e, a, r;
    if (s.phase !== 'answer') { return; }
    if (s.cd) { s.cd.stop(); }
    s.phase = 'reveal';
    this.showTimer(false);
    for (i = 0; i < list.length; i++) {
      e = list[i]; a = s.answers[e.id];
      r = Q.orderPoints(a ? a.value : null, q.order);
      if (a) { rows.push({ e: e, hits: r.hits, gain: r.points, at: a.at }); }
      if (r.points) { s.gains[e.id] = r.points; e.score += r.points; }
      if (r.hits === 4) { e.right++; }
    }
    this.finishRound(false);
    /* cards slide to their right places (transform on the cards, which are not focusable) and show the values */
    var W = this.orderCards[0].getBoundingClientRect().width, gap = 32;
    for (i = 0; i < 4; i++) {
      var c = this.orderCards[i], to = q.items[c.item].id.charCodeAt(0) - 97;
      c.classList.remove('tv-anim-rise');
      c.style.transform = 'translateX(' + ((to - c.slot) * (W + gap)) + 'px)';
      c.val.classList.remove('is-hidden');
      c.mark.textContent = String(to + 1);
      c.classList.add('is-placed');
    }
    rows.sort(function (x, y) { return y.gain - x.gain || x.at - y.at; });
    TV.clear(this.guesses);
    for (i = 0; i < rows.length && i < 5; i++) {
      var g = el('div', 'qz-guess tv-anim-rise' + (rows[i].gain ? ' is-won' : ''), null, this.guesses);
      g.style.animationDelay = (300 + i * 80) + 'ms';
      el('span', 'qz-guess-name', rows[i].e.name, g);
      el('span', 'qz-guess-val', rows[i].hits + L(' из 4', ' of 4'), g);
      el('span', 'qz-guess-gain', rows[i].gain ? '+' + rows[i].gain : L('мимо', 'wrong'), g);
    }
    if (!rows.length) { el('div', 'qz-guess qz-guess--none', L('Никто не успел', 'Nobody made it'), this.guesses); }
    else if (rows.length > 5) { el('div', 'tv-small tv-dim', L('и ещё ', '+') + (rows.length - 5), this.guesses); }
    this.paintStrip(s.gains);
    TV.sfx(rows.length && rows[0].gain ? 'good' : 'bad');
    this.toEach(function (p) {
      var r2 = Q.orderPoints(s.answers[p.id] ? s.answers[p.id].value : null, q.order);
      upd(p.id, { reveal: { correct: q.order, result: r2.hits === 4 ? 'good' : (r2.hits ? 'neutral' : 'bad'),
                            title: r2.hits === 4 ? L('Всё на местах!', 'All in place!') : (s.answers[p.id] ? L('На месте: ', 'In place: ') + r2.hits + L(' из 4', ' of 4') : L('Нет ответа', 'No answer')),
                            text: r2.points ? '+' + r2.points : L('Правильный порядок — на экране', 'The right order is on the TV') }, score: P.scoreText(p) });
      return null;
    });
    this.afterReveal(1500);
  };

  /* ========================================================== «По подсказкам» */
  D.start_clues = function () {
    var self = this, s = this.s, q = s.q, i, secs = Q.CLUE_SECS * 3 + 3, opts = [];
    s.phase = 'answer';
    s.view = s.id;
    s.shownClues = 1;
    Q.decor('question');
    TV.clear(this.body);
    var panel = el('div', 'qz-q qz-clues', null, this.body);
    this.qTop(panel, this.eyebrow(), q.text, 64);
    var list = el('div', 'qz-clue-list', null, panel);
    this.clueEls = [];
    for (i = 0; i < 3; i++) {
      var c = el('div', 'qz-clue' + (i ? ' is-wait' : ' tv-anim-rise'), null, list);
      el('b', 'qz-clue-n', String(i + 1), c);
      c.txt = el('span', 'qz-clue-text', i ? L('Подсказка ', 'Clue ') + (i + 1) + L(' — через ', ' — in ') + (Q.CLUE_SECS * i) + L(' с · ', ' s · ') + Q.CLUE_PRIZES[i] + L(' очков', ' points') : q.clues[0], c);
      c.prize = el('span', 'qz-clue-prize', i ? '' : Q.CLUE_PRIZES[0] + L(' очков', ' points'), c);
      this.clueEls.push(c);
    }
    var zone = el('div', 'qz-zone', null, panel);
    var grid = el('div', 'qz-answers qz-answers--short', null, zone);
    this.tiles = [];
    for (i = 0; i < 4; i++) {
      this.tiles.push(this.tile(i, q.opts[i], grid));
      this.tiles[i].classList.remove('is-hidden');
      opts.push({ id: 'o' + i, text: Q.LETTERS[i] + ' \u00b7 ' + q.opts[i], color: Q.ANSWER_COLORS[i] });
    }
    this.expl = el('div', 'qz-expl is-hidden', '', panel);
    this.setHints([]);
    this.showTimer(true);
    this.toEach(function (e) {
      return { type: 'choice', id: s.view, header: self.header() + L(' · по подсказкам', ' · clue by clue'), score: P.scoreText(e),
               title: q.text + ' · ' + Q.CLUE_PRIZES[0] + L(' очков', ' points'), text: L('Подсказка 1: ', 'Clue 1: ') + q.clues[0], options: opts, timer: { seconds: secs } };
    });
    this.paintStrip();
    for (i = 1; i < 3; i++) { (function (k) { self.after(k * Q.CLUE_SECS * 1000, function () { self.clueShow(k); }); })(i); }
    this.countdown(secs, function () { self.cluesReveal(); });
  };
  D.clueShow = function (k) {
    var s = this.s, q = s.q, c = this.clueEls[k], text = [];
    if (s.phase !== 'answer' || s.shownClues > k) { return; }
    s.shownClues = k + 1;
    c.classList.remove('is-wait');
    c.classList.add('tv-anim-rise');
    c.txt.textContent = q.clues[k];
    c.prize.textContent = Q.CLUE_PRIZES[k] + L(' очков', ' points');
    for (var i = 0; i <= k; i++) { this.clueEls[i].classList.toggle('is-old', i < k); text.push((i + 1) + ': ' + q.clues[i]); }
    TV.sfx('ok');
    var list = this.active(), ids = [];
    for (i = 0; i < list.length; i++) { if (!s.answers[list[i].id]) { ids.push(list[i].id); } }
    if (ids.length) { upd(ids, { title: q.text + ' · ' + Q.CLUE_PRIZES[k] + L(' очков', ' points'), text: L('Подсказки ', 'Clues ') + text.join(' · ') }); }
  };
  D.ev_clues = function (e, ev) {
    var self = this, s = this.s;
    if (s.phase !== 'answer' || ev.view_id !== s.view || ev.type !== 'answer' || s.answers[e.id]) { return true; }
    s.answers[e.id] = { value: ev.value, ms: ev.ms || 0, at: ev.at, stage: Math.min(s.shownClues - 1, Q.clueStage(ev.ms)) };
    TV.sfx('move');
    this.paintStrip();
    if (this.doneAll(s.answers)) { s.cd.stop(); this.after(500, function () { self.cluesReveal(); }); }
    return true;
  };
  D.cluesReveal = function () {
    var s = this.s, q = s.q, list = this.active(), i, e, a, votes = [[], [], [], []], any = false;
    if (s.phase !== 'answer') { return; }
    if (s.cd) { s.cd.stop(); }
    s.phase = 'reveal';
    this.showTimer(false);
    for (i = 0; i < 3; i++) { this.clueEls[i].classList.remove('is-wait', 'is-old'); this.clueEls[i].txt.textContent = q.clues[i]; this.clueEls[i].prize.textContent = Q.CLUE_PRIZES[i] + L(' очков', ' points'); }
    for (i = 0; i < list.length; i++) {
      e = list[i]; a = s.answers[e.id];
      var pick = a ? +String(a.value).charAt(1) : -1;
      if (pick >= 0 && pick < 4) { votes[pick].push(e); }
      if (pick === q.right) {
        var g = Q.CLUE_PRIZES[a.stage];
        s.gains[e.id] = g; e.score += g; e.right++; e.streak++; any = true;
      } else { e.streak = 0; }
    }
    this.finishRound(false);
    for (i = 0; i < 4; i++) {
      this.tiles[i].classList.add(i === q.right ? 'is-good' : 'is-dim');
      if (i === q.right) { this.tiles[i].classList.add('tv-anim-pop'); Q.shine(this.tiles[i]); }
      this.paintVotes(this.tiles[i], votes[i]);
    }
    this.showExpl(q.expl);
    this.paintStrip(s.gains);
    TV.sfx(any ? 'good' : 'bad');
    this.toEach(function (p) {
      var g = s.gains[p.id], ans = s.answers[p.id];
      upd(p.id, { reveal: { correct: 'o' + q.right, text: g ? '+' + g + (Q.EN ? ' · after clue ' + (ans.stage + 1) : ' · после ' + (ans.stage + 1) + '-й подсказки') : L('Ответ: ', 'Answer: ') + q.opts[q.right] }, score: P.scoreText(p) });
      return null;
    });
    this.afterReveal();
  };

  /* ======================================================== «Несколько верных»
     The phone has no multi-select view, so every toggle sends the player a fresh choice view (new id) with the
     chosen options marked ✓ and green, plus «Готово». The timer of each new view is what is left of the round. */
  D.start_multi = function () {
    var self = this, s = this.s, q = s.q, i;
    s.phase = 'read';
    Q.decor('question');
    TV.clear(this.body);
    var panel = el('div', 'qz-q qz-multi', null, this.body);
    this.qTop(panel, this.eyebrow(), q.text, 64);
    el('span', 'qz-catchip-note', L('верных от 2 до 4', '2 to 4 are right'), panel.querySelector('.qz-catchip'));
    var zone = el('div', 'qz-zone', null, panel);
    var grid = el('div', 'qz-answers qz-answers--six', null, zone);
    this.tiles = [];
    for (i = 0; i < 6; i++) {
      var t = this.tile(i, q.opts[i], grid);
      t.firstChild.textContent = String(i + 1);
      t.firstChild.style.background = Party.colors.purple;
      t.classList.add('qz-ans--plain');
      this.tiles.push(t);
    }
    this.expl = el('div', 'qz-expl is-hidden', '', panel);
    this.setHints([['OK', L('открыть ответы', 'show the answers')]]);
    this.paintStrip();
    this.wait(Math.max(2600, Q.readTime(q.text) - 1000), function () { self.multiOpen(); });
  };
  D.multiView = function (e) {
    var s = this.s, q = s.q, sel = s.sel[e.id], opts = [], i, left = Math.max(1, Math.ceil(s.cd ? s.cd.left() : s.multiSecs));
    s.mrev[e.id] = (s.mrev[e.id] || 0) + 1;
    s.mview[e.id] = s.id + '-m' + s.mrev[e.id] + '-' + e.id;
    for (i = 0; i < 6; i++) {
      var on = sel.indexOf(i) >= 0;
      opts.push({ id: 'o' + i, text: (on ? '✓ ' : '') + q.opts[i], color: on ? 'green' : 'gray' });
    }
    opts.push({ id: 'done', text: L('Готово (', 'Done (') + sel.length + ')', color: 'purple' });
    return { type: 'choice', id: s.mview[e.id], header: this.header() + L(' · несколько верных', ' · several right'), score: P.scoreText(e),
             title: L('Отметь все верные', 'Tick all the right ones'), text: q.text, options: opts, timer: { seconds: left } };
  };
  D.multiOpen = function () {
    var self = this, s = this.s, i, secs = s.secs + 10;
    s.phase = 'answer';
    s.sel = {}; s.mrev = {}; s.mview = {}; s.multiSecs = secs;
    for (i = 0; i < 6; i++) { this.tiles[i].classList.remove('is-hidden'); this.tiles[i].classList.add('tv-anim-rise'); this.tiles[i].style.animationDelay = (i * 60) + 'ms'; }
    var list = this.active();
    for (i = 0; i < list.length; i++) { s.sel[list[i].id] = []; }
    this.setHints([]);
    this.showTimer(true);
    s.cd = null;
    this.toEach(function (e) { return self.multiView(e); });
    this.paintStrip();
    this.countdown(secs, function () { self.multiReveal(); });
  };
  D.ev_multi = function (e, ev) {
    var self = this, s = this.s;
    if (s.phase !== 'answer' || !s.mview || ev.view_id !== s.mview[e.id] || ev.type !== 'answer' || s.answers[e.id]) { return true; }
    var sel = s.sel[e.id] || (s.sel[e.id] = []);
    if (ev.value === 'done') {
      s.answers[e.id] = { value: sel.slice(0), ms: ev.ms || 0, at: ev.at };
      send(e.id, { type: 'message', header: this.header() + L(' · несколько верных', ' · several right'), score: P.scoreText(e), icon: '✓',
                   title: L('Ответ принят', 'Answer received'), text: L('Выбрано: ', 'Chosen: ') + sel.length + L('. Смотри на экран.', '. Watch the TV.') });
      TV.sfx('move');
      this.paintStrip();
      if (this.doneAll(s.answers)) { s.cd.stop(); this.after(500, function () { self.multiReveal(); }); }
      return true;
    }
    var k = /^o[0-5]$/.test(String(ev.value)) ? +String(ev.value).charAt(1) : -1;
    if (k < 0) { return true; }
    var at = sel.indexOf(k);
    if (at >= 0) { sel.splice(at, 1); } else { sel.push(k); }
    send(e.id, this.multiView(e));
    return true;
  };
  D.multiReveal = function () {
    var s = this.s, q = s.q, list = this.active(), i, e, sel, r, counts = [0, 0, 0, 0, 0, 0], best = 0;
    if (s.phase !== 'answer') { return; }
    if (s.cd) { s.cd.stop(); }
    s.phase = 'reveal';
    this.showTimer(false);
    s.result = {};
    for (i = 0; i < list.length; i++) {
      e = list[i];
      sel = s.answers[e.id] ? s.answers[e.id].value : (s.sel[e.id] || []);       /* time up: what was chosen counts */
      for (var k = 0; k < sel.length; k++) { counts[sel[k]]++; }
      r = Q.multiPoints(sel, q.right);
      s.result[e.id] = r;
      if (r.points) { s.gains[e.id] = r.points; e.score += r.points; best = Math.max(best, r.points); }
      if (r.exact) { e.right++; }
    }
    this.finishRound(false);
    for (i = 0; i < 6; i++) {
      var t = this.tiles[i], ok = q.right.indexOf(i) >= 0;
      t.classList.remove('tv-anim-rise');
      t.classList.add(ok ? 'is-good' : 'is-dim');
      TV.clear(t.votes);
      if (counts[i]) { el('b', 'qz-votes-n', String(counts[i]), t.votes); }
    }
    var names = [];
    for (i = 0; i < q.right.length; i++) { names.push(q.opts[q.right[i]]); }
    this.showExpl(L('Верные: ', 'Right: ') + names.join(', ') + '.');
    this.paintStrip(s.gains);
    TV.sfx(best ? 'good' : 'bad');
    this.toEach(function (p) {
      var x = s.result[p.id] || { good: 0, bad: 0, points: 0 };
      send(p.id, { type: 'message', header: L('Несколько верных', 'Several right'), score: P.scoreText(p),
                   state: x.exact ? 'good' : (x.points ? 'neutral' : 'bad'), icon: x.exact ? '✓' : (x.points ? '+' : '✕'),
                   title: x.exact ? L('Всё точно! +', 'All exact! +') + x.points : (x.points ? '+' + x.points + L(': верных ', ': right ') + x.good + (x.bad ? L(', лишних ', ', wrong ') + x.bad : '') : L('Мимо', 'Wrong')),
                   text: L('Верные: ', 'Right: ') + names.join(', ') });
      return null;
    });
    this.afterReveal();
  };

  /* ================================================================== «Буквы» */
  D.start_letters = function () {
    var self = this, s = this.s, q = s.q, i;
    var rnd = TV.rng('letters-' + q.id + '-' + s.id);
    s.phase = 'read';
    s.steps = Q.letterSteps(q.answer);
    s.shown = 0;
    s.openAt = TV.shuffle((function () { var a = []; for (var k = 0; k < q.answer.length; k++) { a.push(k); } return a; })(), rnd).slice(0, s.steps);
    s.tries = {};
    Q.decor('question');
    TV.clear(this.body);
    var panel = el('div', 'qz-q qz-letters', null, this.body);
    this.qTop(panel, this.eyebrow(), q.text, Math.min(72, Q.qSize(q.text)));
    el('span', 'qz-catchip-note', q.answer.length + ' ' + Q.plural(q.answer.length, L('буква', 'letter'), L('буквы', 'letters'), L('букв', 'letters')), panel.querySelector('.qz-catchip'));
    var row = el('div', 'qz-letter-row' + (q.answer.length > 10 ? ' is-long' : ''), null, panel);
    this.letterEls = [];
    for (i = 0; i < q.answer.length; i++) { this.letterEls.push(el('div', 'qz-letter tv-anim-rise', '', row)); this.letterEls[i].style.animationDelay = (i * 40) + 'ms'; }
    this.prizeEl = el('div', 'qz-letter-prize', L('Сейчас за ответ: ', 'Worth now: ') + Q.letterPoints(0, s.steps) + L(' очков', ' points'), panel);
    this.guesses = el('div', 'qz-order-res', null, panel);
    this.expl = el('div', 'qz-expl is-hidden', '', panel);
    this.setHints([['OK', L('начать', 'start')]]);
    this.paintStrip();
    this.wait(Math.max(2400, Q.readTime(q.text) - 1200), function () { self.lettersOpen(); });
  };
  D.lettersOpen = function () {
    var self = this, s = this.s, q = s.q, secs = s.secs + 20, every = secs * 0.8 / (s.steps + 1);
    s.phase = 'answer';
    s.view = s.id + '-l';
    this.setHints([]);
    this.showTimer(true);
    this.toEach(function (e) {
      return { type: 'text', id: s.view, header: self.header() + L(' · буквы', ' · letters'), score: P.scoreText(e), title: L('Буквы · ', 'Letters · ') + q.answer.length + ' ' + Q.plural(q.answer.length, L('буква', 'letter'), L('буквы', 'letters'), L('букв', 'letters')),
               text: q.text, placeholder: L('Ответ', 'Answer'), max: 30, button: L('Проверить', 'Check'), repeat: true, clear: true, timer: { seconds: secs } };
    });
    this.paintStrip();
    s.letterTimer = this.every(Math.round(every * 1000), function () {
      if (s.phase !== 'answer' || s.shown >= s.steps) { s.letterTimer.stop(); return; }
      var at = s.openAt[s.shown];
      s.shown++;
      self.letterEls[at].textContent = q.answer.charAt(at).toUpperCase();
      self.letterEls[at].classList.add('is-open', 'tv-anim-pop');
      self.prizeEl.textContent = L('Сейчас за ответ: ', 'Worth now: ') + Q.letterPoints(s.shown, s.steps) + L(' очков', ' points');
      TV.sfx('tick');
    });
    this.countdown(secs, function () { self.lettersReveal(); });
  };
  D.ev_letters = function (e, ev) {
    var self = this, s = this.s, q = s.q;
    if (s.phase !== 'answer' || ev.view_id !== s.view || ev.type !== 'submit' || s.answers[e.id]) { return true; }
    s.tries[e.id] = (s.tries[e.id] || 0) + 1;
    if (Q.fuzzy(ev.value, q.answer, q.alts)) {
      var g = Q.letterPoints(s.shown, s.steps);
      s.answers[e.id] = { ok: true, gain: g, ms: ev.ms || 0, at: ev.at, shown: s.shown };
      send(e.id, { type: 'message', header: this.header() + L(' · буквы', ' · letters'), score: P.scoreText(e), state: 'good',
                   title: L('Верно! +', 'Right! +') + g, text: L('Ответ засчитан. Ждём остальных.', 'Answer accepted. Waiting for the others.') });
      TV.sfx('good');
    } else if (s.tries[e.id] >= Q.LETTERS_TRIES) {
      s.answers[e.id] = { ok: false, gain: 0, at: ev.at };
      send(e.id, { type: 'message', header: this.header() + L(' · буквы', ' · letters'), score: P.scoreText(e), state: 'bad',
                   title: L('Попытки закончились', 'No tries left'), text: L('Ответ покажем на экране.', 'The answer will be shown on the TV.') });
    } else {
      upd(e.id, { text: q.text + L(' · не то. Попыток осталось: ', ' · not it. Tries left: ') + (Q.LETTERS_TRIES - s.tries[e.id]) });
      return true;
    }
    this.paintStrip();
    if (this.doneAll(s.answers)) { s.cd.stop(); this.after(500, function () { self.lettersReveal(); }); }
    return true;
  };
  D.lettersReveal = function () {
    var s = this.s, q = s.q, list = this.active(), rows = [], i, e, a;
    if (s.phase !== 'answer') { return; }
    if (s.cd) { s.cd.stop(); }
    if (s.letterTimer) { s.letterTimer.stop(); }
    s.phase = 'reveal';
    this.showTimer(false);
    for (i = 0; i < list.length; i++) {
      e = list[i]; a = s.answers[e.id];
      if (a && a.ok) {
        s.gains[e.id] = a.gain; e.score += a.gain; e.right++; e.streak++;
        rows.push({ e: e, a: a });
      } else { e.streak = 0; }
    }
    this.finishRound(false);
    for (i = 0; i < q.answer.length; i++) {
      var LE = this.letterEls[i];
      if (!LE.classList.contains('is-open')) { LE.textContent = q.answer.charAt(i).toUpperCase(); LE.classList.add('is-late'); }
      LE.classList.add('is-done');
    }
    this.prizeEl.textContent = L('Ответ: ', 'Answer: ') + q.answer;
    rows.sort(function (x, y) { return x.a.at - y.a.at; });
    TV.clear(this.guesses);
    for (i = 0; i < rows.length && i < 5; i++) {
      var g = el('div', 'qz-guess is-won tv-anim-rise', null, this.guesses);
      g.style.animationDelay = (i * 80) + 'ms';
      el('span', 'qz-guess-name', rows[i].e.name, g);
      el('span', 'qz-guess-val', rows[i].a.shown ? L('открыто ', 'opened ') + rows[i].a.shown : L('без подсказок', 'no letters opened'), g);
      el('span', 'qz-guess-gain', '+' + rows[i].a.gain, g);
    }
    if (!rows.length) { el('div', 'qz-guess qz-guess--none', L('Никто не угадал', 'Nobody got it'), this.guesses); }
    else if (rows.length > 5) { el('div', 'tv-small tv-dim', L('и ещё ', '+') + (rows.length - 5), this.guesses); }
    this.paintStrip(s.gains);
    TV.sfx(rows.length ? 'good' : 'bad');
    this.toEach(function (p) {
      var x = s.answers[p.id];
      if (x && x.ok) { return null; }
      return { type: 'message', header: L('Буквы', 'Letters'), score: P.scoreText(p), state: 'bad', title: x ? L('Не угадал', 'Not this time') : L('Время вышло', 'Time is up'), text: L('Ответ: ', 'Answer: ') + q.answer };
    });
    this.afterReveal(500);
  };
})();
