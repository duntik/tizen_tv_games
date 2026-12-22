/* «Кодовые имена» — the game with phones: room on the party hub, lobby with teams and captains, the board on the TV,
   the key on the captains' phones, clues, guesses (phones or the remote), reveal, rounds, match, result.

   Secrecy: the key (who owns which word) lives only in G.R.key — JS memory and TV.store. The TV DOM shows the colour
   of a card only after it is opened (and the full key only on the result screen); only captains' phones get key views.

   Phones: every phone always shows the view that viewFor(id) derives from the game state. sync() sends it only when it
   changed, with a fresh id (a page nonce + counter), so a TV restart never reuses an old id. */
(function () {
  'use strict';
  var S = CN;
  var el = TV.el;

  var room = null, info = null, G = null, listener = null, hubStatus = 'connected';
  var U = {};       /* player id -> phone UI state: {page, confirm, step, draft, err, warn, tries} */
  var cur = {};     /* player id -> {id, kind, sig} of the view sent last */
  var NONCE = Math.random().toString(36).slice(2, 6), seq = 0;

  function fresh(code) {
    return { code: code, phase: 'lobby', players: {}, order: [], caps: { r: null, b: null }, wins: { r: 0, b: 0 },
             roundNo: 0, target: S.cfg.target, fest: S.mode === 'fest', started: false, R: null, lastFirst: null };
  }
  function save() { if (G) { TV.store.set('party', G); } }
  function call(name, a, b) { if (listener && listener[name]) { listener[name](a, b); } }

  S.party = {
    state: function () { return G; },
    room: function () { return room; },
    inGame: function () { return !!(G && G.started); },
    resumable: function () {
      var g = TV.store.get('party', null);
      return g && g.started && g.code ? g : null;
    },
    ui: function () { return U; }
  };

  /* ---------------------------------------------------------------- players */
  function entries() {
    var out = [], i, e;
    if (!G) { return out; }
    for (i = 0; i < G.order.length; i++) { e = G.players[G.order[i]]; if (e) { out.push(e); } }
    return out;
  }
  function present() { return entries().filter(function (e) { return !e.gone; }); }
  function online(id) { var p = room && room.player(id); return !!(p && p.online); }
  function name(id) { return id && G.players[id] ? G.players[id].name : '?'; }
  function members(t) { return present().filter(function (e) { return e.team === t; }); }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) { e = G.players[hp.id] = { id: hp.id, name: hp.name, team: null, gone: false }; G.order.push(hp.id); }
    e.name = hp.name;
    e.gone = false;
    return e;
  }
  function drop(id) {
    delete G.players[id]; delete U[id]; delete cur[id];
    var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); }
    if (G.caps.r === id) { G.caps.r = null; }
    if (G.caps.b === id) { G.caps.b = null; }
  }
  function isCap(id) { return !!id && (G.caps.r === id || G.caps.b === id); }
  function smaller() { return members('r').length <= members('b').length ? 'r' : 'b'; }
  function setTeam(id, t) {
    var e = G.players[id];
    if (!e || e.team === t) { return; }
    if (isCap(id)) { G.caps[e.team] = null; }
    e.team = t;
    fixCaps();
  }
  function makeCap(id) {
    var e = G.players[id];
    if (!e) { return; }
    if (!e.team) { e.team = smaller(); }
    G.caps[e.team] = id;
    G.caps[S.other(e.team)] = G.caps[S.other(e.team)] === id ? null : G.caps[S.other(e.team)];
  }
  /* every team with members has a present captain who is in that team */
  function fixCaps() {
    for (var i = 0; i < 2; i++) {
      var t = S.TEAMS[i], c = G.caps[t], m = members(t);
      if (c && (!G.players[c] || G.players[c].gone || G.players[c].team !== t)) { c = G.caps[t] = null; }
      if (!c && m.length && (G.started || G.phase !== 'lobby')) { G.caps[t] = m[0].id; }
    }
  }
  function teamOf(id) { return G.players[id] ? G.players[id].team : null; }
  function ui(id) { return U[id] || (U[id] = { page: 0, confirm: null, step: null, draft: null, err: null, warn: null, tries: 0 }); }

  /* ------------------------------------------------------------ phone views */
  function gameTitle() { return G && G.fest ? 'Новогодние имена' : 'Кодовые имена'; }
  function scoreStr() { return G.wins.r + ' : ' + G.wins.b; }
  function word(i) { return S.cap(G.R.words[i]); }
  function wordsOf(color) {
    var R = G.R, out = [], i;
    for (i = 0; i < 25; i++) { if (R.key[i] === color && !R.open[i]) { out.push(word(i)); } }
    return out;
  }
  function trap() { return S.trapName(G.R.variant); }
  function clueStr(R) { return R.clue ? (R.clue.word ? R.clue.word.toUpperCase() : 'ВСЛУХ') + ' · ' + S.numText(R.clue.num) : ''; }
  function keyLine(t) {
    var mine = wordsOf(t), theirs = wordsOf(S.other(t)), calm = wordsOf('n'), a = wordsOf('a');
    return 'ВАШИ (' + mine.length + '): ' + mine.join(', ').toUpperCase() + '. Чужие: ' + theirs.join(', ') + '. Мирные: ' + calm.join(', ') +
           '. ' + trap() + ': ' + a.join(', ') + '.';
  }
  function keyText(t) {
    var mine = wordsOf(t), theirs = wordsOf(S.other(t)), calm = wordsOf('n'), a = wordsOf('a');
    return 'ВАШИ · осталось ' + mine.length + '\n' + mine.join(' · ') +
           '\n\n' + S.TEAM[S.other(t)].name.toUpperCase() + ' · ' + theirs.length + '\n' + theirs.join(' · ') +
           '\n\nМИРНЫЕ ЖИТЕЛИ\n' + (calm.length ? calm.join(' · ') : '—') +
           (a.length ? '\n\n' + trap().toUpperCase() + ' — НЕ ТРОГАТЬ\n' + a.join(' · ') : '');
  }
  function guessOptions(id, t) {
    var R = G.R, u = ui(id), items = [], i;
    for (i = 0; i < 25; i++) { if (!R.open[i]) { items.push({ id: 'w:' + i, text: word(i), color: S.TEAM[t].color }); } }
    var extras = R.made >= 1 ? 1 : 0;
    var pg = S.page(items, u.page, extras);
    u.page = pg.page;
    var out = pg.items.slice();
    if (pg.pages > 1) { out.push({ id: 'more', text: 'Ещё ▶ ' + (pg.page + 1) + '/' + pg.pages, color: 'yellow' }); }
    if (extras) { out.push({ id: 'end', text: 'Закончить ход', color: 'gray' }); }
    return { options: out, pg: pg };
  }
  function triesText(R) {
    return R.left === -1 ? 'Попыток: без счёта' : 'Попыток: ' + R.left;
  }

  /* -> {kind, view} for one player, from the game state */
  function viewFor(id) {
    var e = G.players[id], t = e && e.team, R = G.R, u = ui(id), T = t ? S.TEAM[t] : null;
    var base = { header: t ? T.name + (isCap(id) ? ' · капитан' : '') : gameTitle() };
    if (G.started) { base.score = scoreStr(); }
    function mk(kind, v) { for (var k in base) { if (base.hasOwnProperty(k) && v[k] === undefined) { v[k] = base[k]; } } return { kind: kind, view: v }; }

    if (G.phase === 'lobby' || !R) {
      var opts = [{ id: 'r', text: 'Красные', color: 'red' }, { id: 'b', text: 'Синие', color: 'blue' }];
      opts.push(isCap(id) ? { id: 'uncap', text: 'Не хочу быть капитаном', color: 'gray' } : { id: 'cap', text: 'Хочу быть капитаном', color: 'yellow' });
      return mk('team', { type: 'choice', title: t ? 'Ты в команде «' + T.name + '»' + (isCap(id) ? ' · капитан' : '') : 'Выбери команду',
        text: t ? 'Можно поменять, пока не начали. Капитан видит ключ и придумывает подсказки.' : 'Нажми на цвет. Капитан команды видит ключ и придумывает подсказки.',
        options: opts });
    }
    if (G.phase === 'over') {
      var won = t && R.winner === t;
      var mo = matchOver();
      return mk('over', { type: 'message', state: t ? (won ? 'good' : 'bad') : 'neutral', icon: t ? (won ? '★' : '✕') : '•',
        title: R.winner ? (t ? (won ? 'Победа!' : 'Победа ' + S.TEAM[R.winner].of) : 'Победа ' + S.TEAM[R.winner].of) : 'Раунд прерван',
        text: (R.winner ? S.howText(R) + '.\n' : '') + (mo ? 'Матч окончен: ' : 'Счёт матча: ') + 'красные ' + G.wins.r + ' — синие ' + G.wins.b +
              (mo ? '' : '\nСледующий раунд начнётся с телевизора.') });
    }
    if (!t) {
      return mk('wait', { type: 'message', icon: '…', title: 'Раунд уже идёт', text: 'Ведущий добавит тебя в команду с телевизора.' });
    }
    var mine = R.turn === t, other = S.TEAM[S.other(t)];
    if (isCap(id)) {
      if (R.phase === 'clue' && mine) {
        if (u.step === 'warn' && u.warn) {
          return mk('warn', { type: 'choice', title: S.clueError(u.warn),
            text: 'Однокоренные слова и части слов с поля давать нельзя. Если проверка ошиблась — отправь всё равно.',
            options: [{ id: 'edit', text: 'Другое слово', color: 'blue' }, { id: 'force', text: 'Отправить «' + S.cap(u.warn.word) + '»', color: 'gray' }] });
        }
        if (u.step === 'num' && u.draft) {
          var n = S.remaining(R, t), o = [], k;
          for (k = 1; k <= Math.min(6, n); k++) { o.push({ id: String(k), text: String(k), color: T.color }); }
          o.push({ id: 'inf', text: '∞ без счёта', color: 'yellow' });
          o.push({ id: 'back', text: 'Другое слово', color: 'gray' });
          return mk('num', { type: 'choice', title: '«' + S.cap(u.draft) + '» — сколько слов?',
            text: 'Ваши (' + n + '): ' + wordsOf(t).join(', '), options: o });
        }
        return mk('clue', { type: 'text', title: u.err ? u.err : 'Твоя подсказка · ' + T.name, text: keyLine(t),
          placeholder: 'Например: море 2', max: 24, button: 'Дальше', tries: u.tries });
      }
      return mk('key', { type: 'message', icon: '\ud83d\udd11',
        title: R.phase === 'guess' ? (mine ? 'Подсказка: ' + clueStr(R) : 'Ход ' + other.of + ': ' + clueStr(R))
                                   : (mine ? 'Твой ход' : 'Капитан ' + other.of + ' думает'),
        text: keyText(t) });
    }
    if (R.phase === 'guess' && mine) {
      if (u.confirm !== null && u.confirm !== undefined && !R.open[u.confirm]) {
        return mk('conf', { type: 'choice', title: 'Открыть «' + word(u.confirm) + '»?', text: 'Подсказка: ' + clueStr(R) + '. ' + triesText(R) + '.',
          options: [{ id: 'yes', text: 'Да, открыть', color: T.color }, { id: 'no', text: 'Нет, назад', color: 'gray' }] });
      }
      var go = guessOptions(id, t);
      return mk('words', { type: 'choice', title: 'Подсказка: ' + clueStr(R),
        text: triesText(R) + '. Обсудите вслух — и нажмите слово.' + (go.pg.pages > 1 ? ' Слова ' + (go.pg.page + 1) + ' из ' + go.pg.pages + '.' : ''),
        options: go.options });
    }
    if (R.phase === 'clue' && mine) {
      return mk('wait', { type: 'message', icon: '…', title: 'Капитан думает',
        text: name(G.caps[t]) + ' придумывает подсказку. Смотрите на поле на экране — скоро ваш ход.' });
    }
    return mk('wait', { type: 'message', icon: other.short.charAt(0), title: 'Ход ' + other.of,
      text: R.phase === 'guess' ? 'Подсказка соперников: ' + clueStr(R) + '.\nСлушайте, о чём они спорят.' : 'Их капитан придумывает подсказку.' });
  }

  function sync(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), sig = v.kind + JSON.stringify(v.view), c = cur[id];
    if (!force && c && c.sig === sig) { return; }
    var view = v.view;
    delete view.tries;
    view.id = 'v' + NONCE + '-' + (++seq);
    cur[id] = { id: view.id, kind: v.kind, sig: sig };
    room.send(id, view);
  }
  function syncAll() { var l = present(); for (var i = 0; i < l.length; i++) { sync(l[i].id); } }
  S.party.viewFor = function (id) { return viewFor(id); };
  S.party.sent = function () { return cur; };

  /* -------------------------------------------------------------------- room */
  function openRoom() {
    if (room) { return; }
    hubStatus = 'connected';
    room = Party.host({ game: S.GAME, title: S.mode === 'fest' ? 'Новогодние кодовые имена' : 'Кодовые имена' }, {
      onReady: function (i) {
        info = i;
        var saved = TV.store.get('party', null);
        if (i.resumed && saved && saved.code === i.code && saved.players) { G = saved; S.mode = G.fest ? 'fest' : 'normal'; }
        else { G = fresh(i.code); }
        cur = {}; U = {};
        save();
        call('ready');
      },
      onJoin: function (p) {
        if (!G) { return; }
        var isNew = !G.players[p.id];
        var e = ensure(p);
        if (isNew) {
          TV.sfx('ok');
          if (G.phase !== 'lobby' && G.R) {
            e.team = smaller();
            fixCaps();
            TV.toast(e.name + ' — в команде «' + S.TEAM[e.team].name + '»', 2600);
          }
        }
        save();
        sync(p.id, true);
        call('players', e, isNew);
      },
      onRejoin: function (p) { if (G && G.players[p.id]) { call('players'); } },
      onLeave: function (p) {
        if (!G || !G.players[p.id]) { return; }
        if (p.gone) { gone(p.id); }
        call('players');
      },
      onPlayers: function (list) {
        if (!G) { return; }
        var here = {}, i, all;
        for (i = 0; i < list.length; i++) { here[list[i].id] = 1; ensure(list[i]); }
        all = entries();
        for (i = 0; i < all.length; i++) { if (!here[all[i].id]) { if (!G.started) { drop(all[i].id); } else { all[i].gone = true; } } }
        fixCaps();
        save();
        call('players');
      },
      onEvent: function (p, ev) {
        if (!G || !G.players[p.id]) { return; }
        F.onEvent(G.players[p.id], ev);
      },
      onStatus: function (s) { hubStatus = s; call('status', s); },
      onError: function (err) {
        if (err && err.code === 'room_lost') {
          TV.toast('Комната пропала на хабе — создаём новую. Игрокам нужно войти заново.', 4000);
          info = null;
          G = fresh(null);
          cur = {}; U = {};
          call('lost');
        } else if (err && err.code === 'replaced') {
          TV.toast('Эта комната открыта на другом экране', 3500);
        }
      }
    });
  }
  function closeRoom() {
    if (room) { try { room.close(); } catch (e) { /* ignore */ } }
    room = null; info = null; G = null; listener = null; cur = {}; U = {};
    TV.store.remove('party');
  }
  function gone(id) {
    var e = G.players[id], wasCap = isCap(id), t = e.team;
    if (!G.started) { drop(id); } else { e.gone = true; }
    if (wasCap) { G.caps[t] = null; }
    fixCaps();
    if (wasCap && G.R && G.phase === 'round' && G.caps[t]) {
      TV.toast('Новый капитан ' + S.TEAM[t].of + ': ' + name(G.caps[t]), 3200);
    }
    save();
    syncAll();
    call('paint');
  }
  function kick(id) {
    if (room) { room.kick(id); }
    gone(id);
  }
  function stat(fn) { var st = TV.store.get('stats', {}) || {}; fn(st); TV.store.set('stats', st); }
  function matchOver() { return !!G && (G.wins.r >= G.target || G.wins.b >= G.target); }
  S.party.matchOver = matchOver;

  /* ------------------------------------------------------------ teams check */
  function readiness() {
    var r = members('r').length, b = members('b').length, free = present().filter(function (e) { return !e.team; }).length;
    var total = r + b + free;
    if (total < 4) { return { ok: false, text: total ? 'Нужно ещё ' + (4 - total) + ' — играют от четырёх' : 'Наведи камеру телефона на QR-код' }; }
    /* the unassigned are placed into the smaller team at the start: check the result */
    while (free > 0) { if (r <= b) { r++; } else { b++; } free--; }
    if (r < S.MIN_TEAM || b < S.MIN_TEAM) { return { ok: false, text: 'В каждой команде нужно хотя бы двое' }; }
    return { ok: true, text: 'Можно начинать' };
  }
  function placeFree() {
    var l = present(), i;
    for (i = 0; i < l.length; i++) { if (!l[i].team) { l[i].team = smaller(); } }
  }
  function rotateCaps() {
    for (var i = 0; i < 2; i++) {
      var t = S.TEAMS[i], m = members(t), c = G.caps[t], k = -1, j;
      for (j = 0; j < m.length; j++) { if (m[j].id === c) { k = j; } }
      if (m.length) { G.caps[t] = m[(k + 1) % m.length].id; }
    }
  }

  /* ------------------------------------------------------------- round flow
     Lives here (not in a screen) so that phone events are handled under dialogs and sub-screens too. */
  var F = {
    startRound: function () {
      placeFree();
      if (!readiness().ok) { return false; }
      if (!G.started) { G.started = true; G.target = S.cfg.target; G.wins = { r: 0, b: 0 }; G.roundNo = 0; G.fest = S.mode === 'fest'; }
      else if (S.cfg.rotate && G.roundNo > 0) { rotateCaps(); }
      fixCaps();
      var recentKey = 'recent', recent = TV.store.get(recentKey, []) || [];
      var variant = G.fest ? 'fest' : S.cfg.set;
      var first = G.lastFirst ? S.other(G.lastFirst) : null;
      var deal = S.deal({ variant: variant, recent: recent, first: first, festMix: S.cfg.festMix });
      G.lastFirst = deal.first;
      TV.store.set(recentKey, deal.words.concat(recent).slice(0, 400));
      G.roundNo++;
      G.R = S.newRound(G.roundNo, deal, { r: G.caps.r, b: G.caps.b }, S.cfg.timer);
      G.phase = 'round';
      U = {};
      save();
      syncAll();
      return true;
    },
    onEvent: function (e, ev) {
      var c = cur[e.id], R = G.R, id = e.id, u = ui(id), v = ev.value === null || ev.value === undefined ? '' : String(ev.value);
      if (!c || ev.view_id !== c.id) { return; }
      if (c.kind === 'team') {
        if (G.phase !== 'lobby') { return; }
        if (v === 'r' || v === 'b') { setTeam(id, v); }
        else if (v === 'cap') { makeCap(id); TV.sfx('ok'); }
        else if (v === 'uncap' && isCap(id)) { G.caps[e.team] = null; }
        save(); syncAll(); call('players');
        return;
      }
      if (G.phase !== 'round' || !R || R.phase === 'over') { return; }
      var t = e.team;
      if (c.kind === 'clue' && isCap(id) && R.turn === t && R.phase === 'clue') {
        var res = S.checkClue(v, S.visibleWords(R));
        u.err = null; u.warn = null;
        if (res.ok && res.num !== null) { F.clue(t, res.word, res.num, id); return; }
        if (res.ok) { u.step = 'num'; u.draft = res.word; }
        else if (res.canOverride) { u.step = 'warn'; u.warn = res; }
        else { u.err = S.clueError(res); u.tries++; TV.sfx('bad'); }
        sync(id, true);
        return;
      }
      if (c.kind === 'warn' && isCap(id) && R.turn === t && R.phase === 'clue') {
        if (v === 'force' && u.warn) { u.step = 'num'; u.draft = u.warn.word; } else { u.step = null; u.draft = null; }
        u.warn = null;
        sync(id, true);
        return;
      }
      if (c.kind === 'num' && isCap(id) && R.turn === t && R.phase === 'clue') {
        if (v === 'back' || !u.draft) { u.step = null; u.draft = null; sync(id, true); return; }
        F.clue(t, u.draft, v === 'inf' ? -1 : Math.max(1, Math.min(9, parseInt(v, 10) || 1)), id);
        return;
      }
      if (c.kind === 'words' && !isCap(id) && R.turn === t && R.phase === 'guess') {
        if (v === 'more') { u.page++; sync(id, true); return; }
        if (v === 'end') { if (R.made >= 1) { F.endTurn(id); } else { sync(id, true); } return; }
        var idx = parseInt(v.slice(2), 10);
        if (v.indexOf('w:') !== 0 || isNaN(idx) || R.open[idx]) { sync(id, true); return; }
        if (S.cfg.confirm) {
          u.confirm = idx;
          R.pending = { idx: idx, by: id };
          save(); sync(id, true); call('paint');
        } else { F.pick(idx, id); }
        return;
      }
      if (c.kind === 'conf' && !isCap(id) && R.turn === t && R.phase === 'guess') {
        var ci = u.confirm;
        u.confirm = null;
        if (R.pending && R.pending.by === id) { R.pending = null; }
        if (v === 'yes' && ci !== null && !R.open[ci]) { F.pick(ci, id); return; }
        save(); sync(id, true); call('paint');
      }
    },
    clue: function (t, wordText, num, by) {
      var R = G.R;
      if (R.phase !== 'clue' || R.turn !== t) { return; }
      S.setClue(R, wordText, num, by, !wordText);
      for (var k in U) { if (U.hasOwnProperty(k)) { U[k].step = null; U[k].draft = null; U[k].err = null; U[k].warn = null; U[k].page = 0; U[k].confirm = null; } }
      TV.sfx('ok');
      save();
      syncAll();
      call('clue');
    },
    pick: function (idx, by) {
      var R = G.R;
      var team = R.turn, res = S.pick(R, idx, by);
      if (!res) { return null; }
      for (var k in U) { if (U.hasOwnProperty(k)) { U[k].confirm = null; } }
      res.team = team;
      TV.sfx(res.color === 'a' ? 'bad' : (res.own ? 'good' : (res.color === 'n' ? 'tick' : 'bad')));
      if (res.winner) { F.finish(); }
      save();
      syncAll();
      call('reveal', res);
      return res;
    },
    endTurn: function () {
      var R = G.R;
      if (!R || R.phase === 'over') { return; }
      S.endTurn(R);
      for (var k in U) { if (U.hasOwnProperty(k)) { U[k].confirm = null; U[k].page = 0; U[k].step = null; } }
      save();
      syncAll();
      call('turn');
    },
    finish: function () {
      var R = G.R;
      G.wins[R.winner]++;
      stat(function (st) {
        st.rounds = (st.rounds || 0) + 1;
        st[R.winner] = (st[R.winner] || 0) + 1;
        if (R.how === 'trap') { st.trap = (st.trap || 0) + 1; }
      });
      G.phase = 'over';
    },
    abort: function () {
      if (!G || !G.R) { return; }
      G.R.phase = 'over'; G.R.winner = null;
      G.phase = 'over';
      save(); syncAll();
    },
    toLobby: function () {
      G.phase = 'lobby';
      G.R = null;
      if (matchOver()) { G.started = false; G.wins = { r: 0, b: 0 }; G.roundNo = 0; }
      U = {};
      save(); syncAll();
    },
    newMatch: function () {
      G.started = false; G.wins = { r: 0, b: 0 }; G.roundNo = 0; G.lastFirst = null; G.target = S.cfg.target;
      G.fest = S.mode === 'fest';
      return F.startRound();
    },
    spoken: function (num) {
      var R = G.R;
      if (!R || R.phase !== 'clue') { return; }
      F.clue(R.turn, null, num, null);
    },
    timeUp: function () {
      TV.toast('Время вышло — ход переходит', 2600);
      TV.sfx('bad');
      F.endTurn();
    },
    later: null
  };
  S.party.flow = F;
  S.party.readiness = function () { return G ? readiness() : { ok: false, text: '' }; };

  /* the turn timer: runs on a plain interval so that it keeps going under dialogs and sub-screens */
  window.setInterval(function () {
    if (!G || G.phase !== 'round' || !G.R) { return; }
    var R = G.R;
    if (R.phase === 'guess' && R.endsAt && !R.paused && Date.now() >= R.endsAt) { F.timeUp(); }
  }, 250);
  function pauseClock() { var R = G && G.R; if (R && R.endsAt && !R.paused) { R.leftMs = Math.max(0, R.endsAt - Date.now()); R.paused = true; save(); } }
  function resumeClock() { var R = G && G.R; if (R && R.paused) { if (R.endsAt) { R.endsAt = Date.now() + R.leftMs; } R.paused = false; save(); } }

  /* ================================================================== lobby */
  function chip(e) {
    var c = el('div', 'cn-player' + (online(e.id) ? '' : ' is-off') + (isCap(e.id) ? ' is-cap' : ''));
    el('i', 'cn-player-dot', null, c);
    el('span', 'cn-player-name', e.name, c);
    if (isCap(e.id)) { el('span', 'cn-player-cap', 'капитан', c); }
    else if (!online(e.id)) { el('span', 'cn-player-note', 'нет связи', c); }
    return c;
  }
  TV.screen('lobby', {
    render: function (root) {
      var self = this;
      root.classList.add('cn-lobby-screen');
      var ui2 = TV.layout(root, { sub: S.mode === 'fest' ? 'Новогодние · команды' : 'Команды',
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK на игроке', 'команда, капитан'], ['Назад', 'закрыть комнату']] });
      this.hubChip = el('div', 'tv-chip cn-hubchip is-ok', 'Хаб на связи', ui2.right);
      var wrap = el('div', 'cn-lobby', null, ui2.body);
      var join = el('div', 'cn-join', null, wrap);
      this.qrBox = el('div', 'cn-qr', null, join);
      el('div', 'tv-eyebrow', 'Код комнаты', join);
      this.codeEl = el('div', 'cn-code', '····', join);
      this.urlEl = el('div', 'cn-url', '', join);

      var right = el('div', 'cn-lobby-right', null, wrap);
      var head = el('div', 'cn-lobby-head', null, right);
      this.countEl = el('div', 'tv-h2', 'Игроки', head);
      this.noteEl = el('div', 'tv-text tv-dim', '', head);
      var teams = el('div', 'cn-lobby-teams', null, right);
      this.cols = {};
      for (var i = 0; i < 2; i++) {
        var t = S.TEAMS[i], col = el('div', 'cn-col cn-col--' + t, null, teams);
        var ch = el('div', 'cn-col-head', null, col);
        el('span', 'cn-col-name', S.TEAM[t].name, ch);
        this.cols[t] = { head: el('span', 'cn-col-n', '', ch), list: el('div', 'cn-col-list', null, col) };
      }
      this.freeRow = el('div', 'cn-free', null, right);
      var bottom = el('div', 'cn-lobby-bottom', null, right);
      this.optBtn = el('div', 'cn-optcard', null, bottom);
      this.optBtn.setAttribute('data-focus', '');
      this.optBtn.setAttribute('data-id', 'options');
      el('div', 'tv-eyebrow', 'Настройки игры', this.optBtn);
      this.optSum = el('div', 'cn-optcard-sum', '', this.optBtn);
      this.optBtn.addEventListener('click', function () { TV.go('options'); });
      var btns = el('div', 'cn-lobby-btns', null, bottom);
      this.startBtn = TV.button('Начать игру', function () { self.start(); }, 'tv-btn--primary cn-start', { id: 'start', autofocus: true });
      btns.appendChild(this.startBtn);
      this.randBtn = TV.button('Случайные команды', function () { self.randomTeams(); }, 'cn-rand', { id: 'random' });
      btns.appendChild(this.randBtn);
      this.couldStart = false;
      openRoom();
      if (info && G) { this.ready(); } else { this.paintOpts(); this.paintPlayers(); }
    },
    onShow: function () {
      listener = this;
      S.decor('game');
      if (info && G) { this.paintRoom(); this.paintPlayers(); }
      this.paintOpts();
      this.status(hubStatus);
    },
    onHide: function () { if (listener === this) { listener = null; } },
    ready: function () {
      this.paintRoom(); this.paintPlayers(); this.paintOpts();
      if (info.resumed && G.started) {
        if (G.phase === 'round' && G.R) { TV.toast('Раунд восстановлен — играем дальше', 3000); F.resumeAfterRestart(); TV.go('game'); }
        else if (G.phase === 'over' && G.R) { syncAll(); TV.go('result'); }
        else { syncAll(); TV.toast('Игра восстановлена', 2500); }
      }
    },
    players: function () { this.paintPlayers(); },
    paint: function () { this.paintPlayers(); },
    status: function (s) {
      this.hubChip.className = 'tv-chip cn-hubchip ' + (s === 'connected' ? 'is-ok' : 'is-down');
      this.hubChip.textContent = s === 'connected' ? 'Хаб на связи' : (s === 'offline' ? 'Хаб не отвечает — ждём…' : 'Связь с хабом потеряна…');
    },
    lost: function () { this.codeEl.textContent = '····'; TV.clear(this.qrBox); this.paintPlayers(); this.paintOpts(); },
    paintRoom: function () {
      if (!info || !info.code) { return; }
      this.codeEl.textContent = info.code;
      this.urlEl.textContent = 'или открой ' + String(info.joinUrl).replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + ' и введи код';
      TV.clear(this.qrBox);
      this.qrBox.appendChild(Party.qr(info.joinUrl, 340));
    },
    paintOpts: function () {
      this.optSum.textContent = S.optsSummary();
      var ph = G && G.started ? G.phase : 'lobby';
      this.startBtn.textContent = !G || !G.started ? 'Начать игру' : (G.phase === 'round' ? 'Вернуться в раунд ' + G.roundNo :
        (G.phase === 'over' ? 'К итогам раунда' : 'Раунд ' + (G.roundNo + 1)));
      this.randBtn.hidden = ph === 'round' || ph === 'over';
    },
    paintPlayers: function () {
      var self = this, list = G ? present() : [], i;
      var f = TV.focused(), keep = f && f.getAttribute('data-id'), wasPlayer = keep && keep.indexOf('p-') === 0;
      for (i = 0; i < 2; i++) { TV.clear(this.cols[S.TEAMS[i]].list); }
      TV.clear(this.freeRow);
      var rd = readiness();
      this.countEl.textContent = list.length ? 'Игроки · ' + list.length : 'Игроки';
      this.noteEl.textContent = G && G.started && G.phase !== 'lobby' ? 'Игра идёт: можно поменять команды и капитанов' : rd.text;
      var free = [];
      for (i = 0; i < list.length; i++) {
        (function (e) {
          var c = chip(e);
          c.setAttribute('data-focus', '');
          c.setAttribute('data-id', 'p-' + e.id);
          c.addEventListener('click', function () { self.playerMenu(e); });
          if (e.team) { self.cols[e.team].list.appendChild(c); } else { free.push(c); }
        })(list[i]);
      }
      for (i = 0; i < 2; i++) {
        var t = S.TEAMS[i], n = members(t).length;
        this.cols[t].head.textContent = n ? String(n) : '';
        if (!n) { el('div', 'cn-col-empty', list.length ? 'Пока никого' : 'Выбор команды — на телефоне', this.cols[t].list); }
      }
      if (free.length) {
        el('div', 'cn-free-label', 'Без команды:', this.freeRow);
        for (i = 0; i < free.length; i++) { this.freeRow.appendChild(free[i]); }
      } else if (!list.length) {
        el('div', 'cn-free-label', '1 · Wi-Fi дома   2 · камера на QR-код   3 · имя и цвет команды', this.freeRow);
      }
      var can = rd.ok || !!(G && G.started && G.phase !== 'lobby');
      S.disable(this.startBtn, !can);
      S.disable(this.randBtn, list.length < 2);
      if (TV.current().name !== 'lobby' || TV.dialogOpen()) { return; }
      var first = can && !this.couldStart;
      this.couldStart = can;
      if (first && TV.focus(this.startBtn, true)) { return; }
      if (wasPlayer && TV.focus('[data-id="' + keep + '"]', true)) { return; }
      var now = TV.focused();
      if (wasPlayer || !now || !document.body.contains(now) || now.hasAttribute('data-disabled')) {
        if (!(can && TV.focus(this.startBtn, true))) { TV.focus(this.optBtn, true); }
      }
    },
    playerMenu: function (e) {
      var self = this, mid = G.phase === 'round';
      function done(msg) { save(); syncAll(); self.paintPlayers(); if (msg) { TV.toast(msg); } }
      var b = [];
      if (e.team !== 'r') { b.push({ label: 'В красные', onPick: function () { setTeam(e.id, 'r'); fixCaps(); done(); } }); }
      if (e.team !== 'b') { b.push({ label: 'В синие', onPick: function () { setTeam(e.id, 'b'); fixCaps(); done(); } }); }
      if (!isCap(e.id)) { b.push({ label: 'Сделать капитаном', onPick: function () { makeCap(e.id); fixCaps(); done(e.name + ' — капитан ' + S.TEAM[e.team].of); } }); }
      b.push({ label: 'Удалить из игры', onPick: function () { kick(e.id); self.paintPlayers(); TV.toast(e.name + ' больше не в игре'); } });
      b.push({ label: 'Отмена', primary: true });
      TV.dialog({ title: e.name, text: (e.team ? 'Команда: ' + S.TEAM[e.team].name.toLowerCase() + (isCap(e.id) ? ', капитан' : '') + '.' : 'Пока без команды.') +
        (mid ? ' Идёт раунд: новый капитан сразу получит ключ.' : ''), buttons: b });
    },
    randomTeams: function () {
      var l = present(), ids = l.map(function (e) { return e.id; }), tm = S.randomTeams(ids), i;
      for (i = 0; i < tm.r.length; i++) { G.players[tm.r[i]].team = 'r'; }
      for (i = 0; i < tm.b.length; i++) { G.players[tm.b[i]].team = 'b'; }
      G.caps = { r: tm.r[0] || null, b: tm.b[0] || null };
      save(); syncAll(); this.paintPlayers();
      TV.sfx('ok');
      TV.toast('Команды перемешаны, капитаны выбраны');
    },
    start: function () {
      if (!G) { return; }
      if (G.started && G.phase === 'round') { TV.go('game'); return; }
      if (G.started && G.phase === 'over') { TV.go('result'); return; }
      if (!readiness().ok) { TV.toast(readiness().text); return; }
      if (F.startRound()) { TV.go('game'); }
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        if (G && G.started && (G.phase === 'round' || G.phase === 'over')) { this.start(); return true; }
        TV.dialog({ title: 'Закрыть комнату?', text: 'Телефоны отключатся, счёт этой игры пропадёт.',
          buttons: [{ label: 'Остаться', primary: true }, { label: 'Закрыть и выйти', onPick: function () { closeRoom(); TV.back(); } }] });
        return true;
      }
      return false;
    }
  });

  /* after a TV restart in the middle of a round: forget half-done phone steps, show everyone the current state */
  F.resumeAfterRestart = function () {
    cur = {}; U = {};
    if (G.R) { G.R.pending = null; if (G.R.paused) { resumeClock(); } }
    syncAll();
  };

  /* ================================================================== board */
  /* card words: the biggest size (44..28 px) at which the word fits its card on one line (two-word cards wrap) */
  S.fitCards = function (cards) {
    for (var i = 0; i < cards.length; i++) {
      var w = cards[i].wordEl, box = w.parentNode, two = w.textContent.indexOf(' ') > 0, size = two ? 34 : 44;
      w.style.whiteSpace = two ? 'normal' : 'nowrap';
      w.style.fontSize = size + 'px';
      var room2 = box.clientWidth - 20;
      while (size > 28 && (w.scrollWidth > room2 || w.offsetHeight > box.clientHeight - 24)) { size -= 2; w.style.fontSize = size + 'px'; }
      w.style.letterSpacing = w.scrollWidth > room2 ? '-.04em' : '';
    }
  };
  S.board = function (parent, R, opts) {
    var grid = el('div', 'cn-board' + (opts.mini ? ' cn-board--mini' : ''), null, parent), cards = [], i;
    for (i = 0; i < 25; i++) {
      var c = el('div', 'cn-card', null, grid), inner = el('div', 'cn-card-in', null, c);
      c.wordEl = el('span', 'cn-card-word', R.words[i].toUpperCase(), inner);
      c.idx = i;
      cards.push(c);
    }
    return { grid: grid, cards: cards };
  };
  /* show what is known: open cards get their colour; with `all` (result screen) every card does */
  S.paintCard = function (c, R, all) {
    var i = c.idx, open = R.open[i];
    c.className = 'cn-card' + (open ? ' is-open' : '') + (open || all ? ' cn-k-' + R.key[i] : '') + (all && !open ? ' is-unrevealed' : '') + (c.wasFlip ? ' is-flip' : '');
  };

  TV.screen('game', {
    render: function (root) {
      var self = this;
      if (!G || !G.R || G.phase !== 'round') { TV.after(0, function () { TV.back(); }); return; }
      root.classList.add('cn-game-screen');
      var R = G.R;
      this.ui = TV.layout(root, { sub: 'Раунд ' + R.n, hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть слово'], ['Назад', 'пауза']] });
      this.hubChip = el('div', 'tv-chip cn-hubchip is-down', '', this.ui.right);
      this.hubChip.hidden = true;
      el('div', 'tv-chip cn-matchchip', ['Матч до ' + G.target, el('b', 'cn-mr', String(G.wins.r)), el('span', 'cn-colon', ':'), el('b', 'cn-mb', String(G.wins.b))], this.ui.right);
      el('div', 'tv-chip', ['Код', el('b', '', G.code || '')], this.ui.right);
      var wrap = el('div', 'cn-game', null, this.ui.body);
      this.b = S.board(wrap, R, {});
      for (var i = 0; i < 25; i++) {
        (function (c) {
          c.addEventListener('click', function () { self.hostPick(c.idx); });
        })(this.b.cards[i]);
      }
      var panel = el('div', 'cn-panel', null, wrap);
      var teams = el('div', 'cn-teams', null, panel);
      this.teamEl = {};
      for (var k = 0; k < 2; k++) {
        var t = S.TEAMS[k], box = el('div', 'cn-team cn-team--' + t, null, teams);
        el('div', 'cn-team-name', S.TEAM[t].name, box);
        this.teamEl[t] = { box: box, n: el('div', 'cn-team-n', '', box), cap: el('div', 'cn-team-cap', '', box) };
      }
      this.turnEl = el('div', 'cn-turn', '', panel);
      var clue = el('div', 'cn-clue', null, panel);
      this.clueBox = clue;
      this.clueLabel = el('div', 'cn-clue-label', '', clue);
      this.clueWord = el('div', 'cn-clue-word', '', clue);
      this.clueNum = el('div', 'cn-clue-num', '', clue);
      this.clueNote = el('div', 'cn-clue-note', '', clue);
      this.timerEl = el('div', 'cn-timer', '', panel);
      this.btns = el('div', 'cn-panel-btns', null, panel);
      this.endBtn = TV.button('Закончить ход', function () { self.hostEnd(); }, 'cn-end', { id: 'end' });
      this.btns.appendChild(this.endBtn);
      this.spokenBtn = TV.button('Подсказка вслух', function () { self.spoken(); }, 'cn-spoken', { id: 'spoken' });
      this.btns.appendChild(this.spokenBtn);
      this.pauseBtn = TV.button('Пауза', function () { self.pause(); }, '', { id: 'pause', autofocus: true });
      this.btns.appendChild(this.pauseBtn);
      this.paint();
    },
    onShow: function () {
      var self = this;
      if (!G || !G.R || G.phase !== 'round') { return; }
      listener = this;
      S.decor('game');
      S.fitCards(this.b.cards);
      this.paint();
      this.status(hubStatus);
      TV.every(250, function () { self.tick(); });
    },
    onHide: function () { if (listener === this) { listener = null; } },
    status: function (s) {
      this.hubChip.hidden = s === 'connected';
      this.hubChip.textContent = s === 'offline' ? 'Хаб не отвечает' : 'Связь с хабом…';
    },
    players: function () { this.paint(); },
    clue: function () { this.paint(); this.clueBox.classList.remove('tv-anim-pop'); void this.clueBox.offsetWidth; this.clueBox.classList.add('tv-anim-pop'); },
    turn: function () { this.paint(); },
    lost: function () { TV.back(); },
    reveal: function (res) {
      var c = this.b.cards[res.idx];
      c.wasFlip = true;
      this.paint();
      if (TV.focused() === c || !TV.focused()) { this.refocus(); }
      if (res.winner) {
        TV.after(2300, function () { if (G && G.phase === 'over') { TV.replace('result'); } });
      } else if (res.endTurn) {
        TV.toast(res.color === 'a' ? '' : (res.own ? 'Попытки кончились — ход ' + S.TEAM[S.other(res.team)].to : (res.color === 'n' ? 'Мирный житель — ход переходит' : 'Это агент соперников — ход переходит')), 2400);
      }
    },
    paint: function () {
      if (!G || !G.R) { return; }
      var R = G.R, i, t, guess = R.phase === 'guess', T = S.TEAM[R.turn];
      for (i = 0; i < 25; i++) {
        var c = this.b.cards[i];
        S.paintCard(c, R, false);
        var can = guess && !R.open[i];
        if (can) { c.setAttribute('data-focus', ''); c.removeAttribute('data-disabled'); } else { c.removeAttribute('data-focus'); }
        c.setAttribute('data-id', 'c' + i);
        c.classList.toggle('is-pending', !!(R.pending && R.pending.idx === i));
      }
      for (i = 0; i < 2; i++) {
        t = S.TEAMS[i];
        var left = S.remaining(R, t);
        this.teamEl[t].n.textContent = String(left);
        this.teamEl[t].cap.textContent = name(G.caps[t]);
        this.teamEl[t].box.classList.toggle('is-turn', R.turn === t);
      }
      this.turnEl.className = 'cn-turn cn-turn--' + R.turn;
      this.turnEl.textContent = 'Ход ' + T.of;
      this.clueBox.className = 'cn-clue cn-clue--' + R.turn + (guess ? ' is-guess' : ' is-wait');
      if (guess) {
        this.clueLabel.textContent = R.clue.spoken ? 'Подсказка сказана вслух' : 'Подсказка капитана';
        this.clueWord.textContent = R.clue.word ? R.clue.word.toUpperCase() : '—';
        this.clueNum.textContent = S.numText(R.clue.num);
        this.clueNote.textContent = (R.left === -1 ? 'Попыток без счёта' : 'Осталось попыток: ' + R.left) +
          (R.pending ? ' · ' + name(R.pending.by) + ' выбирает «' + S.cap(R.words[R.pending.idx]) + '»' : '');
      } else {
        this.clueLabel.textContent = 'Капитан ' + name(G.caps[R.turn]);
        this.clueWord.textContent = 'думает';
        this.clueNum.textContent = '';
        this.clueNote.textContent = 'Подсказка придёт с телефона капитана';
      }
      this.endBtn.hidden = !guess;
      S.disable(this.endBtn, !guess || R.made < 1);
      this.spokenBtn.hidden = guess;
      this.timerEl.hidden = !(guess && R.endsAt);
      this.tick();
      this.refocus();
    },
    refocus: function () {
      if (TV.dialogOpen() || TV.current().name !== 'game') { return; }
      var f = TV.focused();
      if (f && document.body.contains(f) && f.hasAttribute('data-focus') && !f.hasAttribute('data-disabled') && f.offsetParent !== null) { return; }
      var R = G.R;
      if (R.phase === 'guess') {
        for (var i = 0; i < 25; i++) { if (!R.open[i]) { TV.focus(this.b.cards[i], true); return; } }
      }
      TV.focus(this.pauseBtn, true);
    },
    tick: function () {
      var R = G && G.R;
      if (!R || !R.endsAt || R.phase !== 'guess') { return; }
      var ms = R.paused ? R.leftMs : R.endsAt - Date.now();
      this.timerEl.textContent = S.clock(ms);
      this.timerEl.classList.toggle('is-urgent', ms <= 10000);
    },
    hostPick: function (idx) {
      var R = G.R;
      if (R.phase !== 'guess' || R.open[idx]) { return; }
      TV.dialog({ title: 'Открыть «' + S.cap(R.words[idx]) + '»?', text: 'Подсказка: ' + clueStr(R) + '.',
        buttons: [{ label: 'Открыть', primary: true, onPick: function () { if (G.R && G.R.phase === 'guess') { F.pick(idx, null); } } }, { label: 'Отмена' }] });
    },
    hostEnd: function () {
      if (G.R.phase === 'guess' && G.R.made >= 1) { F.endTurn(); TV.toast('Ход переходит ' + S.TEAM[G.R.turn].to, 2000); }
    },
    spoken: function () {
      var R = G.R, row = el('div', 'cn-numrow'), dlg = null, k;
      if (R.phase !== 'clue') { return; }
      function key(label, n) {
        var b = el('div', 'tv-key cn-numkey', label, row);
        b.setAttribute('data-focus', '');
        b.setAttribute('data-id', 'n' + label);
        b.addEventListener('click', function () { if (dlg) { dlg.close(); } F.spoken(n); });
        return b;
      }
      for (k = 1; k <= 6; k++) { key(String(k), k); }
      key('∞', -1);
      row.firstChild.setAttribute('data-autofocus', '');
      dlg = TV.dialog({ title: 'Подсказка вслух', wide: true,
        text: 'Капитан ' + S.TEAM[R.turn].of + ' говорит слово вслух, а здесь выбери, на сколько слов подсказка.', content: row,
        buttons: [{ label: 'Отмена' }] });
    },
    pause: function () {
      var R = G.R, self = this;
      pauseClock();
      var b = [{ label: 'Продолжить', primary: true, onPick: resumeClock }];
      if (R.phase === 'guess') { b.push({ label: 'Передать ход', onPick: function () { resumeClock(); F.endTurn(); } }); }
      b.push({ label: 'Команды и капитаны', onPick: function () { resumeClock(); TV.back(); } });
      b.push({ label: 'Прервать раунд', onPick: function () {
        TV.dialog({ title: 'Прервать раунд?', text: 'Раунд не засчитается никому.', buttons: [{ label: 'Нет', primary: true, onPick: resumeClock },
          { label: 'Прервать', onPick: function () { F.abort(); TV.replace('result'); } }], onClose: resumeClock });
      } });
      TV.dialog({ title: 'Пауза', text: 'Раунд ' + R.n + ' · ход ' + S.TEAM[R.turn].of + (R.endsAt ? ' · таймер остановлен' : ''), buttons: b, onClose: resumeClock });
      return self;
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { this.pause(); return true; }
      return false;
    }
  });

  /* ================================================================= result */
  TV.screen('result', {
    render: function (root) {
      var self = this;
      if (!G || !G.R || G.phase !== 'over') { TV.after(0, function () { TV.back(); }); return; }
      root.classList.add('cn-result-screen');
      var R = G.R, mo = matchOver(), w = R.winner, i;
      var ui2 = TV.layout(root, { sub: 'Раунд ' + R.n + ' · итоги', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['Назад', 'к командам']] });
      el('div', 'tv-chip', ['Код', el('b', '', G.code || '')], ui2.right);
      var wrap = el('div', 'cn-game cn-result', null, ui2.body);
      this.b = S.board(wrap, R, {});
      for (i = 0; i < 25; i++) { S.paintCard(this.b.cards[i], R, true); }
      var p = el('div', 'cn-panel cn-result-panel', null, wrap);
      if (mo) { el('div', 'tv-eyebrow', 'Матч окончен', p); }
      el('div', 'cn-result-title' + (w ? ' cn-result-title--' + w : ''), w ? (mo ? 'Матч за ' + S.TEAM[w].ins : 'Победа ' + S.TEAM[w].of) : 'Без победителя', p);
      if (w) { el('p', 'cn-result-how', S.howText(R), p); }
      var score = el('div', 'cn-score', null, p);
      el('div', 'cn-score-team cn-score-team--r', [el('b', '', String(G.wins.r)), 'красные'], score);
      el('div', 'cn-score-sep', ':', score);
      el('div', 'cn-score-team cn-score-team--b', [el('b', '', String(G.wins.b)), 'синие'], score);
      var best = S.bestClue(R);
      if (best) {
        el('div', 'cn-best', [el('span', 'cn-best-label', 'Лучшая подсказка'),
          el('b', 'cn-best-word cn-best--' + best.team, (best.word ? best.word.toUpperCase() : 'ВСЛУХ') + ' · ' + S.numText(best.num)),
          el('span', 'cn-best-who', (best.by ? name(best.by) + ' · ' : '') + best.own + ' ' + S.plural(best.own, 'слово', 'слова', 'слов') + ' за ход')], p);
      }
      el('div', 'cn-result-note', 'Штриховка — не открытые слова', p);
      var btns = el('div', 'cn-panel-btns', null, p);
      btns.appendChild(TV.button(mo ? 'Новый матч' : 'Следующий раунд', function () { self.next(mo); }, 'tv-btn--primary', { id: 'next', autofocus: true }));
      btns.appendChild(TV.button('Команды', function () { F.toLobby(); TV.back(); }, '', { id: 'lobby' }));
      if (w) { TV.sfx('win'); }
    },
    onShow: function () { listener = this; S.decor('game'); if (this.b) { S.fitCards(this.b.cards); } },
    onHide: function () { if (listener === this) { listener = null; } },
    next: function (newMatch) {
      if (newMatch) { if (F.newMatch()) { TV.replace('game'); } else { F.toLobby(); TV.back(); TV.toast(readiness().text); } return; }
      if (F.startRound()) { TV.replace('game'); } else { F.toLobby(); TV.back(); TV.toast(readiness().text); }
    },
    paint: function () {},
    onKey: function (key) {
      if (key === TV.KEY.BACK) { F.toLobby(); TV.back(); return true; }
      return false;
    }
  });
})();
