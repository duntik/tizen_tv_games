/* Demo game for tvkit: "Столицы". Shows every kit component and the usual patterns. */
(function () {
  'use strict';

  var ROUND = 5;          /* questions per game */
  var SECONDS = 15;       /* per question */

  TV.init({ id: 'tvkit-demo', title: 'Столицы' });

  /* ---------------------------------------------------------------- home */
  TV.screen('home', {
    render: function (root) {
      var best = TV.store.get('best', 0);
      var ui = TV.layout(root, {
        right: TV.el('div', 'tv-chip', ['Рекорд', TV.el('b', '', best + ' из ' + ROUND)]),
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']]
      });

      var home = TV.el('div', 'home', null, ui.body);
      var intro = TV.el('div', 'home-intro', null, home);
      TV.el('div', 'tv-eyebrow', 'Демо кита · ' + ROUND + ' вопросов', intro);
      TV.el('h1', 'tv-hero tv-mt-1', 'Столицы', intro);
      TV.el('p', 'tv-lead tv-mt-3', 'Назови столицу страны, пока не вышло время. Только пульт: стрелки и OK.', intro);

      var grid = TV.el('div', 'tv-grid home-menu tv-stagger', null, home);
      grid.setAttribute('data-wrap', '');

      grid.appendChild(tile('▶', 'Играть', 'Случайные ' + ROUND + ' стран', 'play', true));
      grid.appendChild(tile('№', 'Игра дня', 'Выпуск ' + (TV.dayNumber() + 1) + ' — одинаковый у всех', 'daily'));
      grid.appendChild(tile('▦', 'Компоненты', 'Кнопки, чипы, диалог, список', 'gallery'));
      grid.appendChild(tile('♪', 'Звук', TV.sound() ? 'Включён' : 'Выключен', 'sound'));
    },

    /* data-action="play" on an element -> actions.play(el, data-value) */
    actions: {
      play: function () { TV.go('game', { seed: Date.now() % 1000000, daily: false }); },
      daily: function () { TV.go('game', { seed: 'capitals-' + TV.dayNumber(), daily: true }); },
      gallery: function () { TV.go('gallery'); },
      sound: function (el) {
        var on = TV.sound(!TV.sound());
        el.querySelector('.tv-tile-sub').textContent = on ? 'Включён' : 'Выключен';
        TV.toast(on ? 'Звук включён' : 'Звук выключен');
      }
    }
  });

  function tile(mark, title, sub, action, autofocus) {
    var t = TV.el('div', 'tv-tile tv-anim-rise', [
      TV.el('div', 'tv-tile-mark', mark),
      TV.el('div', 'tv-tile-title', title),
      TV.el('div', 'tv-tile-sub', sub)
    ]);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-action', action);
    t.setAttribute('data-id', action);
    if (autofocus) { t.setAttribute('data-autofocus', ''); }
    return t;
  }

  /* ---------------------------------------------------------------- game */
  TV.screen('game', {
    render: function (root, params) {
      var self = this;
      var rng = TV.rng(params.seed);
      var order = TV.shuffle(CAPITALS, rng).slice(0, ROUND);

      /* per-run state lives on the screen definition; render() resets it */
      self.state = { i: 0, score: 0, results: [], locked: false, timer: null, rng: rng, order: order, daily: !!params.daily };

      var ui = TV.layout(root, {
        sub: params.daily ? 'Игра дня №' + (TV.dayNumber() + 1) : 'Свободная игра',
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'ответить'], ['1–4', 'быстрый ответ'], ['Назад', 'меню']]
      });
      self.ui = ui;
      self.steps = TV.el('div', 'tv-steps', null, ui.right);
      self.scoreChip = TV.el('div', 'tv-chip tv-chip--accent', ['Счёт', TV.el('b', '', '0')], ui.right);

      var topRow = TV.el('div', 'q-top', null, ui.body);
      var text = TV.el('div', 'q-text', null, topRow);
      self.eyebrow = TV.el('div', 'tv-eyebrow', '', text);
      self.question = TV.el('h1', 'tv-h1 tv-mt-1', '', text);
      var timerBox = TV.el('div', 'q-timer', null, topRow);
      self.num = TV.el('div', 'tv-num tv-num--m', String(SECONDS), timerBox);
      TV.el('div', 'tv-small tv-dim', 'секунд', timerBox);

      self.bar = TV.el('div', 'tv-progress tv-mt-2', [TV.el('div', 'tv-progress-bar')], ui.body);
      self.answers = TV.el('div', 'tv-grid q-answers', null, ui.body);

      self.ask();
    },

    ask: function () {
      var self = this;
      var s = self.state;
      var q = s.order[s.i];
      s.locked = false;

      /* three wrong answers + the right one, shuffled with the same rng */
      var wrong = [];
      var pool = TV.shuffle(CAPITALS, s.rng);
      for (var k = 0; k < pool.length && wrong.length < 3; k++) {
        if (pool[k][1] !== q[1]) { wrong.push(pool[k][1]); }
      }
      var options = TV.shuffle(wrong.concat([q[1]]), s.rng);

      self.eyebrow.textContent = 'Вопрос ' + (s.i + 1) + ' из ' + ROUND;
      self.question.textContent = 'Столица ' + q[0] + '?';
      self.question.className = 'tv-h1 tv-mt-1 tv-anim-rise';
      self.drawSteps();

      TV.clear(self.answers);
      for (var i = 0; i < options.length; i++) {
        var t = TV.el('div', 'tv-tile tv-tile--row', [
          TV.el('div', 'tv-tile-mark', String(i + 1)),
          TV.el('div', 'tv-tile-title', options[i])
        ]);
        t.setAttribute('data-focus', '');
        t.setAttribute('data-action', 'answer');
        t.setAttribute('data-value', options[i]);
        self.answers.appendChild(t);
      }
      TV.focus(self.answers.firstChild, true);

      self.num.classList.remove('is-urgent');
      self.bar.classList.remove('is-urgent');
      if (s.timer) { s.timer.stop(); }
      s.timer = TV.countdown(SECONDS, function (left, fraction) {
        self.num.textContent = String(left);
        self.bar.style.setProperty('--p', String(left / SECONDS));
        if (left <= 5) {
          self.num.classList.add('is-urgent');
          self.bar.classList.add('is-urgent');
          if (left > 0) { TV.sfx('tick'); }
        }
      }, function () {
        self.finish(null);
      });
    },

    drawSteps: function () {
      var s = this.state;
      TV.clear(this.steps);
      for (var i = 0; i < ROUND; i++) {
        var cls = 'tv-step';
        if (i < s.results.length) { cls += s.results[i] ? ' is-good' : ' is-bad'; }
        else if (i === s.i) { cls += ' is-now'; }
        TV.el('div', cls, null, this.steps);
      }
    },

    actions: {
      answer: function (el, value) { this.finish(value, el); }
    },

    /* digits 1-4 answer directly; everything else falls through to the kit */
    onKey: function (key) {
      var d = TV.digit(key);
      if (d >= 1 && d <= 4 && !this.state.locked) {
        var el = this.answers.children[d - 1];
        if (el) { TV.focus(el, true); TV.activate(el); }
        return true;
      }
      if (this.state.locked && key !== TV.KEY.BACK) { return true; }   /* swallow keys during the reveal */
      return false;
    },

    finish: function (value, el) {
      var self = this;
      var s = self.state;
      if (s.locked) { return; }
      s.locked = true;
      s.timer.stop();

      var right = s.order[s.i][1];
      var ok = value === right;
      var tiles = self.answers.children;
      for (var i = 0; i < tiles.length; i++) {
        var v = tiles[i].getAttribute('data-value');
        if (v === right) { tiles[i].classList.add('is-good'); }
        else if (tiles[i] === el) { tiles[i].classList.add('is-bad', 'tv-anim-shake'); }
        else { tiles[i].classList.add('is-dim'); }
      }
      s.results.push(ok);
      if (ok) { s.score++; }
      self.scoreChip.querySelector('b').textContent = String(s.score);
      self.drawSteps();
      TV.sfx(ok ? 'good' : 'bad');
      if (value === null) { TV.toast('Время вышло'); }

      /* TV.after is cancelled automatically if the player leaves the screen */
      TV.after(1300, function () {
        s.i++;
        if (s.i >= ROUND) {
          TV.replace('result', { score: s.score, results: s.results, daily: s.daily });
        } else {
          self.ask();
        }
      });
    },

    onHide: function () { /* timers are stopped by the kit */ }
  });

  /* -------------------------------------------------------------- result */
  TV.screen('result', {
    render: function (root, params) {
      var best = TV.store.get('best', 0);
      var isRecord = params.score > best;
      if (isRecord) { TV.store.set('best', params.score); }
      TV.store.set('games', TV.store.get('games', 0) + 1);

      var ui = TV.layout(root, {
        sub: params.daily ? 'Игра дня' : 'Итог',
        bodyClass: 'tv-body--middle',
        hints: [['◀ ▶', 'выбор'], ['OK', 'открыть'], ['Назад', 'меню']]
      });

      var res = TV.el('div', 'tv-result tv-anim-rise', null, ui.body);
      TV.el('div', 'tv-eyebrow', isRecord ? 'Новый рекорд' : 'Игра окончена', res);
      var score = TV.el('div', 'tv-result-score', String(params.score), res);
      TV.el('small', '', '/ ' + ROUND, score);
      TV.el('div', 'tv-result-note', verdict(params.score), res);

      var stats = TV.el('div', 'tv-stats tv-mt-3', null, ui.body);
      stats.appendChild(stat(Math.max(best, params.score) + ' из ' + ROUND, 'рекорд'));
      stats.appendChild(stat(String(TV.store.get('games', 1)), 'сыграно игр'));
      stats.appendChild(stat(Math.round(params.score / ROUND * 100) + '%', 'верных ответов'));

      var row = TV.el('div', 'tv-row tv-row--center tv-mt-3', null, ui.body);
      row.appendChild(TV.button('Ещё раз', function () {
        TV.replace('game', { seed: Date.now() % 1000000, daily: false });
      }, 'tv-btn--primary', { autofocus: true }));
      row.appendChild(TV.button('В меню', function () { TV.back(); }));

      TV.sfx(params.score >= 3 ? 'win' : 'bad');
    }
  });

  function verdict(score) {
    if (score === ROUND) { return 'Безупречно. Глобус можно убирать.'; }
    if (score >= 3) { return 'Хороший результат!'; }
    if (score >= 1) { return 'Неплохо, но есть куда расти.'; }
    return 'Бывает. Попробуй ещё раз.';
  }

  function stat(value, label) {
    return TV.el('div', 'tv-stat', [TV.el('div', 'tv-stat-value', value), TV.el('div', 'tv-stat-label', label)]);
  }

  /* ------------------------------------------------------------- gallery */
  TV.screen('gallery', {
    render: function (root) {
      var ui = TV.layout(root, {
        sub: 'Компоненты',
        right: 'tvkit ' + TV.version,
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['A', 'тост', 'red'], ['B', 'диалог', 'green'], ['Назад', 'меню']]
      });
      var gal = TV.el('div', 'gal', null, ui.body);
      var main = TV.el('div', 'gal-main', null, gal);
      var side = TV.el('div', 'gal-side', null, gal);

      /* buttons */
      var s1 = section(main, 'Кнопки');
      var r1 = TV.el('div', 'tv-row', null, s1);
      r1.appendChild(TV.button('Диалог', openDialog, 'tv-btn--primary', { autofocus: true, id: 'dialog' }));
      r1.appendChild(TV.button('Тост', function () { TV.toast('Это тост: короткое сообщение'); }, '', { id: 'toast' }));
      var dis = TV.button('Недоступно', null, 'is-disabled');
      dis.setAttribute('data-disabled', '');
      r1.appendChild(dis);

      /* chips: a single-choice row that wraps around */
      var s2 = section(main, 'Чипы · выбор сложности · data-wrap');
      var chips = TV.el('div', 'tv-chips', null, s2);
      chips.setAttribute('data-wrap', 'x');
      var levels = ['Легко', 'Средне', 'Сложно', 'Эксперт'];
      var saved = TV.store.get('level', 1);
      function pickLevel(chip) {
        for (var i = 0; i < chips.children.length; i++) { chips.children[i].classList.remove('is-selected'); }
        chip.classList.add('is-selected');
        TV.store.set('level', Number(chip.getAttribute('data-value')));
      }
      for (var i = 0; i < levels.length; i++) {
        var chip = TV.el('div', 'tv-chip' + (i === saved ? ' is-selected' : ''), levels[i], chips);
        chip.setAttribute('data-focus', '');
        chip.setAttribute('data-value', String(i));
        chip.setAttribute('data-id', 'level-' + i);
        chip.addEventListener('click', (function (c) { return function () { pickLevel(c); }; })(chip));
      }

      /* on-screen keyboard keys */
      var s3 = section(main, 'Клавиши экранной клавиатуры');
      var keys = TV.el('div', 'tv-row', null, s3);
      var typed = TV.el('div', 'tv-label tv-accent', '', null);
      var letters = ['К', 'И', 'Н', 'О', 'Ё', 'Ж'];
      for (var k = 0; k < letters.length; k++) {
        var key = TV.el('div', 'tv-key', letters[k], keys);
        key.setAttribute('data-focus', '');
        key.setAttribute('data-silent', '');
        key.addEventListener('click', (function (ch) {
          return function () { typed.textContent = (typed.textContent + ch).slice(-8); };
        })(letters[k]));
      }
      var del = TV.el('div', 'tv-key tv-key--wide', '✕ Стереть', keys);
      del.setAttribute('data-focus', '');
      del.addEventListener('click', function () { typed.textContent = typed.textContent.slice(0, -1); });
      keys.appendChild(typed);

      /* progress + numbers */
      var s4 = section(main, 'Прогресс, шаги и числа');
      var row4 = TV.el('div', 'tv-row tv-row--wide', null, s4);
      var col = TV.el('div', 'tv-grow', null, row4);
      var bar = TV.el('div', 'tv-progress tv-progress--thick', [TV.el('div', 'tv-progress-bar')], col);
      bar.style.setProperty('--p', '0.62');
      var steps = TV.el('div', 'tv-steps tv-mt-2', null, col);
      var kinds = ['is-good', 'is-bad', 'is-good', 'is-now', '', ''];
      for (var st = 0; st < kinds.length; st++) { TV.el('div', 'tv-step ' + kinds[st], null, steps); }
      TV.el('div', 'tv-num tv-num--s is-accent', '0:42', row4);
      TV.el('div', 'tv-num tv-num--s', '1 250', row4);

      /* scrolling list */
      var s5 = TV.el('div', 'gal-section', null, side);
      TV.el('span', 'tv-eyebrow', 'Список с прокруткой', s5);
      var list = TV.el('div', 'tv-scroll gal-list', null, side);
      for (var c = 0; c < 10; c++) {
        var b = TV.el('div', 'tv-btn tv-btn--wide tv-btn--left', [
          CAPITALS[c][1], TV.el('span', 'tv-btn-note', String(c + 1))
        ], list);
        b.setAttribute('data-focus', '');
        b.setAttribute('data-id', 'city-' + c);
        b.addEventListener('click', (function (name) { return function () { TV.toast('Выбрано: ' + name); }; })(CAPITALS[c][1]));
      }
    },

    /* colour keys as shortcuts; return true = handled */
    onKey: function (key) {
      if (key === TV.KEY.RED) { TV.toast('Красная кнопка'); return true; }
      if (key === TV.KEY.GREEN) { openDialog(); return true; }
      return false;
    }
  });

  function section(parent, title) {
    var s = TV.el('div', 'gal-section', null, parent);
    TV.el('span', 'tv-eyebrow', title, s);
    return s;
  }

  function openDialog() {
    TV.dialog({
      title: 'Начать заново?',
      text: 'Текущий результат не сохранится. Назад закрывает диалог.',
      buttons: [
        { label: 'Продолжить', primary: true },
        { label: 'Начать заново', onPick: function () { TV.toast('Выбрано: начать заново'); } },
        { label: 'В меню', onPick: function () { TV.home(); } }
      ]
    });
  }

  TV.go('home');
})();
