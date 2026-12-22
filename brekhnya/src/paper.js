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
    [8, 'Главный редактор', 'Ни одна утка не пролетела мимо.'],
    [6, 'Акула пера', 'Брехню чуешь за версту.'],
    [4, 'Внимательный читатель', 'Половина сенсаций тебя не провела.'],
    [2, 'Доверчивый подписчик', 'Редакция довольна: ей поверили.'],
    [0, 'Жертва жёлтой прессы', 'Завтра выйдет новый номер — реванш!']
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
      var name = this.kind === 'daily' ? 'Газета дня · № ' + B.issueNo() : (this.kind === 'fest' ? 'Новогодний выпуск' : 'Свежий выпуск');
      this.ui = TV.layout(root, { sub: name, hints: this.hintList() });
      this.chip = el('div', 'tv-chip bn-paperchip', '', this.ui.right);
      this.body = el('div', 'bn-solo', null, this.ui.body);
      this.draw();
    },
    hintList: function () {
      return this.picked < 0 ? [['◀ ▶ ▲ ▼', 'выбор'], ['1–4', 'ответ'], ['OK', 'это правда'], ['Назад', 'выйти']]
                             : [['OK', 'дальше'], ['Назад', 'выйти']];
    },
    onShow: function () { B.decor('game'); },
    draw: function () {
      var self = this, q = this.list[this.i], it = B.byId[q.id], i;
      TV.clear(this.body);
      TV.hints(this.hintList(), TV.current().root);
      this.chip.textContent = 'Факт ' + (this.i + 1) + ' из ' + this.list.length + ' · верно ' + this.score;
      var top = el('div', 'bn-solo-top', null, this.body);
      var paper = el('div', 'bn-paper bn-solo-paper tv-anim-rise', null, top);
      var kick = el('div', 'bn-kicker-row', null, paper);
      el('span', 'bn-kicker', this.i === this.list.length - 1 ? 'Последняя сенсация' : 'Сенсация', kick);
      el('span', 'bn-rubric', B.catName[it.cat] || '', kick);
      B.headline(it.q, paper, 'bn-solo-q', this.picked >= 0 ? B.display(it.a) : null);
      if (this.picked >= 0) {
        var why = el('div', 'bn-why', null, paper);
        el('b', '', 'А вот почему. ', why);
        why.appendChild(document.createTextNode(it.why));
        el('div', 'bn-src', 'Источник: ' + it.src, paper);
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
            if (k === q.right) { t.classList.add('bn-right'); el('span', 'bn-solo-mark', 'ПРАВДА', t); }
            else if (k === self.picked) { t.classList.add('bn-wrong'); el('span', 'bn-solo-mark', 'БРЕХНЯ', t); }
            else { t.classList.add('bn-off'); }
          }
          self.tiles.push(t);
        })(i);
      }
      if (this.picked >= 0) {
        var row = el('div', 'bn-solo-next', null, this.body);
        el('div', 'bn-solo-verdict ' + (this.picked === q.right ? 'is-yes' : 'is-no'), this.picked === q.right ? 'Верно! Это правда.' : 'Купился! Это была брехня.', row);
        row.appendChild(TV.button(this.i === this.list.length - 1 ? 'Итоги выпуска' : 'Дальше', function () { self.next(); }, 'tv-btn--primary', { id: 'next', autofocus: true }));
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
        TV.dialog({ title: 'Бросить выпуск?', text: 'Результат этого выпуска не сохранится.',
          buttons: [{ label: 'Читать дальше', primary: true }, { label: 'Выйти', onPick: function () { TV.back(); } }] });
        return true;
      }
      return false;
    }
  });

  TV.screen('paperres', {
    render: function (root, p) {
      var ui = TV.layout(root, { sub: p.kind === 'daily' ? 'Газета дня · итоги' : 'Итоги выпуска', hints: [['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'меню']] });
      var t = TITLES[TITLES.length - 1];
      for (var i = 0; i < TITLES.length; i++) { if (p.score >= TITLES[i][0]) { t = TITLES[i]; break; } }
      var wrap = el('div', 'bn-res', null, ui.body);
      var paper = el('div', 'bn-paper bn-res-paper tv-anim-pop', null, wrap);
      el('div', 'bn-kicker', p.record ? 'Новый рекорд редакции!' : 'Срочно в номер', paper);
      el('div', 'bn-res-title', t[1], paper);
      var sc = el('div', 'bn-res-score', null, paper);
      el('b', '', String(p.score), sc);
      el('span', '', ' из ' + p.total, sc);
      el('div', 'bn-res-note', t[2], paper);
      var stats = el('div', 'tv-stats bn-res-stats', null, wrap);
      function stat(v, l) { var s = el('div', 'tv-stat', null, stats); el('div', 'tv-stat-value', v, s); el('div', 'tv-stat-label', l, s); }
      stat(String(p.best), 'рекорд');
      var streak = TV.store.get('paperStreak', null);
      var sn = streak && streak.last === TV.dayNumber(B.today()) ? streak.n : 0;
      stat(String(sn), B.plural(sn, 'день', 'дня', 'дней') + ' подряд');
      stat(String(p.played), B.plural(p.played, 'выпуск прочитан', 'выпуска прочитано', 'выпусков прочитано'));
      if (p.kind === 'daily' && !p.counted) { el('p', 'tv-text tv-dim bn-res-again', 'Сегодняшний выпуск уже был засчитан раньше — этот раз для души.', wrap); }
      var row = el('div', 'tv-row tv-row--center tv-mt-3', null, wrap);
      row.appendChild(TV.button(p.kind === 'fest' ? 'Ещё новогодний выпуск' : 'Свежий выпуск', function () { TV.replace('paper', { kind: p.kind === 'fest' ? 'fest' : 'free' }); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button('В меню', function () { TV.home(); }, '', { id: 'menu' }));
    },
    onShow: function () { B.decor('game'); }
  });
})();
