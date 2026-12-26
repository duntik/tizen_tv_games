/* «Брехня» — what the TV shows during a game with phones: one screen ('play') redrawn per phase
   (pick → write → vote → reveal → scores), and the final front page ('final'). */
(function () {
  'use strict';
  var B = Brek;
  var el = TV.el;
  var P = B.party;

  function G() { return P.state(); }
  var TIPS = [
    L('Лучшая брехня звучит скучно. Сенсация в ней уже есть — в самом вопросе.', 'The best fib sounds boring. The question is already the shocking part.'),
    L('Подстройся под грамматику пропуска: «кошки» вместо «кошка» выдаст тебя.', 'Fit the grammar of the blank: “a” where it needs “an” gives you away.'),
    L('Не пиши смешное, если хочешь очков. Пиши смешное, если хочешь лайков.', 'Don\'t be funny if you want points. Be funny if you want likes.'),
    L('Цифры убеждают. «Сорок два» звучит честнее, чем «много».', 'Numbers convince. “Forty-two” sounds more honest than “lots”.'),
    L('Угадай, что напишут другие, и соври рядом с правдой.', 'Guess what the others will write, and lie close to the truth.'),
    L('Короткая ложь выглядит как правда. Длинная — как оправдание.', 'A short lie looks like the truth. A long one looks like an excuse.')
  ];
  function roundChip(Q) {
    return Q.round === 3 ? L('Финал · очки ×3', 'Final · points ×3') : (Q.round === 2 ? L('Раунд 2 · очки ×2', 'Round 2 · points ×2') : L('Раунд 1', 'Round 1'));
  }
  function letterBadge(i, parent) {
    var b = el('span', 'bn-letter', P.LETTERS.charAt(i), parent);
    b.style.background = Party.colors[P.PALETTE[i % P.PALETTE.length]];
    return b;
  }
  function names(ids, parent, cls) {
    var box = el('div', 'bn-names ' + (cls || ''), null, parent);
    for (var i = 0; i < ids.length; i++) {
      var c = el('span', 'bn-name tv-anim-pop', null, box);
      el('i', '', P.name(ids[i]).charAt(0).toUpperCase(), c);
      c.appendChild(document.createTextNode(P.name(ids[i])));
    }
    return box;
  }

  TV.screen('play', {
    render: function (root) {
      root.classList.add('bn-play-screen');
      this.root = root;
      this.ui = TV.layout(root, { sub: '', hints: [['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('пауза', 'pause')]] });
      this.qChip = el('div', 'tv-chip bn-qchip', '', this.ui.right);
      this.rChip = el('div', 'tv-chip tv-chip--accent bn-rchip', '', this.ui.right);
      this.hubChip = el('div', 'tv-chip bn-hubchip is-down', '', this.ui.right);
      this.hubChip.hidden = true;
      this.phase = null;
    },
    onShow: function () {
      var self = this, g = G();
      if (!g || !g.started) { TV.after(0, function () { TV.back(); }); return; }
      P.listen(this);
      B.mode = g.fest ? 'fest' : 'normal';
      B.decor('game');
      if (g.phase === 'final') { TV.after(0, function () { TV.replace('final'); }); return; }
      if (g.paused) { P.flow.resume(); }
      this.phase = null;
      this.draw();
      this.status(P.hubStatus());
      TV.every(250, function () { self.tick(); });
    },
    onHide: function () { P.unlisten(this); },
    /* ---- listener callbacks from play.js */
    paint: function () { this.draw(); },
    ready: function () { this.draw(); },
    players: function () { this.paintStatus(); },
    'status-q': function () { this.paintStatus(); },
    final: function () { TV.replace('final'); },
    lost: function () { TV.toast(L('Комната пропала — игроки должны войти заново', 'The room is gone — players have to join again'), 4000); TV.back(); },
    truth: function (id) {
      TV.toast(P.name(id) + L(' чуть не выдал правду! Пусть соврёт ещё раз', ' nearly gave away the truth! Time for another lie'), 2600);
    },
    status: function (s) {
      this.hubChip.hidden = s === 'connected';
      this.hubChip.textContent = s === 'offline' ? L('Хаб не отвечает', 'The hub isn\'t responding') : L('Связь с хабом…', 'Connecting to the hub…');
    },
    hints: function () {
      var ph = G().phase;
      if (ph === 'reveal') { return [['OK', L('дальше', 'next')], [L('Назад', 'Back'), L('пауза', 'pause')]]; }
      if (ph === 'scores') { return [['▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('пауза', 'pause')]]; }
      return [['OK', ph === 'pick' ? L('выбрать за игрока', 'pick for the player') : L('не ждать остальных', 'don\'t wait for the rest')], [L('Назад', 'Back'), L('пауза', 'pause')]];
    },
    /* ---- drawing */
    draw: function () {
      var g = G(), Q = g.Q;
      if (!Q) { return; }
      var changed = this.phase !== g.phase;
      this.phase = g.phase;
      this.qChip.textContent = L('Вопрос ', 'Question ') + Q.n + L(' из ', ' of ') + g.plan.length;
      this.rChip.textContent = roundChip(Q);
      TV.hints(this.hints(), this.root);
      var body = this.ui.body;
      TV.clear(body);
      body.className = 'tv-body bn-phase bn-phase--' + g.phase;
      this.timerEl = null;
      this.statusBox = null;
      if (g.phase === 'pick') { this.drawPick(body, g, Q); }
      else if (g.phase === 'write') { this.drawWrite(body, g, Q); }
      else if (g.phase === 'vote') { this.drawVote(body, g, Q); }
      else if (g.phase === 'reveal') { this.drawReveal(body, g, Q, changed); }
      else if (g.phase === 'scores') { this.drawScores(body, g, Q); }
      this.tick();
    },
    timer: function (parent) {
      var t = el('div', 'bn-timer', null, parent);
      this.timerEl = el('div', 'bn-timer-n', '', t);
      el('div', 'bn-timer-l', L('секунд', 'seconds'), t);
      return t;
    },
    hurryBtn: function (parent, label) {
      var b = TV.button(label, function () { P.flow.hurry(); }, 'bn-hurry', { id: 'hurry', autofocus: true });
      parent.appendChild(b);
      TV.focus(b, true);
      return b;
    },
    tick: function () {
      var g = G();
      if (!g || !g.Q || !this.timerEl) { return; }
      var left = Math.max(0, Math.ceil((g.Q.endsAt - Date.now()) / 1000));
      if (g.paused) { left = Math.ceil((g.Q.left || 0) / 1000); }
      var s = String(left);
      if (this.timerEl.textContent !== s) {
        this.timerEl.textContent = s;
        this.timerEl.parentNode.classList.toggle('is-urgent', left <= 10);
        if (left <= 5 && left > 0) { TV.sfx('tick'); }
      }
    },
    drawPick: function (body, g, Q) {
      var wrap = el('div', 'bn-pick', null, body);
      var main = el('div', 'bn-pick-main', null, wrap);
      var first = g.qi === 0 || g.plan[g.qi - 1].round !== Q.round;
      el('div', 'bn-banner tv-anim-pop', first ? (Q.round === 3 ? L('Финальная брехня: очки ×3!', 'Final fib: points ×3!') : (Q.round === 2 ? L('Раунд 2: все очки ×2!', 'Round 2: all points ×2!') : L('Раунд 1: разминка', 'Round 1: warm-up'))) : L('Вопрос ', 'Question ') + Q.n, main);
      var who = el('div', 'bn-pick-who', null, main);
      el('b', '', P.name(Q.chooser), who);
      who.appendChild(document.createTextNode(L(' выбирает рубрику на телефоне', ' is picking a topic on their phone')));
      var cards = el('div', 'bn-pick-cards tv-stagger', null, main);
      for (var i = 0; i < Q.offer.length; i++) {
        var c = el('div', 'bn-paper bn-pick-card tv-anim-rise', null, cards);
        el('div', 'bn-kicker', L('Рубрика', 'Topic'), c);
        el('div', 'bn-pick-cat', B.catName[Q.offer[i]], c);
      }
      var side = el('div', 'bn-side', null, wrap);
      this.timer(side);
      this.hurryBtn(side, L('Выбрать за игрока', 'Pick for the player'));
    },
    headlinePaper: function (parent, Q, cls, fill) {
      var it = B.byId[Q.item];
      var paper = el('div', 'bn-paper bn-qpaper ' + (cls || ''), null, parent);
      var kick = el('div', 'bn-kicker-row', null, paper);
      el('span', 'bn-kicker', Q.round === 3 ? L('Финальная сенсация', 'Final scoop') : L('Сенсация', 'Scoop'), kick);
      el('span', 'bn-rubric', B.catName[it.cat] || '', kick);
      if (Q.mult > 1) { el('span', 'bn-mult', '×' + Q.mult, kick); }
      B.headline(it.q, paper, it.q.length > 100 ? 'is-long' : (it.q.length > 70 ? 'is-mid' : ''), fill);
      return paper;
    },
    drawWrite: function (body, g, Q) {
      var it = B.byId[Q.item];
      var wrap = el('div', 'bn-write', null, body);
      var main = el('div', 'bn-write-main', null, wrap);
      this.headlinePaper(main, Q, 'tv-anim-rise');
      el('div', 'bn-instr', L('Пиши на телефоне убедительную брехню. Случайно написал правду — телефон попросит соврать ещё раз.', 'Write a convincing fib on your phone. Typed the truth by accident? The phone asks you to lie again.'), main);
      this.statusBox = el('div', 'bn-status' + (Q.roster.length > 5 ? ' bn-status--inline' : ''), null, main);
      var tip = el('div', 'bn-tip', null, main);
      el('span', 'bn-tip-k', L('Совет редакции', 'Tip from the editors'), tip);
      el('span', 'bn-tip-t', TIPS[(Q.n + Q.item.charCodeAt(3)) % TIPS.length], tip);
      var side = el('div', 'bn-side', null, wrap);
      this.timer(side);
      this.hurryBtn(side, L('Не ждать', 'Don\'t wait'));
      this.paintStatus();
    },
    drawVote: function (body, g, Q) {
      var wrap = el('div', 'bn-vote', null, body);
      var top = el('div', 'bn-vote-top', null, wrap);
      this.headlinePaper(top, Q, 'bn-qpaper--small');
      var side = el('div', 'bn-side bn-side--row', null, top);
      this.timer(side);
      this.hurryBtn(side, L('Не ждать', 'Don\'t wait'));
      var n = Q.options.length;
      var grid = el('div', 'bn-opts tv-stagger bn-opts--' + (n <= 4 ? 'n4' : (n <= 6 ? 'n6' : 'n9')), null, wrap);
      for (var i = 0; i < n; i++) {
        var c = el('div', 'bn-clip tv-anim-rise', null, grid);
        letterBadge(i, c);
        el('span', 'bn-clip-text', Q.options[i].text, c);
      }
      var foot = el('div', 'bn-vote-foot', null, wrap);
      el('div', 'bn-instr', L('Где правда? Голосуй на телефоне. Свою брехню выбрать нельзя.', 'Where\'s the truth? Vote on your phone. You can\'t pick your own fib.'), foot);
      this.statusBox = el('div', 'bn-status bn-status--inline', null, foot);
      this.paintStatus();
    },
    paintStatus: function () {
      var g = G(), Q = g && g.Q;
      if (!this.statusBox || !Q) { return; }
      var box = this.statusBox;
      TV.clear(box);
      for (var i = 0; i < Q.roster.length; i++) {
        var id = Q.roster[i];
        if (!g.players[id] || g.players[id].gone) { continue; }
        var done = g.phase === 'write' ? !!Q.lies[id] : !!Q.votes[id];
        var c = el('div', 'bn-rep' + (done ? ' is-done' : '') + (P.online(id) ? '' : ' is-off'), null, box);
        el('i', 'bn-rep-ava', g.players[id].name.charAt(0).toUpperCase(), c);
        el('span', 'bn-rep-name', g.players[id].name, c);
        el('span', 'bn-rep-mark', done ? '✓' : (P.online(id) ? '…' : L('нет связи', 'offline')), c);
      }
    },
    /* ---- the reveal: one answer at a time, the truth last, then who wrote what */
    drawReveal: function (body, g, Q, fresh) {
      var self = this;
      this.revealBody = el('div', 'bn-reveal', null, body);
      var next = TV.button(L('Дальше', 'Next'), function () { self.advance(); }, 'bn-next', { id: 'next', autofocus: true });
      this.revealBtn = next;
      if (fresh || this.rvStage === undefined) { this.rvStage = 0; }
      this.showStep();
    },
    steps: function () { var Q = G().Q; return Q.order.length + (this.hasSummary() ? 1 : 0); },
    hasSummary: function () {
      var Q = G().Q;
      for (var i = 0; i < Q.options.length; i++) { if (!Q.options[i].truth && (Q.order.indexOf(Q.options[i].oid) < 0)) { return true; } }
      return Q.options.length > 0;
    },
    showStep: function () {
      var self = this, g = G(), Q = g.Q, k = Q.step, box = this.revealBody;
      TV.clear(box);
      if (k >= Q.order.length) { this.drawSummary(box, g, Q); }
      else { this.drawCard(box, g, Q, B.optByOid(Q.options, Q.order[k])); }
      var row = el('div', 'bn-reveal-row', null, box);
      row.appendChild(this.revealBtn);
      TV.focus(this.revealBtn, true);
      this.revealBtn.textContent = k >= this.steps() - 1 ? L('К рейтингу', 'To the rankings') : L('Дальше', 'Next');
      /* automatic pacing; OK skips ahead */
      if (this.rvTimer) { this.rvTimer.stop(); }
      var o = k < Q.order.length ? B.optByOid(Q.options, Q.order[k]) : null;
      if (o && this.rvStage === 0) {
        this.rvTimer = TV.after(o.truth ? 1300 : 1600, function () { self.rvStage = 1; self.stamp(); self.rvTimer = TV.after(o.truth ? 6500 : 3000, function () { self.advance(); }); });
      } else {
        this.rvTimer = TV.after(o ? (o.truth ? 6500 : 3000) : 6000, function () { self.advance(); });
      }
    },
    advance: function () {
      var g = G(), Q = g.Q;
      if (g.phase !== 'reveal') { return; }
      var o = Q.step < Q.order.length ? B.optByOid(Q.options, Q.order[Q.step]) : null;
      if (o && this.rvStage === 0) { this.rvStage = 1; this.stamp(); if (this.rvTimer) { this.rvTimer.stop(); } var self = this; this.rvTimer = TV.after(o.truth ? 6500 : 3000, function () { self.advance(); }); return; }
      if (Q.step >= this.steps() - 1) { if (this.rvTimer) { this.rvTimer.stop(); } P.flow.afterReveal(); return; }
      Q.step++;
      this.rvStage = 0;
      TV.store.set('party', g);
      this.showStep();
    },
    drawCard: function (box, g, Q, o) {
      var i = Q.options.indexOf(o), r = Q.result, pick = r.pickers[o.oid] || [];
      var it = B.byId[Q.item];
      var wrap = el('div', 'bn-rv', null, box);
      var left = el('div', 'bn-rv-left', null, wrap);
      var small = el('div', 'bn-rv-q', null, left);
      B.headline(it.q, small, 'bn-headline--small');
      var card = el('div', 'bn-paper bn-rv-card tv-anim-pop' + (o.truth ? ' is-truth' : ''), null, left);
      letterBadge(i, card);
      el('div', 'bn-rv-text', o.text, card);
      this.stampEl = B.stamp(o.truth ? L('Правда!', 'True!') : L('Брехня!', 'Baloney!'), o.truth ? 'bn-stamp--truth' : 'bn-stamp--lie', card);
      this.stampEl.hidden = this.rvStage === 0;
      var right = el('div', 'bn-rv-right', null, wrap);
      if (o.truth) {
        el('div', 'bn-rv-label', pick.length ? L('Нашли правду', 'Found the truth') : L('Правду не нашёл никто', 'Nobody found the truth'), right);
        if (pick.length) { names(pick, right); el('div', 'bn-rv-points', '+' + B.fmt(B.POINTS.truth * Q.mult) + L(' каждому', ' each'), right); }
        this.after = el('div', 'bn-rv-why', null, right);
        el('b', '', L('А вот почему. ', 'Here\'s why. '), this.after);
        this.after.appendChild(document.createTextNode(it.why));
        el('div', 'bn-src', it.src, this.after);
      } else {
        el('div', 'bn-rv-label', L('Купились', 'Fooled'), right);
        names(pick, right);
        this.after = el('div', 'bn-rv-author', null, right);
        el('div', 'bn-rv-label', L('Автор брехни', 'Fib by'), this.after);
        el('div', 'bn-rv-who', o.by ? P.name(o.by) : L('Редакция', 'The Editors'), this.after);
        el('div', 'bn-rv-points', o.by ? '+' + B.fmt(B.POINTS.fool * Q.mult * pick.length) + L(' за ', ' for ') + pick.length + ' ' + B.plural(pick.length, L('жертву', 'victim'), L('жертвы', 'victims'), L('жертв', 'victims')) :
          L('Ложь редакции — очков никому', 'The editors\' lie — no points for anyone'), this.after);
        var lk = r.likes[o.oid] || 0;
        if (lk && o.by) { el('div', 'bn-rv-likes', '♥ ' + lk + ' ' + B.plural(lk, L('лайк', 'like'), L('лайка', 'likes'), L('лайков', 'likes')) + ' · +' + lk * B.POINTS.like, this.after); }
      }
      this.after.hidden = this.rvStage === 0;
    },
    stamp: function () {
      if (this.stampEl) { this.stampEl.hidden = false; this.stampEl.classList.add('is-in'); }
      if (this.after) { this.after.hidden = false; this.after.classList.add('tv-anim-rise'); }
      var g = G(), Q = g.Q, o = B.optByOid(Q.options, Q.order[Q.step]);
      TV.sfx(o && o.truth ? 'win' : 'bad');
    },
    drawSummary: function (box, g, Q) {
      var r = Q.result;
      el('div', 'bn-sum-title', L('Кто что наврал', 'Who wrote what'), box);
      var grid = el('div', 'bn-sum tv-stagger bn-opts--' + (Q.options.length <= 4 ? 'n4' : (Q.options.length <= 6 ? 'n6' : 'n9')), null, box);
      for (var i = 0; i < Q.options.length; i++) {
        var o = Q.options[i], c = el('div', 'bn-sum-item tv-anim-rise' + (o.truth ? ' is-truth' : ''), null, grid);
        letterBadge(i, c);
        var t = el('div', 'bn-sum-text', null, c);
        el('div', 'bn-sum-answer', o.text, t);
        var who = o.truth ? L('Правда', 'Truth') : (o.by ? P.name(o.by) : L('Редакция', 'The Editors'));
        var n = (r.pickers[o.oid] || []).length, lk = r.likes[o.oid] || 0;
        el('div', 'bn-sum-who', who + ' · ' + (n ? n + ' ' + B.plural(n, L('голос', 'vote'), L('голоса', 'votes'), L('голосов', 'votes')) : L('без голосов', 'no votes')) + (lk ? ' · ♥ ' + lk : ''), t);
      }
      this.stampEl = null; this.after = null;
    },
    /* ---- scores after a question */
    drawScores: function (body, g, Q) {
      var self = this, r = Q.result, list = P.standings(), i;
      var wrap = el('div', 'bn-scores', null, body);
      var main = el('div', 'bn-scores-main', null, wrap);
      el('div', 'bn-scores-title', L('Рейтинг брехунов', 'Fibber rankings'), main);
      var rows = el('div', 'bn-rows tv-stagger' + (list.length > 6 ? ' is-many' : ''), null, main);
      var maxScore = Math.max(1, list.length ? list[0].score : 1);
      for (i = 0; i < Math.min(list.length, 10); i++) {
        var e = list[i], gain = r.gains[e.id] || 0;
        var row = el('div', 'bn-row tv-anim-rise' + (i === 0 ? ' is-first' : ''), null, rows);
        el('span', 'bn-row-place', String(i + 1), row);
        el('span', 'bn-row-name', e.name, row);
        var bar = el('span', 'bn-row-bar', null, row);
        var fill = el('i', '', null, bar);
        fill.style.transform = 'scaleX(' + Math.max(0.02, e.score / maxScore).toFixed(3) + ')';
        el('span', 'bn-row-gain' + (gain ? '' : ' is-zero'), gain ? '+' + B.fmt(gain) : '—', row);
        el('span', 'bn-row-score', B.fmt(e.score), row);
      }
      var side = el('div', 'bn-scores-side', null, wrap);
      /* the lie of the question: fooled the most */
      var best = null, bestN = 0;
      for (i = 0; i < Q.options.length; i++) {
        var o = Q.options[i], n = (r.pickers[o.oid] || []).length;
        if (!o.truth && o.by && n > bestN) { best = o; bestN = n; }
      }
      var it = B.byId[Q.item];
      var paper = el('div', 'bn-paper bn-scores-paper', null, side);
      el('div', 'bn-kicker', best ? L('Брехня вопроса', 'Fib of the question') : L('Правда вопроса', 'The truth'), paper);
      if (best) {
        el('div', 'bn-scores-lie', best.text, paper);
        el('div', 'bn-scores-by', P.name(best.by) + ' · ' + bestN + ' ' + B.plural(bestN, L('жертва', 'victim'), L('жертвы', 'victims'), L('жертв', 'victims')), paper);
      }
      B.headline(it.q, paper, 'bn-headline--small', B.display(it.a));
      var btns = el('div', 'bn-scores-btns', null, side);
      var last = g.qi >= g.plan.length - 1, nextRound = !last && g.plan[g.qi + 1].round !== Q.round;
      var label = last ? L('Итоги игры', 'Final results') : (nextRound ? (g.plan[g.qi + 1].round === 3 ? L('Финал! Очки ×3', 'Final! Points ×3') : L('Раунд 2: очки ×2', 'Round 2: points ×2')) : L('Следующий вопрос', 'Next question'));
      btns.appendChild(TV.button(label, function () { P.flow.nextQuestion(); }, 'tv-btn--primary', { id: 'next', autofocus: true }));
      /* 1.0.1: the same button on the phones; a majority moves on */
      var nv = P.vote({ key: 'sc' + g.qi, text: label, onPass: function () { if (G().phase === 'scores') { P.flow.nextQuestion(); } } });
      if (nv) { el('div', 'bn-vote', [nv.badge()], btns); }
      if (!last) {
        btns.appendChild(TV.button(L('Закончить игру', 'End game'), function () {
          TV.dialog({ title: L('Закончить игру?', 'End the game?'), text: L('Сразу покажем итоги по текущему счёту.', 'We\'ll show the results with the current score.'), buttons: [
            { label: L('Играть дальше', 'Keep playing'), primary: true }, { label: L('Закончить', 'End'), onPick: function () { P.flow.finish(); } }] });
        }, '', { id: 'end' }));
      }
      TV.focus('[data-id="next"]', true);
      return self;
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        var g = G();
        TV.dialog({ title: L('Пауза', 'Pause'), text: L('Телефоны ждут. Можно выйти в меню — игра сохранится, а продолжить можно с главного экрана.', 'The phones are waiting. You can go to the menu — the game is saved and continues from the home screen.'), buttons: [
          { label: L('Продолжить', 'Continue'), primary: true },
          { label: L('Пауза и меню', 'Pause and menu'), onPick: function () { P.flow.pause(); TV.home(); } },
          { label: L('Закончить игру', 'End game'), onPick: function () { P.flow.finish(); } }
        ] });
        return !!g;
      }
      return false;
    }
  });

  /* ===================================================================== final */
  var AWARDS = [
    ['fooled', L('Мастер брехни', 'Master Fibber'), L('поверили', 'believed'), (LANG === 'en' ? ['time', 'times', 'times'] : ['раз', 'раза', 'раз'])],
    ['found', L('Детектор правды', 'Truth Detector'), L('правда найдена', 'truth found'), (LANG === 'en' ? ['time', 'times', 'times'] : ['раз', 'раза', 'раз'])],
    ['likes', L('Любимец публики', 'Crowd Favourite'), L('лайков:', 'likes:'), ['', '', '']]
  ];
  TV.screen('final', {
    render: function (root) {
      var g = G(), list = P.standings(), i;
      root.classList.add('bn-final-screen');
      var ui = TV.layout(root, { sub: g.fest ? L('Новогодний выпуск · итоги', 'Christmas issue · results') : L('Итоги', 'Results'), hints: [['◀ ▶', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bn-final', null, ui.body);
      var front = el('div', 'bn-paper bn-front tv-anim-pop', null, wrap);
      var strip = el('div', 'bn-mast-strip', null, front);
      el('span', '', L('Экстренный выпуск', 'Special edition'), strip);
      el('span', '', L('№ ', 'No. ') + B.issueNo() + ' · ' + B.dateLine(), strip);
      var top = list[0];
      el('div', 'bn-front-kicker', L('Сенсация вечера', 'Scoop of the night'), front);
      el('div', 'bn-front-head', top ? L('Главный брехун — ', 'Chief Fibber — ') + top.name + '!' : L('Брехунов не нашлось', 'No fibbers found'), front);
      var pod = el('div', 'bn-podium', null, front);
      var orderIdx = [1, 0, 2];
      for (i = 0; i < orderIdx.length; i++) {
        var e = list[orderIdx[i]];
        if (!e) { continue; }
        var col = el('div', 'bn-pod bn-pod--' + (orderIdx[i] + 1), null, pod);
        el('div', 'bn-pod-ava', e.name.charAt(0).toUpperCase(), col);
        el('div', 'bn-pod-name', e.name, col);
        el('div', 'bn-pod-score', B.fmt(e.score), col);
        el('div', 'bn-pod-step', String(orderIdx[i] + 1), col);
      }
      var side = el('div', 'bn-final-side', null, wrap);
      el('div', 'bn-side-kicker', L('Награды редакции', 'Newsroom awards'), side);
      var aw = el('div', 'bn-awards tv-stagger', null, side);
      for (i = 0; i < AWARDS.length; i++) {
        var a = AWARDS[i], best = null;
        for (var k = 0; k < list.length; k++) { if (list[k][a[0]] > 0 && (!best || list[k][a[0]] > best[a[0]])) { best = list[k]; } }
        var c = el('div', 'bn-award tv-anim-rise', null, aw);
        el('div', 'bn-award-t', a[1], c);
        el('div', 'bn-award-n', best ? (best.name + ' — ' + a[2] + ' ' + best[a[0]] + ' ' + B.plural(best[a[0]], a[3][0], a[3][1], a[3][2])).replace(/\s+$/, '') : L('никто не отличился', 'nobody stood out'), c);
      }
      if (list.length > 3) {
        var rest = el('div', 'bn-final-rest', null, side);
        for (i = 3; i < list.length; i++) { el('span', '', (i + 1) + '. ' + list[i].name + ' · ' + B.fmt(list[i].score), rest); }
      }
      var row = el('div', 'tv-row bn-final-btns', null, side);
      function again() { P.unvote(); TV.home(); TV.go('lobby'); }
      function menu() { P.unvote(); TV.home(); }
      row.appendChild(TV.button(L('Ещё партия', 'Play again'), again, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('В меню', 'Menu'), menu, '', { id: 'menu' }));
      /* 1.0.1: both choices on the phones too; the first to get a majority wins */
      var nv = P.vote({ key: 'final', options: [{ id: 'again', text: L('Ещё партия', 'Play again') }, { id: 'menu', text: L('В меню', 'Menu') }],
        onPass: function (id) { if (TV.current().name === 'final') { if (id === 'menu') { menu(); } else { again(); } } } });
      if (nv) { side.insertBefore(el('div', 'bn-vote', [nv.badge()]), row); }
      TV.sfx('win');
    },
    onShow: function () { B.decor('game'); },
    onHide: function () { P.unvote('final'); },
    onKey: function (key) { if (key === TV.KEY.BACK) { TV.home(); return true; } return false; }
  });
})();
