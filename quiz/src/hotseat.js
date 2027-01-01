/* «Квиз» — remote-only modes: hot-seat for 1–4 players or teams, and the daily ten. */
(function () {
  'use strict';
  var Q = Quiz, L = Quiz.L;
  var el = TV.el;

  var PER = [4, 6, 8, 10];
  var DAILY_N = 10;
  var DAILY_SECS = 20;
  var SEATS = [
    { name: L('Красные', 'Red'), color: 'red' }, { name: L('Синие', 'Blue'), color: 'blue' },
    { name: L('Жёлтые', 'Yellow'), color: 'yellow' }, { name: L('Зелёные', 'Green'), color: 'green' }
  ];

  /* ------------------------------------------------------------------ setup */
  TV.screen('hsetup', {
    render: function (root) {
      Q.studio(root, 'menu');
      var self = this;
      var fest = Q.mode === 'fest';
      var ui = TV.layout(root, { sub: fest ? L('Новогодний квиз', 'Christmas quiz') : L('С одним пультом', 'One remote'), hints: [['▲ ▼', L('выбор', 'move')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'qz-hsetup', null, ui.body);
      var left = el('div', 'qz-hsetup-left', null, wrap);
      el('div', 'tv-eyebrow', L('Без телефонов', 'Without phones'), left);
      el('h1', 'tv-h1 tv-mt-1', L('Пульт по кругу', 'Pass the remote'), left);
      el('p', 'tv-lead tv-mt-2', fest ? L('Игроки или команды отвечают по очереди и передают пульт. Вопросы про Новый год, Рождество и зиму — попроще.', 'Players or teams take turns and pass the remote. Questions about Christmas, New Year and winter — the easier kind.')
        : L('Игроки или команды отвечают по очереди и передают пульт. Вопросы те же, что и в игре с телефонами.', 'Players or teams take turns and pass the remote. The same questions as in the phone game.'), left);
      this.seats = el('div', 'qz-seats tv-mt-3', null, left);

      var list = el('div', 'qz-hsetup-list', null, wrap);
      this.oPlayers = Q.optionRow(L('Игроков или команд', 'Players or teams'), '', function () { Q.cfg.hsPlayers = Q.cfg.hsPlayers % 4 + 1; Q.saveCfg(); self.paint(); }, 'players');
      this.oPer = Q.optionRow(L('Вопросов каждому', 'Questions each'), '', function () { Q.cfg.hsLen = Q.cycle(PER, Q.cfg.hsLen); Q.saveCfg(); self.paint(); }, 'per');
      this.oCats = Q.optionRow(L('Темы', 'Topics'), '', function () { TV.go('cats'); }, 'cats');
      this.oDiff = Q.optionRow(L('Сложность', 'Difficulty'), '', function () { Q.cfg.diff = Q.cycle(Q.DIFFS, Q.cfg.diff, 'id'); Q.saveCfg(); self.paint(); }, 'diff');
      this.oSecs = Q.optionRow(L('Время на ответ', 'Time to answer'), '', function () { Q.cfg.secs = Q.cycle(Q.SECS, Q.cfg.secs); Q.saveCfg(); self.paint(); }, 'secs');
      list.appendChild(this.oPlayers); list.appendChild(this.oPer); list.appendChild(this.oCats);
      list.appendChild(this.oDiff); list.appendChild(this.oSecs);
      var start = TV.button(L('Начать игру', 'Start the game'), function () {
        TV.go('hgame', { players: Q.cfg.hsPlayers, per: Q.cfg.hsLen });
      }, 'tv-btn--primary tv-btn--wide qz-hstart', { autofocus: true, id: 'start' });
      list.appendChild(start);
      this.paint();
    },
    onShow: function () { Q.decor('game'); this.paint(); },
    paint: function () {
      var n = Q.cfg.hsPlayers;
      this.oPlayers.note.textContent = n === 1 ? L('один игрок', 'one player') : String(n);
      this.oPer.note.textContent = String(Q.cfg.hsLen);
      this.oCats.note.textContent = Q.catsLabel(Q.cfg.cats);
      this.oDiff.note.textContent = Q.byId(Q.DIFFS, Q.cfg.diff).name;
      this.oSecs.note.textContent = Q.cfg.secs + L(' секунд', ' seconds');
      TV.clear(this.seats);
      for (var i = 0; i < 4; i++) {
        var s = el('div', 'qz-seat' + (i < n ? '' : ' is-dim'), null, this.seats);
        var dot = el('i', '', null, s);
        dot.style.background = Q.color(SEATS[i].color);
        el('span', '', n === 1 ? (i === 0 ? L('Ты', 'You') : '—') : SEATS[i].name, s);
      }
    }
  });

  /* ------------------------------------------------------------------- game */
  TV.screen('hgame', {
    render: function (root, params) {
      var i;
      var daily = !!params.daily;
      var n = daily ? 1 : Math.max(1, Math.min(4, params.players || 1));
      var per = daily ? DAILY_N : (params.per || 6);
      var rnd = daily ? TV.rng('quiz-daily-' + TV.dayNumber()) : Math.random;
      var raw = daily
        ? Q.pick('choice', per, { rnd: rnd, bundledOnly: true, track: false, noFest: true })
        : Q.pick('choice', n * per, { cats: Q.cfg.cats, diff: Q.cfg.diff });
      var st = this.st = { daily: daily, n: n, total: raw.length, i: 0, qs: [], players: [], locked: true,
                           secs: daily ? DAILY_SECS : Q.cfg.secs, timer: null, results: [] };
      for (i = 0; i < raw.length; i++) { st.qs.push(Q.prepare(raw[i], rnd)); }
      for (i = 0; i < n; i++) { st.players.push({ name: n === 1 ? L('Ты', 'You') : SEATS[i].name, color: Q.color(SEATS[i].color), score: 0, streak: 0, right: 0, best: 0 }); }

      root.classList.add('qz-show');
      Q.studio(root, 'show');
      Q._hot = this;
      this.ui = TV.layout(root, { sub: daily ? L('Вопросы дня · выпуск ', 'Daily ten · edition ') + (TV.dayNumber() + 1) : (Q.mode === 'fest' ? L('Новогодний квиз', 'Christmas quiz') : L('С одним пультом', 'One remote')), hints: [[L('Назад', 'Back'), L('меню', 'menu')]] });
      this.chips = [];
      for (i = 0; i < n; i++) {
        var c = el('div', 'tv-chip qz-seatchip', null, this.ui.right);
        if (n > 1) { var dot = el('i', '', null, c); dot.style.background = st.players[i].color; }
        c.appendChild(document.createTextNode(n === 1 ? L('Счёт', 'Score') : st.players[i].name));
        c.val = el('b', '', '0', c);
        this.chips.push(c);
      }
      this.body = this.ui.body;
      if (!st.total) { TV.after(0, function () { TV.toast(L('Не нашлось вопросов', 'No questions found')); TV.back(); }); return; }
      if (n > 1) { this.handover(); } else { this.ask(); }
    },

    setHints: function (list) {
      var fresh = TV.hints(list.concat([[L('Назад', 'Back'), L('меню', 'menu')]]));
      this.ui.hints.parentNode.replaceChild(fresh, this.ui.hints);
      this.ui.hints = fresh;
    },
    paintChips: function () {
      var st = this.st, turn = st.i % st.n;
      for (var i = 0; i < this.chips.length; i++) {
        this.chips[i].val.textContent = Q.fmt(st.players[i].score);
        this.chips[i].classList.toggle('tv-chip--accent', i === turn && st.n > 1);
      }
    },

    /* pass the remote: the question stays hidden until the next player is ready */
    handover: function () {
      var self = this, st = this.st, p = st.players[st.i % st.n];
      st.locked = true;
      st.phase = 'handover';
      Q.decor('game');
      this.paintChips();
      TV.clear(this.body);
      var box = el('div', 'qz-intro tv-anim-rise', null, this.body);
      el('div', 'tv-eyebrow', L('Вопрос ', 'Question ') + (st.i + 1) + L(' из ', ' of ') + st.total + ' · ' + Q.catName(st.qs[st.i].cat), box);
      var t = el('div', 'qz-intro-title', L('Отвечают ', 'Answering: ') + p.name, box);
      t.style.color = p.color;
      el('div', 'qz-intro-cat', L('Передайте пульт и нажмите OK', 'Pass the remote and press OK'), box);
      var row = el('div', 'tv-row tv-row--center tv-mt-3', null, box);
      row.appendChild(TV.button(L('Готовы', 'Ready'), function () { self.ask(); }, 'tv-btn--primary tv-btn--big', { autofocus: true, id: 'ready' }));
      TV.focus('[data-id="ready"]', true);
      this.setHints([['OK', L('показать вопрос', 'show the question')]]);
    },

    ask: function () {
      var self = this, st = this.st, q = st.qs[st.i], p = st.players[st.i % st.n], i;
      st.phase = 'ask';
      Q.decor('question');
      st.locked = false;
      st.t0 = Date.now();
      Q.markSeen(q.id);
      this.paintChips();
      TV.clear(this.body);
      var panel = el('div', 'qz-q', null, this.body);
      var top = el('div', 'qz-q-top', null, panel);
      var tw = el('div', 'qz-q-textwrap', null, top);
      Q.catChip(q.cat, L('Вопрос ', 'Question ') + (st.i + 1) + L(' из ', ' of ') + st.total + ' · ', tw);
      if (st.n > 1) { el('span', 'qz-catchip-note', p.name, tw.firstChild).style.color = p.color; }
      var h = el('h1', 'qz-q-text tv-anim-rise', q.text, tw);
      h.style.fontSize = Q.qSize(q.text) + 'px';
      var timer = this.timer = el('div', 'qz-timer', null, top);
      this.num = el('div', 'tv-num tv-num--m', String(st.secs), timer);
      el('div', 'tv-small tv-dim', L('секунд', 'seconds'), timer);
      Q.ring(timer);
      this.bar = el('div', 'tv-progress tv-progress--thick qz-bar', [el('div', 'tv-progress-bar')], panel);
      var zone = el('div', 'qz-zone', null, panel);
      var grid = el('div', 'qz-answers', null, zone);
      this.tiles = [];
      for (i = 0; i < 4; i++) {
        var t = el('div', 'tv-tile tv-tile--row qz-ans qz-ans--c' + i + ' tv-anim-rise', null, grid);
        t.style.animationDelay = (i * 60) + 'ms';
        var mark = el('div', 'tv-tile-mark qz-ans-mark', String(i + 1), t);
        mark.style.background = Q.color(Q.ANSWER_COLORS[i]);
        var title = el('div', 'tv-tile-title', q.opts[i], t);
        if (q.opts[i].length > 26) { title.classList.add('is-long'); }
        t.setAttribute('data-focus', '');
        t.setAttribute('data-silent', '');
        t.setAttribute('data-id', 'a' + i);
        (function (idx) { t.addEventListener('click', function () { self.pick(idx); }); })(i);
        this.tiles.push(t);
      }
      this.expl = el('div', 'qz-expl is-hidden', '', panel);
      this.setHints([['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('ответить', 'answer')], ['1–4', L('быстрый ответ', 'quick answer')]]);
      TV.focus(this.tiles[0], true);
      st.timer = TV.countdown(st.secs, function (left) {
        self.num.textContent = String(left);
        Q.ringSet(timer, left, st.secs);
        self.bar.firstChild.style.setProperty('--p', String(left / st.secs));
        if (left <= 5) {
          self.num.classList.add('is-urgent');
          self.bar.firstChild.classList.add('is-urgent');
          if (left > 0) { TV.sfx('tick'); }
        }
      }, function () { self.pick(-1); });
    },

    pick: function (idx) {
      var self = this, st = this.st, q = st.qs[st.i], p = st.players[st.i % st.n], i;
      if (st.locked || st.phase !== 'ask') { return; }
      st.locked = true;
      st.phase = 'reveal';
      /* 1.2.0: the speed bonus counts the time on the question clock, so the «Прервать игру?» pause is not counted */
      var used = Math.max(0, st.secs * 1000 - st.timer.left() * 1000);
      st.timer.stop();
      var ok = idx === q.right, gain = 0;
      if (ok) {
        p.streak++; p.right++;
        p.best = Math.max(p.best, p.streak);
        gain = Q.points(used, st.secs, p.streak).total;
        p.score += gain;
      } else { p.streak = 0; }
      st.results.push(ok);
      for (i = 0; i < 4; i++) {
        this.tiles[i].classList.remove('tv-anim-rise');
        this.tiles[i].style.animationDelay = '';
        if (i === q.right) { this.tiles[i].classList.add('is-good', 'tv-anim-pop'); Q.shine(this.tiles[i]); }
        else if (i === idx) { this.tiles[i].classList.add('is-bad', 'tv-anim-shake'); }
        else { this.tiles[i].classList.add('is-dim'); }
      }
      var line = ok ? L('Верно! +', 'Right! +') + gain + (p.streak >= 2 ? L(' · серия ', ' · streak ') + p.streak : '') : (idx < 0 ? L('Время вышло. ', 'Time is up. ') : L('Мимо. ', 'Wrong. ')) + L('Верный ответ: ', 'Right answer: ') + q.opts[q.right] + '.';
      this.expl.textContent = line + (q.expl ? ' ' + q.expl : '');
      this.expl.classList.remove('is-hidden');
      this.expl.classList.add('tv-anim-fade');
      this.expl.classList.toggle('is-right', ok);
      this.paintChips();
      TV.sfx(ok ? 'good' : 'bad');
      this.setHints([['OK', L('дальше', 'next')]]);
      this.next = function () {
        self.next = null;
        st.i++;
        if (st.i >= st.total) { self.finish(); }
        else if (st.n > 1) { self.handover(); }
        else { self.ask(); }
      };
      /* 1.2.0: a reveal that ends while the «Прервать игру?» dialog is open goes on after it closes (it used to stop) */
      var held = false, auto = function () {
        if (!self.next) { return; }
        if (TV.dialogOpen()) { held = true; TV.after(400, auto); return; }
        if (held) { held = false; TV.after(1500, auto); return; }       /* a moment to look again after the pause */
        self.next();
      };
      TV.after(q.expl ? 7000 : 3600, auto);
    },

    finish: function () {
      var st = this.st, rows = [], i, p;
      var stats = TV.store.get('stats', {}) || {};
      stats.games = (stats.games || 0) + 1;
      var again = { label: L('Ещё раз', 'Again'), primary: true, onPick: function () { TV.replace('hgame', st.daily ? { daily: true } : { players: st.n, per: st.total / st.n }); } };
      var menu = { label: L('В меню', 'Menu'), onPick: function () { TV.home(); } };
      if (st.n === 1) {
        p = st.players[0];
        var params = { rows: [{ name: p.name, score: p.score }], buttons: [again, menu], good: p.right * 2 >= st.total };
        var ratio = p.right / st.total;
        params.verdict = ratio === 1 ? L('Ни одной ошибки. Аплодисменты!', 'Not a single mistake. Applause!') : (ratio >= 0.7 ? L('Отличная игра!', 'Great game!') : (ratio >= 0.4 ? L('Неплохо, но зал ждёт большего.', 'Not bad, but the crowd wants more.') : L('Бывает. Реванш?', 'It happens. Rematch?')));
        if (st.daily) {
          var day = TV.dayNumber(), prev = TV.store.get(Q.DAILY_KEY, null);
          var first = !prev || prev.day !== day;
          if (first) {
            var streak = prev && prev.day === day - 1 ? (prev.streak || 1) + 1 : 1;
            TV.store.set(Q.DAILY_KEY, { day: day, score: p.score, right: p.right, streak: streak });
            if (p.score > (stats.dailyBest || 0)) { stats.dailyBest = p.score; params.eyebrow = L('Новый рекорд дня', 'New daily record'); }
          }
          var d = TV.store.get(Q.DAILY_KEY, {});
          params.sub = L('Вопросы дня · выпуск ', 'Daily ten · edition ') + (day + 1);
          params.eyebrow = params.eyebrow || (first ? L('Выпуск сыгран', 'Edition played') : L('Тренировка — в зачёт идёт первая попытка', 'Practice — only the first try counts'));
          params.stats = [[p.right + L(' из ', ' of ') + st.total, L('верных ответов', 'right answers')], [Q.fmt(stats.dailyBest || p.score), L('рекорд дня', 'daily record')], [d.streak || 1, L('дней подряд', 'days in a row')]];
          again.label = L('Сыграть ещё раз', 'Play again'); again.primary = false; menu.primary = true;
          params.buttons = [menu, again];
        } else {
          var key = 'soloBest' + st.total;
          if (p.score > (stats[key] || 0)) { stats[key] = p.score; params.eyebrow = L('Новый рекорд', 'New record'); }
          params.sub = L('Итог', 'Result');
          params.stats = [[p.right + L(' из ', ' of ') + st.total, L('верных ответов', 'right answers')], [Q.fmt(stats[key] || 0), L('рекорд на ', 'record at ') + st.total + ' ' + Q.plural(st.total, L('вопрос', 'question'), L('вопроса', 'questions'), L('вопросов', 'questions'))], [p.best, L('лучшая серия', 'best streak')]];
        }
        TV.store.set('stats', stats);
        TV.replace('final', params);
        return;
      }
      for (i = 0; i < st.n; i++) { rows.push({ name: st.players[i].name, score: st.players[i].score, color: st.players[i].color, note: L('верных: ', 'right: ') + st.players[i].right }); }
      rows.sort(function (a, b) { return b.score - a.score; });
      stats.lastWinner = rows[0].name;
      TV.store.set('stats', stats);
      TV.replace('final', { sub: L('Награждение', 'Awards'), eyebrow: L('Победители', 'Winners'), rows: rows, buttons: [again, menu],
                            stats: [[st.total, Q.plural(st.total, L('вопрос', 'question'), L('вопроса', 'questions'), L('вопросов', 'questions'))], [st.n, Q.plural(st.n, L('участник', 'player'), L('участника', 'players'), L('участников', 'players'))]] });
    },

    onKey: function (key) {
      var self = this, st = this.st;
      if (key === TV.KEY.BACK) {
        if (st.timer && st.phase === 'ask') { st.timer.pause(); }
        var resume = function () { if (st.timer && st.phase === 'ask') { st.timer.resume(); } };
        TV.dialog({
          title: L('Прервать игру?', 'Stop the game?'),
          text: L('Счёт этой игры пропадёт.', 'The score of this game will be lost.'),
          buttons: [{ label: L('Продолжить', 'Continue'), primary: true, onPick: resume }, { label: L('Выйти в меню', 'Back to the menu'), onPick: function () { TV.home(); } }],
          onClose: resume
        });
        return true;
      }
      if (st.phase === 'reveal') {
        if (key === TV.KEY.OK && self.next) { TV.sfx('ok'); self.next(); }
        return true;
      }
      if (st.phase === 'ask') {
        var d = TV.digit(key);
        if (d >= 1 && d <= 4) { TV.focus(this.tiles[d - 1], true); this.pick(d - 1); return true; }
      }
      return false;
    }
  });
})();
