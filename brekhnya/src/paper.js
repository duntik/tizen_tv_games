/* «Брехня» — «Газета дня»: the one-remote mode. Eight facts, each with the truth and three lies of the editors;
   find the truth with the arrows (or digits 1–4). The daily issue is the same for everybody on that day. */
(function () {
  'use strict';
  var B = Brek;
  var el = TV.el;
  var N = 8;

  var current = null;
  B.paper = {
    _cur: function () { return current; },          /* the running issue (read-only; tests use it) */
    todayResult: function () {
      var d = TV.store.get('paperDay', null);
      return d && d.day === TV.dayNumber(B.today()) ? d : null;
    },
    /* kind: 'daily' | 'free' | 'fest' */
    open: function (kind) { TV.go('paper', { kind: kind }); },
    build: function (kind) {
      var rng, pool, list = [], i;
      if (kind === 'daily') {
        rng = TV.rng('brek-daily-' + TV.dayNumber(B.today()));
        pool = B.itemsOf(B.normalCats().map(function (c) { return c.id; }));
        /* stable order by id, so the same day gives the same issue on every TV */
        pool.sort(function (a, b) { return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0); });
        pool = TV.shuffle(pool, rng).slice(0, N);
      } else {
        rng = Math.random;
        var cats = kind === 'fest' ? [B.FEST_CAT] : B.normalCats().map(function (c) { return c.id; });
        var recent = TV.store.get('paperRecent', []) || [];
        var all = B.itemsOf(cats), fresh = all.filter(function (x) { return recent.indexOf(x.id) < 0; });
        if (fresh.length < N) { fresh = all; recent = []; }
        pool = TV.shuffle(fresh, rng).slice(0, N);
        for (i = 0; i < pool.length; i++) { recent.push(pool[i].id); }
        TV.store.set('paperRecent', recent.slice(-200));
      }
      for (i = 0; i < pool.length; i++) {
        var it = pool[i];
        var opts = TV.shuffle([it.a].concat(TV.shuffle(it.lies, rng).slice(0, 3)), rng);
        list.push({ id: it.id, options: opts, right: opts.indexOf(it.a) });
      }
      return list;
    }
  };

  var TITLES = [
    [8, L('Главный редактор', 'Editor-in-chief'), L('Ни одна утка не пролетела мимо.', 'Not a single fake story got past you.')],
    [6, L('Акула пера', 'Ace reporter'), L('Брехню чуешь за версту.', 'You can smell baloney a mile off.')],
    [4, L('Внимательный читатель', 'Sharp-eyed reader'), L('Половина сенсаций тебя не провела.', 'Half the scoops didn\'t fool you.')],
    [2, L('Доверчивый подписчик', 'Trusting subscriber'), L('Редакция довольна: ей поверили.', 'The editors are pleased: you believed them.')],
    [0, L('Жертва жёлтой прессы', 'Victim of the tabloids'), L('Завтра выйдет новый номер — реванш!', 'A new issue comes out tomorrow — get your revenge!')]
  ];

  TV.screen('paper', {
    render: function (root, params) {
      current = this;
      this.kind = params.kind || 'daily';
      B.mode = this.kind === 'fest' ? 'fest' : 'normal';
      this.list = params.list || B.paper.build(this.kind);
      this.i = 0;
      this.score = 0;
      this.picked = -1;
      root.classList.add('bn-paper-screen');
      var name = this.kind === 'daily' ? L('Газета дня · № ', 'Daily Paper · No. ') + B.issueNo() : (this.kind === 'fest' ? L('Новогодний выпуск', 'Christmas issue') : L('Свежий выпуск', 'Fresh issue'));
      this.ui = TV.layout(root, { sub: name, hints: this.hintList() });
      this.chip = el('div', 'tv-chip bn-paperchip', '', this.ui.right);
      this.body = el('div', 'bn-solo', null, this.ui.body);
      this.draw();
    },
    hintList: function () {
      return this.picked < 0 ? [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['1–4', L('ответ', 'answer')], ['OK', L('это правда', 'that\'s true')], [L('Назад', 'Back'), L('выйти', 'exit')]]
                             : [['OK', L('дальше', 'next')], [L('Назад', 'Back'), L('выйти', 'exit')]];
    },
    onShow: function () { B.decor('game'); },
    draw: function () {
      var self = this, q = this.list[this.i], it = B.byId[q.id], i;
      TV.clear(this.body);
      TV.hints(this.hintList(), TV.current().root);
      this.chip.textContent = L('Факт ', 'Fact ') + (this.i + 1) + L(' из ', ' of ') + this.list.length + L(' · верно ', ' · correct ') + this.score;
      var top = el('div', 'bn-solo-top', null, this.body);
      var paper = el('div', 'bn-paper bn-solo-paper tv-anim-rise', null, top);
      var kick = el('div', 'bn-kicker-row', null, paper);
      el('span', 'bn-kicker', this.i === this.list.length - 1 ? L('Последняя сенсация', 'Final scoop') : L('Сенсация', 'Scoop'), kick);
      el('span', 'bn-rubric', B.catName[it.cat] || '', kick);
      B.headline(it.q, paper, 'bn-solo-q', this.picked >= 0 ? B.display(it.a) : null);
      if (this.picked >= 0) {
        var why = el('div', 'bn-why', null, paper);
        el('b', '', L('А вот почему. ', 'Here\'s why. '), why);
        why.appendChild(document.createTextNode(it.why));
        el('div', 'bn-src', L('Источник: ', 'Source: ') + it.src, paper);
      }
      var grid = el('div', 'bn-solo-grid tv-stagger', null, this.body);
      this.tiles = [];
      for (i = 0; i < q.options.length; i++) {
        (function (k) {
          var t = el('div', 'bn-solo-opt tv-anim-rise', null, grid);
          el('span', 'bn-solo-n', String(k + 1), t);
          el('span', 'bn-solo-text', B.display(q.options[k]), t);
          if (self.picked < 0) {
            t.setAttribute('data-focus', '');
            t.setAttribute('data-id', 'o' + k);
            t.addEventListener('click', function () { self.pick(k); });
          } else {
            if (k === q.right) { t.classList.add('bn-right'); el('span', 'bn-solo-mark', L('ПРАВДА', 'TRUE'), t); }
            else if (k === self.picked) { t.classList.add('bn-wrong'); el('span', 'bn-solo-mark', L('БРЕХНЯ', 'BALONEY'), t); }
            else { t.classList.add('bn-off'); }
          }
          self.tiles.push(t);
        })(i);
      }
      if (this.picked >= 0) {
        var row = el('div', 'bn-solo-next', null, this.body);
        el('div', 'bn-solo-verdict ' + (this.picked === q.right ? 'is-yes' : 'is-no'), this.picked === q.right ? L('Верно! Это правда.', 'Right! That\'s true.') : L('Купился! Это была брехня.', 'Fooled you! That was baloney.'), row);
        row.appendChild(TV.button(this.i === this.list.length - 1 ? L('Итоги выпуска', 'Issue results') : L('Дальше', 'Next'), function () { self.next(); }, 'tv-btn--primary', { id: 'next', autofocus: true }));
        TV.focus('[data-id="next"]', true);
      } else {
        TV.focus(this.tiles[0], true);
      }
    },
    pick: function (k) {
      if (this.picked >= 0) { return; }
      var q = this.list[this.i];
      this.picked = k;
      if (k === q.right) { this.score++; TV.sfx('good'); } else { TV.sfx('bad'); }
      this.draw();
    },
    next: function () {
      if (this.i >= this.list.length - 1) { this.finish(); return; }
      this.i++;
      this.picked = -1;
      this.draw();
    },
    finish: function () {
      var res = { kind: this.kind, score: this.score, total: this.list.length, counted: false };
      if (this.kind === 'daily') {
        var day = TV.dayNumber(B.today());
        var prev = TV.store.get('paperDay', null);
        if (!prev || prev.day !== day) {
          res.counted = true;
          TV.store.set('paperDay', { day: day, score: this.score, total: this.list.length });
          var st = TV.store.get('paperStreak', null) || { n: 0, last: -9 };
          st.n = st.last === day - 1 ? st.n + 1 : 1;
          st.last = day;
          TV.store.set('paperStreak', st);
        }
      }
      var best = TV.store.get('paperBest', 0) || 0;
      res.record = this.score > best;
      if (res.record) { TV.store.set('paperBest', this.score); }
      res.best = Math.max(best, this.score);
      var played = (TV.store.get('paperPlayed', 0) || 0) + 1;
      TV.store.set('paperPlayed', played);
      res.played = played;
      TV.sfx(this.score >= 6 ? 'win' : 'ok');
      TV.replace('paperres', res);
    },
    onKey: function (key) {
      var d = TV.digit(key);
      if (this.picked < 0 && d >= 1 && d <= this.list[this.i].options.length) { this.pick(d - 1); return true; }
      if (key === TV.KEY.BACK) {
        TV.dialog({ title: L('Бросить выпуск?', 'Abandon this issue?'), text: L('Результат этого выпуска не сохранится.', 'This issue\'s result won\'t be saved.'),
          buttons: [{ label: L('Читать дальше', 'Keep reading'), primary: true }, { label: L('Выйти', 'Exit'), onPick: function () { TV.back(); } }] });
        return true;
      }
      return false;
    }
  });

  TV.screen('paperres', {
    render: function (root, p) {
      var ui = TV.layout(root, { sub: p.kind === 'daily' ? L('Газета дня · итоги', 'Daily Paper · results') : L('Итоги выпуска', 'Issue results'), hints: [['◀ ▶', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var t = TITLES[TITLES.length - 1];
      for (var i = 0; i < TITLES.length; i++) { if (p.score >= TITLES[i][0]) { t = TITLES[i]; break; } }
      var wrap = el('div', 'bn-res', null, ui.body);
      var paper = el('div', 'bn-paper bn-res-paper tv-anim-pop', null, wrap);
      el('div', 'bn-kicker', p.record ? L('Новый рекорд редакции!', 'New newsroom record!') : L('Срочно в номер', 'Stop the press'), paper);
      el('div', 'bn-res-title', t[1], paper);
      var sc = el('div', 'bn-res-score', null, paper);
      el('b', '', String(p.score), sc);
      el('span', '', L(' из ', ' of ') + p.total, sc);
      el('div', 'bn-res-note', t[2], paper);
      var stats = el('div', 'tv-stats bn-res-stats', null, wrap);
      function stat(v, l) { var s = el('div', 'tv-stat', null, stats); el('div', 'tv-stat-value', v, s); el('div', 'tv-stat-label', l, s); }
      stat(String(p.best), L('рекорд', 'record'));
      var streak = TV.store.get('paperStreak', null);
      var sn = streak && streak.last === TV.dayNumber(B.today()) ? streak.n : 0;
      stat(String(sn), B.plural(sn, L('день', 'day'), L('дня', 'days'), L('дней', 'days')) + L(' подряд', ' in a row'));
      stat(String(p.played), B.plural(p.played, L('выпуск прочитан', 'issue read'), L('выпуска прочитано', 'issues read'), L('выпусков прочитано', 'issues read')));
      if (p.kind === 'daily' && !p.counted) { el('p', 'tv-text tv-dim bn-res-again', L('Сегодняшний выпуск уже был засчитан раньше — этот раз для души.', 'Today\'s issue already counted earlier — this one was just for fun.'), wrap); }
      var row = el('div', 'tv-row tv-row--center tv-mt-3', null, wrap);
      row.appendChild(TV.button(p.kind === 'fest' ? L('Ещё новогодний выпуск', 'Another Christmas issue') : L('Свежий выпуск', 'Fresh issue'), function () { TV.replace('paper', { kind: p.kind === 'fest' ? 'fest' : 'free' }); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { TV.home(); }, '', { id: 'menu' }));
    },
    onShow: function () { B.decor('game'); }
  });
})();
