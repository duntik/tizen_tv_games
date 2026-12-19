/* Хронология — режим «С телефонами» на Party Hub.
   Каждый раунд все игроки получают одни и те же 4–5 событий (вид `order`) и расставляют их по порядку.
   Очко за каждое событие на своём месте, +2 за безупречный порядок. */
(function () {
  'use strict';

  var T = window.Timeline;
  var K = TV.KEY;
  var GAME = 'timeline';
  var LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е'];
  var ROW_W = 1728, ROW_GAP = 24;
  var BONUS = 2;
  var GRACE_MS = 1200;         /* хаб принимает ответы ещё секунду после таймера */
  var LATE_MIN = 20;           /* опоздавший получает раунд, если осталось хотя бы столько секунд */
  var AWAY_MS = 10000;         /* телефон, пропавший посреди раунда (перезагрузка, погас экран), ждём ещё столько */

  var room = null;
  var scr = null;              /* определение экрана, пока он открыт */
  var P = null;                /* состояние партии; целиком лежит в TV.store('party') */
  var link = 'connecting';     /* connected | reconnecting | offline */
  var revealTimer = null;
  var leftAt = {};             /* id игрока -> когда он пропал в текущем раунде */

  function prefs() { return TV.store.get('partyPrefs', { cat: 'all', rounds: 6 }); }
  /* зал из настроек, если он сейчас доступен (новогодний — только в сезон) */
  function okCat(cat) {
    var cats = T.cats(), i;
    for (i = 0; i < cats.length; i++) { if (cats[i].id === cat) { return cat; } }
    return 'all';
  }
  function fresh(code) {
    var pr = prefs();
    return { code: code, phase: 'lobby', round: 0, rounds: pr.rounds || 6, cat: okCat(pr.cat || 'all'), used: [], cur: null, answers: {}, scores: {}, last: {} };
  }
  function save() { if (P) { TV.store.set('party', P); } }
  function now() { return new Date().getTime(); }

  function players() { return room ? room.players() : []; }
  function active(p) { return p && p.online && !p.gone; }
  /* ждём ли ответа: на связи, либо пропал только что и ещё может вернуться */
  function expected(p) { return active(p) || (p && !p.gone && leftAt[p.id] && now() - leftAt[p.id] < AWAY_MS); }
  function ensure(p) {
    if (!P) { return; }
    if (!P.scores[p.id]) { P.scores[p.id] = { name: p.name, score: 0, ms: 0, at: now() }; }
    else { P.scores[p.id].name = p.name; }
  }
  function points(id) { return P && P.scores[id] ? P.scores[id].score : 0; }
  function header() { return P && P.round ? 'Раунд ' + P.round + ' из ' + P.rounds : 'Хронология'; }

  /* места: больше очков — выше; при равенстве выше тот, кто отвечал быстрее */
  function ranking() {
    var list = [], id, p;
    for (id in P.scores) {
      if (!P.scores.hasOwnProperty(id)) { continue; }
      p = room ? room.player(id) : null;
      list.push({ id: id, name: P.scores[id].name, score: P.scores[id].score, ms: P.scores[id].ms, at: P.scores[id].at || 0, online: active(p) });
    }
    list.sort(function (a, b) { return b.score - a.score || a.ms - b.ms || a.at - b.at; });
    for (var i = 0; i < list.length; i++) {
      list[i].place = i > 0 && list[i].score === list[i - 1].score && list[i].ms === list[i - 1].ms ? list[i - 1].place : i + 1;
    }
    return list;
  }

  /* ================================================================ связь с хабом */
  function connect() {
    link = 'connecting';
    room = Party.host({ game: GAME, title: 'Хронология' }, {
      onReady: function (info) {
        if (!scr) { return; }
        var resumed = !!(info.resumed && P && P.code === info.code && P.phase);
        if (!resumed) { P = fresh(info.code); save(); }
        scr.info = info;
        link = 'connected';
        var list = players();
        for (var i = 0; i < list.length; i++) { ensure(list[i]); }
        if (resumed && P.phase === 'ask') { restartRound(); return; }
        scr.draw(resumed);
      },
      onJoin: function (p) {
        if (!scr || !P) { return; }
        var known = !!P.scores[p.id];
        ensure(p); save();
        /* новичок; либо знакомый игрок, которому текущий раунд ещё не выдан (например, после перезапуска ТВ) */
        if (!known || P.phase === 'lobby' || (P.phase === 'ask' && P.cur && !P.cur.sent[p.id])) { greet(p); }
        scr.paintPlayers();
      },
      onRejoin: function (p) { if (scr && P) { delete leftAt[p.id]; ensure(p); scr.paintPlayers(); } },
      onLeave: function (p) {
        if (!scr || !P) { return; }
        if (P.phase === 'ask' && p && !p.gone) {
          leftAt[p.id] = now();
          TV.after(AWAY_MS + 200, function () { if (scr) { scr.paintPlayers(); } checkAll(); });
        }
        scr.paintPlayers();
        checkAll();
      },
      onPlayers: function () { if (scr && P) { scr.paintPlayers(); } },
      onEvent: function (p, ev) {
        if (!scr || !P || P.phase !== 'ask' || !P.cur || ev.type !== 'submit') { return; }
        if (String(ev.view_id).indexOf(P.cur.vid) !== 0) { return; }
        var v = ev.value, ids = P.cur.ids, seen = {}, i;
        if (!v || v.length !== ids.length) { return; }
        for (i = 0; i < v.length; i++) {
          if (ids.indexOf(v[i]) < 0 || seen[v[i]]) { return; }
          seen[v[i]] = true;
        }
        ensure(p);
        P.answers[p.id] = { v: v.slice(), ms: ev.ms || 0 };
        save();
        TV.sfx('tick');
        scr.paintPlayers();
        checkAll();
      },
      onStatus: function (s) { link = s; if (scr) { scr.paintLink(); } },
      onError: function (e) {
        if (!scr) { return; }
        if (e.code === 'room_lost') { TV.toast('Комната пересоздана — код изменился', 4000); }
        if (e.code === 'replaced') {
          var r = room; room = null;
          if (r) { r.detach(); }
          TV.home();
          TV.dialog({ title: 'Игра открыта на другом экране', text: 'Эта комната теперь управляется с другого устройства.', buttons: [{ label: 'Понятно', primary: true }] });
        }
      }
    });
  }

  function greet(p) {
    if (P.phase === 'lobby') {
      room.send(p.id, { type: 'lobby', header: 'Хронология', text: 'Смотри на экран телевизора — скоро начнём' });
      return;
    }
    if (P.phase === 'ask' && P.cur) {
      var left = Math.floor((P.cur.deadline - now()) / 1000);
      if (left >= LATE_MIN) { sendRound(p, left, P.cur.vid + '~' + p.id); scr.paintPlayers(); return; }
      room.send(p.id, { type: 'message', header: header(), title: 'Раунд уже идёт', text: 'Со следующего раунда ты в игре' });
      return;
    }
    room.send(p.id, { type: 'message', header: header(), title: 'Ты в игре!', text: P.phase === 'final' ? 'Эта партия уже закончилась — дождись следующей' : 'Следующий раунд скоро начнётся' });
  }

  function itemText(it) { return it.d && it.t.length < 40 ? it.t + ' — ' + it.d : it.t; }

  function sendRound(p, secs, vid) {
    var items = [], i, it;
    for (i = 0; i < P.cur.ids.length; i++) {
      it = T.byId(P.cur.ids[i]);
      items.push({ id: P.cur.ids[i], text: it ? itemText(it) : '…' });
    }
    P.cur.sent[p.id] = true;
    room.send(p.id, {
      type: 'order', id: vid, header: header(), score: T.nPoints(points(p.id)),
      title: 'Хронология', text: 'Расставь от раннего к позднему',
      items: items, timer: { seconds: secs }, button: 'Готово'
    });
  }

  /* ================================================================ ход партии */
  function pickRound(n) {
    var used = {}, i, list, got;
    for (i = 0; i < P.used.length; i++) { used[P.used[i]] = true; }
    list = T.pool(P.cat).filter(function (it) { return !used[it.id]; });
    got = T.uniqueYears(TV.shuffle(list), n);
    if (got.length < n) {
      P.used = [];
      got = T.uniqueYears(TV.shuffle(T.pool(P.cat)), n);
    }
    return got;
  }

  function startRound(items) {
    var n = items.length, ids = [], correct, i, tries = 0, same;
    correct = items.slice().sort(function (a, b) { return a.y - b.y; }).map(function (it) { return it.id; });
    do {
      ids = TV.shuffle(correct);
      same = true;
      for (i = 0; i < n; i++) { if (ids[i] !== correct[i]) { same = false; } }
      tries++;
    } while (same && tries < 8);
    var secs = n <= 4 ? 50 : 65;
    P.cur = { vid: 'r' + P.round + 'x' + Math.floor(Math.random() * 1e6).toString(36), ids: ids, correct: correct, secs: secs, deadline: now() + secs * 1000, sent: {} };
    P.answers = {};
    P.last = {};
    leftAt = {};
    P.phase = 'ask';
    var list = players();
    for (i = 0; i < list.length; i++) {
      if (list[i].gone) { continue; }
      ensure(list[i]);
      sendRound(list[i], secs, P.cur.vid);
    }
    save();
    scr.draw();
  }

  function ask() {
    if (!scr || !P) { return; }
    if (P.round >= P.rounds) { finale(); return; }
    P.round++;
    var items = pickRound(P.round <= 2 ? 4 : 5);
    for (var i = 0; i < items.length; i++) { P.used.push(items[i].id); }
    startRound(items);
  }

  /* после перезапуска приложения посреди раунда: тот же набор событий, таймер заново */
  function restartRound() {
    var items = [], i, it;
    for (i = 0; P.cur && i < P.cur.ids.length; i++) {
      it = T.byId(P.cur.ids[i]);
      if (it) { items.push(it); }
    }
    if (!P.cur || items.length !== P.cur.ids.length) { items = pickRound(P.round <= 2 ? 4 : 5); }
    TV.toast('Игра восстановлена — раунд начат заново', 3500);
    startRound(items);
  }

  function checkAll() {
    if (!scr || !P || P.phase !== 'ask' || !P.cur) { return; }
    var list = players(), need = 0, got = 0, i;
    for (i = 0; i < list.length; i++) {
      if (!P.cur.sent[list[i].id]) { continue; }
      if (P.answers[list[i].id]) { got++; need++; } else if (expected(list[i])) { need++; }
    }
    if (got > 0 && got >= need && !revealTimer) {
      revealTimer = TV.after(700, function () { revealTimer = null; reveal(); });
    }
  }

  function reveal() {
    if (!scr || !P || P.phase !== 'ask' || !P.cur) { return; }
    if (revealTimer) { revealTimer.stop(); revealTimer = null; }
    var correct = P.cur.correct, n = correct.length, id, a, hits, i, pts, list;
    P.last = {};
    for (id in P.scores) {
      if (!P.scores.hasOwnProperty(id)) { continue; }
      a = P.answers[id];
      if (!a) { P.last[id] = P.cur.sent[id] ? { none: true, pts: 0, hits: 0 } : null; continue; }
      hits = 0;
      for (i = 0; i < n; i++) { if (a.v[i] === correct[i]) { hits++; } }
      pts = hits + (hits === n ? BONUS : 0);
      P.scores[id].score += pts;
      P.scores[id].ms += a.ms;
      P.last[id] = { pts: pts, hits: hits, perfect: hits === n };
    }
    P.phase = 'reveal';
    save();
    list = players();
    for (i = 0; i < list.length; i++) {
      id = list[i].id;
      if (!P.cur.sent[id]) { continue; }
      a = P.last[id];
      room.update(id, {
        reveal: {
          correct: correct,
          result: !a || a.none ? 'bad' : a.perfect ? 'good' : a.hits > 0 ? 'neutral' : 'bad',
          title: !a || a.none ? 'Нет ответа' : a.perfect ? 'Безупречно!' : a.hits + ' из ' + n + ' на месте',
          text: !a || a.none ? 'Правильный порядок — ниже' : a.perfect ? '+' + a.pts + ' (с бонусом за точный порядок)' : '+' + a.pts
        },
        score: T.nPoints(points(id))
      });
    }
    scr.draw();
  }

  function finale() {
    P.phase = 'final';
    save();
    var rank = ranking(), i, r;
    for (i = 0; i < rank.length; i++) {
      r = rank[i];
      room.send(r.id, {
        type: 'message', header: 'Хронология · итоги', state: r.place === 1 ? 'good' : 'neutral',
        icon: r.place === 1 ? '★' : String(r.place),
        title: r.place === 1 ? 'Победа!' : r.place + '-е место',
        text: T.nPoints(r.score) + (rank.length > 1 ? '\nИгроков: ' + rank.length : '')
      });
    }
    scr.draw();
    TV.sfx('win');
  }

  function again() {
    var keep = {}, list = players(), i;
    for (i = 0; i < list.length; i++) { if (!list[i].gone) { keep[list[i].id] = { name: list[i].name, score: 0, ms: 0, at: (P.scores[list[i].id] || {}).at || now() }; } }
    P.scores = keep; P.round = 0; P.phase = 'lobby'; P.cur = null; P.answers = {}; P.last = {};
    save();
    room.send('all', { type: 'lobby', header: 'Хронология', text: 'Новая партия — смотри на экран телевизора' });
    scr.draw();
  }

  function closeRoom() {
    var r = room;
    room = null;
    P = null;
    TV.store.remove('party');
    if (r) { r.close(); }
    TV.back();
  }

  function partyCard(it, w, letter, open) {
    var c = TV.el('div', 'pt-card' + (open ? ' is-open' : ''));
    c.style.width = w + 'px';
    var head = TV.el('div', 'pt-card-head', null, c);
    TV.el('div', 'pt-card-letter', letter, head);
    /* год попадает на экран только в момент показа ответа */
    TV.el('div', 'pt-card-year', open ? T.yearNode(it.y) : null, head);
    TV.el('div', 'pt-card-text' + (it.t.length > 40 ? ' is-long' : ''), it.t, c);
    if (it.d && it.t.length <= 24) { TV.el('div', 'pt-card-sub', it.d, c); }
    return c;
  }
  T.partyCard = partyCard;

  /* ================================================================ экран */
  TV.screen('party', {
    render: function (root) {
      scr = this;
      this.root = root;
      this.info = null;
      this.ui = TV.layout(root, { sub: 'Игра с телефонами', hints: [['Назад', 'меню']] });
      this.codeChip = TV.el('div', 'tv-chip tv-chip--accent is-hidden', ['Комната', TV.el('b', '', '····')], this.ui.right);
      this.banner = TV.el('div', 'pt-banner is-hidden', '', this.ui.body);
      this.box = TV.el('div', 'tv-body', null, this.ui.body);
      P = TV.store.get('party', null);
      T.look(null);
      this.wait();
      connect();
    },

    onHide: function () {
      scr = null;
      revealTimer = null;
      if (room) { room.detach(); room = null; }
    },

    hints: function (list) { TV.hints(list, this.root); },

    paintLink: function () {
      var b = this.banner;
      if (link === 'reconnecting' || link === 'offline') {
        b.textContent = link === 'offline' ? 'Хаб не отвечает — ждём связи…' : 'Связь с хабом потеряна — переподключаемся…';
        b.classList.remove('is-hidden');
      } else {
        b.classList.add('is-hidden');
      }
      if (this.waitText && !this.info) {
        this.waitText.textContent = link === 'offline' ? 'Хаб не отвечает. Проверь, что домашний сервер включён, — мы продолжаем пробовать.' : 'Создаём комнату для игры…';
      }
    },

    wait: function () {
      var box = TV.clear(this.box);
      box.className = 'tv-body';
      var w = TV.el('div', 'pt-wait', null, box);
      TV.el('div', 'tv-eyebrow', 'Игра с телефонами', w);
      TV.el('h1', 'pt-h1', 'Подключаемся к хабу…', w);
      this.waitText = TV.el('p', 'pt-lead', 'Создаём комнату для игры…', w);
      var b = TV.button('Отмена', function () { TV.back(); }, 'tv-mt-3', { autofocus: true, id: 'main' });
      w.appendChild(b);
      this.hints([['OK', 'отмена'], ['Назад', 'меню']]);
      TV.focus('[data-id="main"]', true);
    },

    draw: function (quiet) {
      if (!P || !this.info) { return; }
      this.waitText = null;
      this.codeChip.querySelector('b').textContent = this.info.code;
      if (P.phase === 'lobby') { this.codeChip.classList.add('is-hidden'); } else { this.codeChip.classList.remove('is-hidden'); }
      if (this.tick) { this.tick.stop(); this.tick = null; }
      var box = TV.clear(this.box);
      box.className = 'tv-body';
      this.playersBox = null; this.statusLine = null;
      if (P.phase === 'lobby') { this.lobby(box); }
      else if (P.phase === 'ask') { this.ask(box); }
      else if (P.phase === 'reveal') { this.reveal(box, quiet); }
      else { this.finale(box); }
      this.paintPlayers();
      this.paintLink();
      TV.focus('[data-id="main"]', true);
    },

    /* --- лобби --- */
    lobby: function (box) {
      var self = this, info = self.info;
      var lob = TV.el('div', 'pt-lobby', null, box);
      var join = TV.el('div', 'pt-join', null, lob);
      TV.el('div', 'pt-join-cap', 'Наведи камеру телефона на код', join);
      var qr = TV.el('div', 'pt-qr', null, join);
      try { qr.appendChild(Party.qr(info.joinUrl, 372)); } catch (e) { /* без QR остаётся адрес и код */ }
      TV.el('div', 'pt-code', info.code, join);
      TV.el('div', 'pt-url', info.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + ' → код ' + info.code, join);

      var main = TV.el('div', 'pt-main', null, lob);
      TV.el('div', 'tv-eyebrow', 'Игра с телефонами', main);
      TV.el('h1', 'pt-h1', P.round ? 'Продолжим?' : 'Собираем компанию', main);
      TV.el('p', 'pt-lead', 'Каждый раунд все получают одни и те же события и расставляют их по порядку на своём телефоне. Очко за каждое событие на своём месте и ещё два — за безупречный порядок.', main);
      self.playersCap = TV.el('div', 'pt-players-cap', 'Игроки', main);
      self.playersBox = TV.el('div', 'pt-players', null, main);
      var act = TV.el('div', 'pt-actions', null, main);
      var start = TV.button('Начать игру', function () {
        var n = players().filter(active).length;
        if (!n) { TV.toast('Сначала подключите хотя бы один телефон'); return; }
        ask();
      }, 'tv-btn--primary', { autofocus: true, id: 'main' });
      act.appendChild(start);
      var hall = TV.button('Зал: ' + T.catName(P.cat), function () {
        var cats = T.cats(), i, idx = 0, k;
        for (i = 0; i < cats.length; i++) { if (cats[i].id === P.cat) { idx = i; } }
        for (k = 1; k <= cats.length; k++) {
          i = (idx + k) % cats.length;
          if (T.uniqueYears(T.pool(cats[i].id)).length >= 12) { P.cat = cats[i].id; break; }
        }
        P.used = [];
        hall.textContent = 'Зал: ' + T.catName(P.cat);
        TV.store.set('partyPrefs', { cat: P.cat, rounds: P.rounds }); save();
      }, '', { id: 'hall' });
      act.appendChild(hall);
      var rounds = TV.button('Раундов: ' + P.rounds, function () {
        P.rounds = P.rounds >= 8 ? 6 : P.rounds + 1;
        rounds.textContent = 'Раундов: ' + P.rounds;
        TV.store.set('partyPrefs', { cat: P.cat, rounds: P.rounds }); save();
      }, '', { id: 'rounds' });
      act.appendChild(rounds);
      self.hints([['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'закрыть комнату']]);
    },

    /* --- вопрос --- */
    cards: function (box, open) {
      var ids = P.cur.ids, n = ids.length, w = Math.floor((ROW_W - (n - 1) * ROW_GAP) / n), i, it, c;
      var row = TV.el('div', 'pt-row', null, box);
      this.cardEls = {};
      for (i = 0; i < n; i++) {
        it = T.byId(ids[i]) || { t: '…', y: 0 };
        c = partyCard(it, w, LETTERS[i], open);
        row.appendChild(c);
        var pos = open ? P.cur.correct.indexOf(ids[i]) : i;
        c.style.transform = 'translateX(' + pos * (w + ROW_GAP) + 'px)';
        this.cardEls[ids[i]] = c;
      }
      this.cardW = w;
      return row;
    },

    ask: function (box) {
      var self = this;
      var head = TV.el('div', 'pt-head', null, box);
      var text = TV.el('div', 'pt-head-text', null, head);
      TV.el('div', 'tv-eyebrow', 'Раунд ' + P.round + ' из ' + P.rounds + ' · ' + T.catName(P.cat), text);
      TV.el('h1', 'pt-h2', 'Расставьте события от раннего к позднему', text);
      TV.el('p', 'pt-lead', 'Отвечайте на телефонах. Очко за каждое событие на своём месте, +' + BONUS + ' за точный порядок.', text).style.marginTop = '10px';
      var timer = TV.el('div', 'pt-timer', null, head);
      var num = TV.el('div', 'tv-num tv-num--m', '', timer);
      var unit = TV.el('div', 'tv-small tv-dim', 'секунд', timer);
      self.cards(box, false);
      var bar = TV.el('div', 'tv-progress pt-bar', [TV.el('div', 'tv-progress-bar')], box);
      self.playersBox = TV.el('div', 'pt-status', null, box);
      var act = TV.el('div', 'pt-actions', null, box);
      act.appendChild(TV.button('Показать ответ', function () { reveal(); }, 'tv-btn--primary', { autofocus: true, id: 'main' }));
      self.statusLine = TV.el('div', 'tv-text tv-dim', '', act);
      self.statusLine.style.marginLeft = '36px';
      self.statusLine.style.alignSelf = 'center';
      self.hints([['OK', 'показать ответ, не дожидаясь'], ['Назад', 'прервать игру']]);
      var lastTick = -1;
      function tick() {
        if (!P || P.phase !== 'ask' || !P.cur) { return; }
        var ms = P.cur.deadline - now(), left = Math.max(0, Math.ceil(ms / 1000));
        num.textContent = String(left);
        unit.textContent = T.plural(left, 'секунда', 'секунды', 'секунд');
        bar.style.setProperty('--p', String(Math.max(0, Math.min(1, ms / (P.cur.secs * 1000)))));
        if (left <= 10) {
          num.classList.add('is-urgent'); bar.classList.add('is-urgent');
          if (left !== lastTick && left > 0) { TV.sfx('tick'); }
        }
        lastTick = left;
        if (ms <= -GRACE_MS) { reveal(); }
      }
      self.tick = TV.every(250, tick);
      tick();
      checkAll();
    },

    /* --- ответ и таблица --- */
    reveal: function (box, quiet) {
      var self = this, last = P.round >= P.rounds;
      var head = TV.el('div', 'pt-head', null, box);
      var text = TV.el('div', 'pt-head-text', null, head);
      TV.el('div', 'tv-eyebrow', 'Раунд ' + P.round + ' из ' + P.rounds + ' · правильный порядок', text);
      TV.el('h1', 'pt-h2', 'Вот как было на самом деле', text);
      var act = TV.el('div', 'pt-actions', null, head);
      act.appendChild(TV.button(last ? 'К итогам' : 'Следующий раунд', function () { ask(); }, 'tv-btn--primary', { autofocus: true, id: 'main' }));
      self.cards(box, !!quiet);
      var board = TV.el('div', 'pt-board' + (quiet ? '' : ' is-hidden'), null, box);
      self.board(board);
      self.hints([['OK', last ? 'итоги' : 'следующий раунд'], ['Назад', 'прервать игру']]);
      if (quiet) { return; }
      var correct = P.cur.correct, w = self.cardW, els = self.cardEls;
      TV.after(700, function () {
        for (var i = 0; i < correct.length; i++) { if (els[correct[i]]) { els[correct[i]].style.transform = 'translateX(' + i * (w + ROW_GAP) + 'px)'; } }
        TV.sfx('move');
      });
      function open(i) {
        TV.after(1600 + i * 420, function () {
          var el = els[correct[i]], it = T.byId(correct[i]);
          if (el) {
            if (it) { el.querySelector('.pt-card-year').appendChild(T.yearNode(it.y)); }
            el.classList.add('is-open');
          }
          TV.sfx('tick');
        });
      }
      for (var i = 0; i < correct.length; i++) { open(i); }
      TV.after(1600 + correct.length * 420 + 200, function () {
        board.classList.remove('is-hidden');
        board.classList.add('tv-anim-rise');
        TV.sfx('good');
      });
    },

    board: function (board) {
      var rank = ranking(), max = 8, i, r, l, a, delta;
      for (i = 0; i < rank.length && i < (rank.length > max ? max - 1 : max); i++) {
        r = rank[i];
        a = P.last[r.id];
        l = TV.el('div', 'pt-line' + (r.place === 1 && r.score > 0 ? ' is-top' : '') + (r.online ? '' : ' is-off'), null, board);
        TV.el('div', 'pt-line-place', String(r.place), l);
        TV.el('div', 'pt-line-name', r.name, l);
        delta = !a ? '' : a.none ? 'нет ответа' : a.perfect ? '★ +' + a.pts : '+' + a.pts;
        TV.el('div', 'pt-line-delta' + (!a || !a.pts ? ' is-zero' : ''), delta, l);
        TV.el('div', 'pt-line-score', String(r.score), l);
      }
      if (rank.length > max) { TV.el('div', 'pt-more', 'и ещё ' + (rank.length - max + 1) + ' — на телефонах у каждого свой счёт', board); }
    },

    /* --- финал --- */
    finale: function (box) {
      var rank = ranking(), i, r;
      var fin = TV.el('div', 'pt-final', null, box);
      var pod = TV.el('div', 'pt-podium', null, fin);
      var slots = [rank[1], rank[0], rank[2]], cls = ['pt-pod--2', 'pt-pod--1', 'pt-pod--3'], num = ['2', '1', '3'];
      for (i = 0; i < 3; i++) {
        r = slots[i];
        var col = TV.el('div', 'pt-pod ' + cls[i] + (r ? '' : ' is-hidden'), null, pod);
        TV.el('div', 'pt-pod-name', r ? r.name : '', col);
        var sc = TV.el('div', 'pt-pod-score', r ? String(r.score) : '', col);
        if (r) { TV.el('small', '', T.plural(r.score, 'очко', 'очка', 'очков'), sc); }
        TV.el('div', 'pt-pod-block', num[i], col);
      }
      var side = TV.el('div', 'pt-final-side', null, fin);
      TV.el('div', 'tv-eyebrow', 'Итоги · ' + P.rounds + ' ' + T.plural(P.rounds, 'раунд', 'раунда', 'раундов'), side);
      TV.el('h1', 'pt-h1', rank.length ? (rank.length > 1 && rank[1].place === 1 ? 'Ничья наверху!' : 'Победа: ' + rank[0].name) : 'Игра окончена', side);
      var rest = TV.el('div', 'pt-rest', null, side);
      for (i = 3; i < rank.length && i < 8; i++) {
        r = rank[i];
        var l = TV.el('div', 'pt-line' + (r.online ? '' : ' is-off'), null, rest);
        TV.el('div', 'pt-line-place', String(r.place), l);
        TV.el('div', 'pt-line-name', r.name, l);
        TV.el('div', 'pt-line-score', String(r.score), l);
      }
      if (rank.length > 8) { TV.el('div', 'pt-more', 'и ещё ' + (rank.length - 8), rest); }
      side.appendChild(TV.button('Сыграть ещё раз', function () { again(); }, 'tv-btn--primary tv-btn--wide', { autofocus: true, id: 'main' }));
      side.appendChild(TV.button('Закрыть комнату', function () { closeRoom(); }, 'tv-btn--wide', { id: 'close' }));
      this.hints([['▲ ▼', 'выбор'], ['OK', 'нажать'], ['Назад', 'закрыть комнату']]);
    },

    paintPlayers: function () {
      var box = this.playersBox;
      if (!box || !P) { return; }
      TV.clear(box);
      var list = players(), n = 0, done = 0, need = 0, i, p, c;
      for (i = 0; i < list.length; i++) {
        p = list[i];
        if (p.gone) { continue; }
        n++;
        c = TV.el('div', 'pt-chip' + (active(p) ? '' : ' is-off'), [TV.el('i'), p.name], box);
        if (P.phase === 'ask' && P.cur) {
          if (P.answers[p.id]) { c.classList.add('is-done'); TV.el('b', '', '✓', c); done++; need++; }
          else if (P.cur.sent[p.id] && expected(p)) { need++; }
        } else if (P.phase === 'lobby' && points(p.id)) {
          TV.el('span', 'pt-sc', String(points(p.id)), c);
        }
      }
      if (!n) { TV.el('div', 'pt-empty', P.phase === 'lobby' ? 'Пока никого. Первый игрок появится здесь, как только введёт код.' : 'Все игроки отключились', box); }
      if (this.playersCap) { this.playersCap.textContent = n ? 'Игроки · ' + n : 'Игроки'; }
      if (this.statusLine) { this.statusLine.textContent = 'Ответили: ' + done + ' из ' + need; }
    },

    onKey: function (key) {
      if (key !== K.BACK) { return false; }
      if (!this.info || !P) { TV.back(); return true; }
      if (P.phase === 'final') { closeRoom(); return true; }
      var n = players().filter(function (p) { return !p.gone; }).length;
      if (P.phase === 'lobby' && !n && !P.round) { closeRoom(); return true; }
      TV.dialog({
        title: P.phase === 'lobby' ? 'Закрыть комнату?' : 'Прервать игру?',
        text: P.phase === 'lobby' ? 'Телефоны отключатся, код перестанет работать.' : 'Партия закончится без итогов, комната закроется.',
        buttons: [{ label: P.phase === 'lobby' ? 'Остаться' : 'Играть дальше', primary: true }, { label: P.phase === 'lobby' ? 'Закрыть' : 'Прервать', onPick: closeRoom }]
      });
      return true;
    }
  });

  /* для тестов */
  T.party = function () { return P; };

  T.start();
})();
