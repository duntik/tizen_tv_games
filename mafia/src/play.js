/* «Мафия» — the game with phones: room on the party hub, lobby, dealing, night (every living player has two list
   steps), dawn, last words, speeches with nominations, votes with tie rules, the end with all roles and a timeline.
   The TV is the host. Secrets (roles, picks, notes) live only in G (memory + TV.store), never in the TV DOM before
   the final reveal (or before a player leaves the game, if «Роли выбывших» is on). */
(function () {
  'use strict';
  var A = Mf, M = Mafia, el = TV.el;
  var room = null, G = null, hubStatus = 'connected';
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {};      /* pid -> {id, key, kind, text, meta} of the view the TV sent last */
  var seq = 0;
  var DEFENSE_SECS = 30, DAWN_MS = 4000, REPORT_MS = 6500, VERDICT_MS = 7000, NIGHT_MIN_MS = 10000;

  function fresh(code) {
    return { code: code, phase: 'lobby', players: {}, order: [], fest: A.mode === 'fest', started: false, games: 0 };
  }
  function save() { if (G) { TV.store.set('party', G); } }
  function now() { return Date.now(); }

  A.party = {
    state: function () { return G; },
    room: function () { return room; },
    inGame: function () { return !!(G && G.started && G.phase !== 'lobby' && G.phase !== 'end'); },
    count: function () { return G ? present().length : 0; },
    resumable: function () {
      var g = TV.store.get('party', null);
      return g && g.started && g.phase !== 'lobby' && g.phase !== 'end' ? g : null;
    },
    cur: function () { return cur; },
    tick: function () { tick(); }
  };
  A.phaseName = function (g) {
    if (!g) { return ''; }
    if (g.phase === 'deal') { return 'раздача ролей'; }
    if (g.phase === 'night') { return 'ночь ' + g.no; }
    return 'день ' + g.no;
  };

  /* ---------------------------------------------------------------- players */
  function entries() {
    var out = [], i;
    if (!G) { return out; }
    for (i = 0; i < G.order.length; i++) { if (G.players[G.order[i]]) { out.push(G.players[G.order[i]]); } }
    return out;
  }
  function present() { return entries().filter(function (e) { return !e.gone; }); }
  function nm(id) { return G.players[id] ? G.players[id].name : '?'; }
  function T() { return M.theme(G.theme || A.themeId()); }
  function inGame(id) { return !!(G.roles && G.roles[id]); }
  function isAlive(id) { return !!(G.alive && G.alive.indexOf(id) >= 0); }
  function roleOf(id) { return G.roles[id]; }
  function roleName(id) { return T().roles[roleOf(id)].name; }
  function roleCap(r) { return T().roles[r].name; }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) {
      e = G.players[hp.id] = { id: hp.id, name: hp.name, gone: false, spect: !!(G.started && G.phase !== 'lobby' && G.phase !== 'end') };
      G.order.push(hp.id);
    }
    e.name = hp.name;
    e.gone = false;
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }
  function online(id) { var p = room && room.player(id); return !!(p && p.online); }
  function seatOf(id) { return G.seats ? G.seats.indexOf(id) + 1 : G.order.indexOf(id) + 1; }

  /* --------------------------------------------------------------- phone views */
  function header() {
    if (!G || !G.started || G.phase === 'lobby') { return T().title; }
    if (G.phase === 'deal') { return T().title + ' · роли'; }
    return (G.phase === 'night' ? 'Ночь ' : 'День ') + G.no;
  }
  function plist(ids, me) {
    return ids.map(function (p) { return { id: 'P:' + p, text: (p === me ? nm(p) + ' (это ты)' : seatOf(p) + '. ' + nm(p)) }; });
  }
  function team(id) {
    var out = [], i;
    for (i = 0; i < G.alive.length; i++) {
      var p = G.alive[i];
      if (p !== id && M.isBlack(roleOf(p))) { out.push(nm(p) + (roleOf(p) === 'don' ? ' (' + roleCap('don') + ')' : '')); }
    }
    return out;
  }
  function mafiaPicks() {
    var out = [], i;
    for (i = 0; i < G.alive.length; i++) {
      var p = G.alive[i];
      if (!M.isBlack(roleOf(p))) { continue; }
      var pk = G.N.picks[p] || {};
      out.push(nm(p) + (pk.kill !== undefined ? (pk.kill ? ' → ' + nm(pk.kill) : ' → пропуск') : ' — думает'));
    }
    return out.join('; ');
  }
  function cardView(id, deal) {
    var r = roleOf(id), t = T(), desc = t.roles[r].desc, line;
    if (r === 'com' && G.opts.comShoot) { desc += ' После проверки можешь ещё и выстрелить.'; }
    if (M.isBlack(r)) {
      var mates = team(id);
      line = mates.length ? t.family + ': ' + mates.join(', ') : t.family + ': ты один (одна) против всех';
    } else {
      line = M.TEAM[r] === 'solo' ? 'Ты сам по себе' : 'Команда: ' + t.teams.town;
    }
    var notes = (G.notes[id] || []).slice(-3);
    var v = { type: 'card', hint: 'Твоя роль', word: t.roles[r].name, title: line, text: desc,
              sub: notes.length ? notes.join(' · ') : (isAlive(id) ? 'Здесь будут результаты твоих ночных ходов' : 'Ты вне игры'),
              warn: 'Никому не показывай!' };
    v.actions = deal ? [{ id: 'ok', text: 'Запомнил(а) — скрыть', color: 'green' }] : [{ id: 'hide', text: 'Скрыть роль', color: 'gray' }];
    return { key: (deal ? 'deal' : 'card') + '|' + (G.notes[id] || []).length + '|' + G.alive.length, view: v, kind: deal ? 'deal' : 'card' };
  }
  function restView(id, title, text, withNom) {
    var opts = [{ id: 'card', text: 'Моя роль', color: 'blue' }];
    if (withNom) { opts.push({ id: 'nom', text: 'Выставить на голосование', color: 'red' }); }
    return { key: 'rest|' + title + '|' + text + '|' + opts.length, view: { type: 'choice', title: title, text: text, options: opts }, kind: 'rest' };
  }
  function nightLeft() { return Math.max(5, Math.round((G.N.endsAt - now()) / 1000)); }
  function stepView(id) {
    var N = G.N, i = N.idx[id], kind = N.steps[id][i], t = T(), page = G.pg[id] || 0, err = N.err[id];
    var dummy = kind === 'sus' || kind === 'trust';
    /* the list never has yourself, so 7 others + the last button fit one page at 8 players; the Doctor's last
       button is «Себя» while the self-heal is unused (same number of buttons for everybody) */
    var skip = { id: 'skip', text: dummy ? 'Никого' : 'Пропустить ход', color: 'gray' };
    if (kind === 'heal' && !G.S.selfHealUsed && G.S.lastHeal !== id) { skip = { id: 'P:' + id, text: 'Себя (раз за игру)', color: 'gray' }; }
    var pg = M.page(plist(G.alive.filter(function (p) { return p !== id; }), id), page, skip);
    var text = t.ask[kind];
    var r = roleOf(id), mafia = M.isBlack(r);
    if (kind === 'kill') {
      var mates = team(id);
      text = mates.length ? t.ask.kill : t.ask.killSolo;
      if (mates.length) { text += ' Выбор: ' + mafiaPicks() + '.'; }
    } else if (mafia && N.intro && i === 0) {
      var m2 = team(id);
      text = (m2.length ? t.family + ': ' + m2.join(', ') + '. ' : '') + t.ask[kind];
    }
    if (pg.pages > 1) { text += ' Страница ' + (pg.page + 1) + ' из ' + pg.pages + '.'; }
    var title = err ? 'Нельзя: ' + err : 'Ночь ' + G.no + ' · ход ' + (i + 1) + ' из 2';
    return { key: 'step|' + G.no + '|' + i + '|' + pg.page + '|' + (err || '') + '|' + G.alive.length,
             view: { type: 'choice', title: title, text: text, options: pg.options, timer: { seconds: nightLeft() } },
             kind: 'step', meta: { page: pg.page, kind: kind }, live: kind === 'kill' };
  }
  function nomView(id) {
    var page = G.pg[id] || 0;
    var cands = G.alive.filter(function (p) { return p !== id && G.D.noms.indexOf(p) < 0; });
    var pg = M.page(plist(cands, id), page, { id: 'cancel', text: 'Отмена', color: 'gray' });
    return { key: 'nom|' + pg.page + '|' + G.D.noms.length + '|' + G.alive.length,
             view: { type: 'choice', title: 'Выставить на голосование', text: 'Кого? Выставить можно одного за день.' + (pg.pages > 1 ? ' Страница ' + (pg.page + 1) + ' из ' + pg.pages + '.' : ''), options: pg.options },
             kind: 'nom', meta: { page: pg.page } };
  }
  function voteView(id) {
    var V = G.V, page = G.pg[id] || 0, left = Math.max(3, Math.round((V.endsAt - now()) / 1000));
    if (V.kind === 'all') {
      return { key: 'all|' + V.round + '|' + V.ext, kind: 'vote',
               view: { type: 'choice', title: 'Выгнать всех?', text: 'Снова поровну: ' + V.cands.map(nm).join(', ') + '. Выгнать их всех?',
                       options: [{ id: 'yes', text: 'Да, всех', color: 'red' }, { id: 'no', text: 'Нет, пусть остаются', color: 'gray' }], timer: { seconds: left } } };
    }
    var cands = V.cands.filter(function (p) { return p !== id; });
    var pg = M.page(plist(cands, id), page, { id: 'none', text: 'Никого', color: 'gray' });
    return { key: 'vote|' + V.round + '|' + pg.page + '|' + V.ext + '|' + V.cands.length, kind: 'vote', meta: { page: pg.page },
             view: { type: 'choice', title: V.round > 1 ? 'Переголосование' : 'Голосование',
                     text: 'Кто покидает игру?' + (pg.pages > 1 ? ' Страница ' + (pg.page + 1) + ' из ' + pg.pages + '.' : ''),
                     options: pg.options, timer: { seconds: left } } };
  }
  function kamiView(id) {
    var page = G.pg[id] || 0;
    var pg = M.page(plist(G.alive.filter(function (p) { return p !== id; }), id), page, { id: 'none', text: 'Никого', color: 'gray' });
    return { key: 'kami|' + pg.page + '|' + G.alive.length, kind: 'kami', meta: { page: pg.page },
             view: { type: 'choice', title: roleCap('kami'), text: T().ask.kamiPick + (pg.pages > 1 ? ' Страница ' + (pg.page + 1) + ' из ' + pg.pages + '.' : ''),
                     options: pg.options, timer: { seconds: Math.max(5, Math.round((G.L.endsAt - now()) / 1000)) } } };
  }
  function msg(key, title, text, state, icon) {
    return { key: key + '|' + title + '|' + text, view: { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' }, kind: 'msg' };
  }
  function lastHead() { return G.phase === 'last' && G.L && G.L.queue.length ? G.L.queue[0] : null; }

  function viewFor(id) {
    var e = G.players[id], t = T();
    if (!G.started || G.phase === 'lobby') {
      return { key: 'lobby', view: { type: 'lobby', text: 'Ждём остальных. Когда все в сборе, ведущий раздаст роли с телевизора.' }, kind: 'lobby' };
    }
    if (!inGame(id) || (e && e.spect)) {
      return msg('spect', 'Партия уже идёт', 'Ты зритель: смотри на телевизор. В следующей партии ты с нами.', 'neutral', '☾');
    }
    if (G.phase === 'end') {
      var w = G.winner, mine = M.TEAM[roleOf(id)];
      var won = (w === 'town' && mine === 'town') || (w === 'mafia' && mine === 'mafia') || (w === 'maniac' && mine === 'solo');
      var neutral = w === 'draw' || w === 'stopped';
      return msg('end|' + w, w === 'stopped' ? 'Партия остановлена' : (w === 'draw' ? 'Ничья' : (won ? 'Победа!' : 'Поражение')),
                 'Ты — ' + roleName(id) + '. ' + t.win[w][0] + (/[!.]$/.test(t.win[w][0]) ? '' : '.') + ' Все роли — на телевизоре.', neutral ? 'neutral' : (won ? 'good' : 'bad'), won ? '★' : '');
    }
    var head = lastHead();
    if (!isAlive(id)) {
      if (head && head.id === id) {
        if (head.kami && !head.done) { return kamiView(id); }
        return msg('lastword|' + head.n, 'Твоё последнее слово', 'Скажи его вслух — все слушают. Потом можно только наблюдать.', 'neutral', '☾');
      }
      return msg('dead', 'Ты вне игры', 'Твоя роль: ' + roleName(id) + '. Теперь ты наблюдаешь — не подсказывай живым!', 'neutral', '☾');
    }
    if (G.cardOpen[id]) { return cardView(id, false); }
    switch (G.phase) {
      case 'deal':
        if (!G.ready[id]) { return cardView(id, true); }
        return restView(id, 'Роль запомнена', 'Ждём, пока все посмотрят свои роли. Скоро ночь.');
      case 'night':
        if (G.N.idx[id] < 2) { return stepView(id); }
        return restView(id, 'Ночь ' + G.no + ' · ход сделан', 'Город спит. Жди утра и не показывай экран соседям.');
      case 'speech':
        if (G.pg[id] !== undefined && G.nomPick[id]) { return nomView(id); }
        var D = G.D, sp = D.order[D.i];
        if (sp === id) {
          var opts = [{ id: 'done', text: 'Закончить речь', color: 'green' }];
          if (D.kind === 'talk' && G.opts.nominate === 'nom') { opts.push({ id: 'nom', text: 'Выставить на голосование', color: 'red' }); }
          opts.push({ id: 'card', text: 'Моя роль', color: 'blue' });
          return { key: 'speak|' + D.kind + '|' + D.i + '|' + G.no, view: { type: 'choice', title: D.kind === 'defense' ? 'Твоё оправдание' : 'Твоя речь',
                   text: 'Говори — все слушают. Закончишь раньше — нажми «Закончить речь».', options: opts }, kind: 'speech' };
        }
        return restView(id, 'День ' + G.no + (D.kind === 'defense' ? ' · оправдания' : ' · обсуждение'), 'Кто говорит — на телевизоре. Слушай и ищи, кто врёт.',
                        D.kind === 'talk' && G.opts.nominate === 'nom');
      case 'vote':
        if (G.V.voters.indexOf(id) >= 0 && G.V.votes[id] === undefined) { return voteView(id); }
        if (G.V.votes[id] !== undefined) {
          var v = G.V.votes[id];
          return msg('voted|' + G.V.round, 'Голос принят', v === 'none' ? 'Ты голосуешь: никого.' : (v === 'yes' ? 'Ты за: выгнать всех.' : (v === 'no' ? 'Ты против.' : 'Твой голос: ' + nm(v) + '.')), 'neutral', '✓');
        }
        return restView(id, 'Голосование', 'Смотри на телевизор.');
      default:
        return restView(id, G.phase === 'dawn' ? 'Утро' : 'День ' + G.no, 'Смотри на телевизор. Результаты ночи — в твоей роли.');
    }
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    if (!force && c && c.key === v.key) {
      if (v.live && c.text !== v.view.text) { c.text = v.view.text; room.update(id, { text: v.view.text }); }
      return;
    }
    v.view.id = 'm' + SESSION + '-' + (++seq);
    cur[id] = { id: v.view.id, key: v.key, kind: v.kind, text: v.view.text, meta: v.meta || {} };
    room.send(id, v.view);
  }
  function pushAll() { var list = present(); for (var i = 0; i < list.length; i++) { push(list[i].id); } }

  /* -------------------------------------------------------------------- room */
  var listeners = [];
  function changed() {
    save();
    pushAll();
    for (var i = 0; i < listeners.length; i++) { listeners[i](); }
  }
  A.onChange = function (fn) { listeners.push(fn); };
  A.party.repaint = function () { for (var i = 0; i < listeners.length; i++) { listeners[i](); } };
  A.offChange = function (fn) { var i = listeners.indexOf(fn); if (i >= 0) { listeners.splice(i, 1); } };

  function openRoom() {
    if (room) { return; }
    hubStatus = 'connected';
    room = Party.host({ game: A.GAME, title: A.mode === 'fest' ? 'Новогодняя мафия' : (A.cfg.theme === 'kids' ? 'Волки' : 'Мафия') }, {
      onReady: function (i) {
        var saved = TV.store.get('party', null);
        if (i.resumed && saved && saved.code === i.code && saved.players) {
          G = saved; A.mode = G.fest ? 'fest' : 'normal';
        } else {
          if (saved && saved.started && saved.phase !== 'lobby' && saved.phase !== 'end') { TV.toast('Прошлая комната пропала на хабе — начинаем заново', 4000); }
          G = fresh(i.code);
        }
        G.code = i.code;
        G.joinUrl = i.joinUrl;
        cur = {};
        save();
        changed();
        if (G.started && G.phase !== 'lobby' && G.phase !== 'end') {
          var c = TV.current();
          if (c && c.name === 'lobby') { TV.go('game'); }
        }
      },
      onJoin: function (p) {
        if (!G) { return; }
        var isNew = !G.players[p.id];
        ensure(p);
        if (isNew) { TV.sfx('ok'); }
        changed();          /* pushes this player's current view unless it was already sent in this session */
      },
      onRejoin: function () { if (G) { changed(); } },
      onLeave: function (p) {
        if (!G || !G.players[p.id]) { return; }
        if (p.gone) { leave(p.id); return; }
        changed();
      },
      onPlayers: function (list) {
        if (!G) { return; }
        var here = {}, i, all;
        for (i = 0; i < list.length; i++) { here[list[i].id] = 1; ensure(list[i]); }
        all = entries();
        for (i = 0; i < all.length; i++) { if (!here[all[i].id]) { leave(all[i].id, true); } }
        changed();
      },
      onEvent: function (p, ev) { if (G && G.players[p.id]) { onEvent(p.id, ev); } },
      onStatus: function (s) { hubStatus = s; changed(); },
      onError: function (err) {
        if (err && err.code === 'room_lost') {
          TV.toast('Комната пропала на хабе — создаём новую. Игрокам нужно войти заново.', 4000);
          G = fresh(null); cur = {};
          changed();
        } else if (err && err.code === 'replaced') {
          TV.toast('Эта комната открыта на другом экране', 3500);
        }
      }
    });
  }
  function closeRoom() {
    if (room) { try { room.close(); } catch (e) { /* ignore */ } }
    room = null; G = null; cur = {};
    TV.store.remove('party');
  }
  A.party.open = openRoom;
  A.party.close = closeRoom;
  A.party.hubStatus = function () { return hubStatus; };

  /* a player left for good (pressed «Выйти» on the phone, or the host removed them) */
  function leave(id, quiet) {
    if (!G.players[id]) { return; }
    if (!G.started || G.phase === 'lobby' || G.phase === 'end' || !inGame(id)) { drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    if (isAlive(id)) {
      eliminate(id, 'left');
      log('day', nm(id) + ' выходит из игры (' + roleName(id) + ')');
      afterRemoval(id);
    }
    if (!quiet) { changed(); }
  }
  function kick(id) {
    if (room) { room.kick(id); }
    leave(id);
  }
  A.party.kick = kick;

  /* -------------------------------------------------------------- the game */
  function log(part, text) {
    var L = G.log, last = L[L.length - 1];
    if (!last || last.n !== G.no || last.part !== part) { last = { n: G.no, part: part, lines: [] }; L.push(last); }
    last.lines.push(text);
  }
  function eliminate(id, how) {
    var i = G.alive.indexOf(id);
    if (i < 0) { return; }
    G.alive.splice(i, 1);
    G.out[id] = { how: how, n: G.no };
    G.outOrder.push(id);
    delete G.cardOpen[id];
  }
  function timed(ms) { G.endsAt = now() + ms; G.paused = false; }
  function setPhase(p, ms) { G.phase = p; if (ms) { timed(ms); } else { G.endsAt = 0; } G.pg = {}; G.nomPick = {}; G.cardOpen = {}; }

  function startGame() {
    var list = present().filter(function (e) { return true; });
    var n = list.length, counts = A.countsFor(n), err = M.checkCounts(counts, n);
    if (n < M.MIN) { TV.sfx('bad'); TV.toast('Нужно хотя бы ' + M.MIN + ' игроков — сейчас ' + n); return false; }
    if (n > M.MAX) { TV.sfx('bad'); TV.toast('Не больше ' + M.MAX + ' игроков. Лишних можно исключить'); return false; }
    if (err) { TV.sfx('bad'); TV.toast(err); return false; }
    var ids = list.map(function (e) { return e.id; });
    for (var i = 0; i < list.length; i++) { list[i].spect = false; }
    G.started = true;
    G.fest = A.mode === 'fest';
    G.theme = A.themeId();
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    G.counts = counts;
    G.seats = ids.slice();
    G.roles = M.deal(ids, counts, Math.random);
    G.alive = ids.slice();
    G.out = {}; G.outOrder = [];
    G.notes = {}; G.cardOpen = {}; G.ready = {}; G.pg = {}; G.nomPick = {};
    G.S = {}; G.log = []; G.sus = {}; G.trust = {};
    G.no = 0; G.winner = null; G.paused = false;
    G.N = null; G.D = null; G.V = null; G.L = null; G.res = null; G.verdict = null;
    setPhase('deal');
    G.games = (G.games || 0) + 1;
    cur = {};
    changed();
    return true;
  }
  A.party.start = startGame;

  function startNight() {
    G.no++;
    var intro = G.no === 1 && G.opts.intro;
    G.N = { start: now(), intro: intro, steps: {}, idx: {}, picks: {}, at: {}, err: {} };
    for (var i = 0; i < G.alive.length; i++) {
      var id = G.alive[i];
      G.N.steps[id] = M.steps(roleOf(id), intro, G.opts.comShoot);
      G.N.idx[id] = 0;
      G.N.picks[id] = {};
    }
    G.cardOpen = {};
    setPhase('night', G.opts.night * 1000);
    G.N.endsAt = G.endsAt;
    A.cue('night');
    changed();
  }
  function nightDone() {
    for (var i = 0; i < G.alive.length; i++) { if (G.N.idx[G.alive[i]] < 2) { return false; } }
    return true;
  }
  function notesFor(res) {
    var t = T(), k, i;
    for (k in res.results) {
      if (!res.results.hasOwnProperty(k)) { continue; }
      for (i = 0; i < res.results[k].length; i++) {
        var r = res.results[k][i], s = 'Ночь ' + G.no + ': ';
        if (r.k === 'guest') { s += t.notes.guest; }
        else if (r.k === 'guarded') { s += t.notes.guarded; }
        else if (r.k === 'check') { s += nm(r.t) + ' — ' + (r.r ? t.black : t.blackNot); }
        else if (r.k === 'dcheck') { s += nm(r.t) + ' — ' + (r.r ? t.red : t.redNot); }
        else if (r.k === 'journ') { s += nm(r.t) + ' и ' + nm(r.t2) + ' — ' + (r.r ? 'из одной команды' : 'из разных команд'); }
        (G.notes[k] = G.notes[k] || []).push(s);
      }
    }
  }
  function gang() { return { city: 'Мафия', kids: 'Волки', fest: 'Гринчи' }[G.theme] || 'Мафия'; }
  function nightLog(res) {
    var i, e, t = T(), g = null, lines = 0, s;
    var who = { mafia: gang(), maniac: roleCap('maniac'), com: roleCap('com') + ' (выстрел)' };
    for (i = 0; i < res.events.length; i++) {
      e = res.events[i];
      s = null;
      if (e.k === 'block') { s = roleCap('beauty') + ' · в гостях: ' + nm(e.t); }
      else if (e.k === 'away') { s = who[e.by] + ' → ' + nm(e.t) + ' · не застали дома'; }
      else if (e.k === 'guarded') { g = e; continue; }
      else if (e.k === 'healed' || e.k === 'kill') {
        var guarded = g && e.t === g.g, victim = guarded ? g.t : e.t;
        s = who[e.by] + ' → ' + nm(victim) + ' · ';
        if (guarded) { s += roleCap('guard') + ' ' + nm(g.g) + ' принимает удар' + (e.k === 'healed' ? ' · спасение: ' + roleCap('doc') : ' и ' + t.nightOut); }
        else { s += e.k === 'healed' ? 'спасение: ' + roleCap('doc') : nm(e.t) + ' ' + t.nightOut + ' (' + roleName(e.t) + ')'; }
        g = null;
      }
      else if (e.k === 'miss') { s = gang() + ': промах — не договорились'; }
      else if (e.k === 'check') { s = roleCap('com') + ' · проверка: ' + nm(e.t) + ' — ' + (e.r ? t.black : t.blackNot); }
      else if (e.k === 'dcheck') { s = roleCap('don') + ' · проверка: ' + nm(e.t) + ' — ' + (e.r ? t.red : t.redNot); }
      else if (e.k === 'journ') { s = roleCap('journ') + ' · ' + nm(e.t) + ' и ' + nm(e.t2) + ' — ' + (e.r ? 'одна команда' : 'разные команды'); }
      if (s) { log('night', s); lines++; }
    }
    if (!lines) { log('night', G.N.intro ? 'Ночь знакомства' : 'Тихая ночь: никто никуда не ходил'); }
  }
  function resolveNight() {
    var picks = {}, k;
    for (k in G.N.picks) { if (G.N.picks.hasOwnProperty(k)) { picks[k] = G.N.picks[k]; } }
    var res = M.resolveNight({ alive: G.alive.slice(), roles: G.roles, picks: picks, at: G.N.at, intro: G.N.intro, unanimous: G.opts.unanimous, S: G.S });
    var deaths = [];
    for (var i = 0; i < res.deaths.length; i++) { deaths.push(res.deaths[i].id); }
    for (i = 0; i < deaths.length; i++) { eliminate(deaths[i], 'night'); }
    notesFor(res);
    nightLog(res);
    for (k in res.sus) { if (res.sus.hasOwnProperty(k)) { G.sus[k] = (G.sus[k] || 0) + res.sus[k]; } }
    for (k in res.trust) { if (res.trust.hasOwnProperty(k)) { G.trust[k] = (G.trust[k] || 0) + res.trust[k]; } }
    G.res = { deaths: deaths, prevented: res.prevented };
    G.beat = 0;
    setPhase('dawn', DAWN_MS);
    A.cue('morning');
    changed();
  }
  function dawnNext() {
    if (G.beat === 0) {
      G.beat = 1;
      timed(REPORT_MS + 2500 * G.res.deaths.length);
      A.cue(G.res.deaths.length ? 'death' : 'calm');
      changed();
      return;
    }
    var w = M.winner(G.alive, G.roles);
    if (w) { finish(w); return; }
    var q = [];
    if (G.opts.last === 'all') { for (var i = 0; i < G.res.deaths.length; i++) { q.push({ id: G.res.deaths[i], kind: 'night', n: (G.lastN = (G.lastN || 0) + 1) }); } }
    if (q.length) { startLast(q, 'speech'); } else { startSpeeches(); }
  }
  function startLast(queue, then) {
    G.L = { queue: queue, then: then };
    setPhase('last');
    timed(G.opts.lastSecs * 1000);
    G.L.endsAt = G.endsAt;
    changed();
  }
  function lastNext() {
    var head = G.L.queue.shift();
    if (head && head.kami && !head.done) { head.done = true; log('day', roleCap('kami') + ' ' + nm(head.id) + ' никого не забирает'); }
    if (G.L.queue.length) {
      timed(G.opts.lastSecs * 1000);
      G.L.endsAt = G.endsAt;
      G.pg = {};
      changed();
      return;
    }
    var w = M.winner(G.alive, G.roles);
    if (w) { finish(w); return; }
    if (G.L.then === 'speech') { startSpeeches(); } else { startNight(); }
  }
  function startSpeeches() {
    G.D = { kind: 'talk', order: M.speechOrder(G.seats, G.alive, G.no), i: 0, noms: [], nomBy: {} };
    setPhase('speech', G.opts.speech * 1000);
    changed();
  }
  function startDefense(ids) {
    G.D = { kind: 'defense', order: ids.slice(), i: 0, noms: G.D ? G.D.noms : [], nomBy: G.D ? G.D.nomBy : {} };
    setPhase('speech', DEFENSE_SECS * 1000);
    changed();
  }
  function speechNext() {
    var D = G.D;
    D.i++;
    while (D.i < D.order.length && !isAlive(D.order[D.i])) { D.i++; }
    if (D.i < D.order.length) {
      timed((D.kind === 'defense' ? DEFENSE_SECS : G.opts.speech) * 1000);
      G.pg = {}; G.nomPick = {};
      changed();
      return;
    }
    if (D.kind === 'defense') { startVote(G.V.next, G.V.round + 1, 'main'); return; }
    var cands = G.opts.nominate === 'nom' ? D.noms.filter(isAlive) : G.alive.slice();
    if (G.opts.nominate === 'nom') { log('day', D.noms.length ? 'Выставлены: ' + D.noms.map(nm).join(', ') : 'Никого не выставили'); }
    if (!cands.length) {
      G.verdict = { kind: 'none', reason: 'nonoms' };
      setPhase('verdict', 5000);
      changed();
      return;
    }
    startVote(cands, 1, 'main');
  }
  function startVote(cands, round, kind) {
    G.V = { kind: kind, cands: cands.filter(isAlive), round: round, votes: {}, voters: G.alive.slice(), ext: 0, prev: G.V ? G.V.cands : null };
    setPhase('vote', (kind === 'all' ? 20 : G.opts.vote) * 1000);
    G.V.endsAt = G.endsAt;
    A.cue('gavel');
    changed();
  }
  function voteDone() {
    for (var i = 0; i < G.V.voters.length; i++) { if (isAlive(G.V.voters[i]) && G.V.votes[G.V.voters[i]] === undefined) { return false; } }
    return true;
  }
  function closeVote() {
    var V = G.V, t = T(), d;
    if (V.kind === 'all') {
      var r = M.decideAll(V.votes);
      log('day', 'Выгнать всех (' + V.cands.map(nm).join(', ') + ')? За ' + r.yes + ', против ' + r.no);
      G.verdict = r.out ? { kind: 'out', ids: V.cands.slice(), all: true, yes: r.yes, no: r.no } : { kind: 'none', reason: 'allno', yes: r.yes, no: r.no };
    } else {
      d = M.decide(V.cands, V.votes);
      var parts = V.cands.filter(function (c) { return d.tally[c] > 0; }).map(function (c) { return nm(c) + ' ' + d.tally[c]; });
      if (d.tally.none) { parts.push('никого ' + d.tally.none); }
      log('day', (V.round > 1 ? 'Переголосование: ' : 'Голоса: ') + parts.join(' · '));
      G.verdict = { kind: d.kind, ids: d.ids || [], tally: d.tally, votes: V.votes, cands: V.cands.slice(), withNone: !!d.withNone };
      if (d.kind === 'tie') {
        var tie = G.opts.tie;
        var same = V.round > 1 && d.ids.length === V.cands.length;
        if (tie === 'none' || (tie === 'revote' && V.round >= 4)) { G.verdict.next = 'none'; }
        else if (tie === 'all') { G.verdict.next = 'allout'; }
        else if (same) { G.verdict.next = 'askall'; }
        else { G.verdict.next = 'defense'; }
      }
    }
    setPhase('verdict', VERDICT_MS);
    A.cue(G.verdict.kind === 'out' ? 'death' : 'gavel');
    changed();
  }
  function verdictNext() {
    var v = G.verdict, t = T(), i;
    if (v.kind === 'tie') {
      if (v.next === 'defense') { G.V.next = v.ids; startDefense(v.ids); return; }
      if (v.next === 'askall') { startVote(v.ids, G.V.round + 1, 'all'); return; }
      if (v.next === 'allout') { v.kind = 'out'; v.all = true; }
      else { log('day', t.noneOut); startNight(); return; }
    }
    if (v.kind === 'out') {
      var q = [];
      for (i = 0; i < v.ids.length; i++) {
        var id = v.ids[i];
        if (!isAlive(id)) { continue; }
        eliminate(id, 'day');
        log('day', nm(id) + ' ' + t.dayOut + ' (' + roleName(id) + ')');
        var kami = roleOf(id) === 'kami';
        if (G.opts.last !== 'off' || kami) { q.push({ id: id, kind: 'day', kami: kami, n: (G.lastN = (G.lastN || 0) + 1) }); }
      }
      v.kind = 'done';
      if (q.length) { startLast(q, 'night'); return; }
      var w = M.winner(G.alive, G.roles);
      if (w) { finish(w); return; }
      startNight();
      return;
    }
    if (v.reason !== 'nonoms') { log('day', t.noneOut); }
    startNight();
  }
  /* a player who left mid-game: fix whatever was waiting for them */
  function afterRemoval(id) {
    if (G.phase === 'speech' && G.D && G.D.order[G.D.i] === id) { G.D.i--; speechNext(); }
    if (G.phase === 'vote' && G.V) {
      delete G.V.votes[id];
      var ci = G.V.cands.indexOf(id);
      if (ci >= 0) { G.V.cands.splice(ci, 1); }
      if (!G.V.cands.length) { G.verdict = { kind: 'none', reason: 'nonoms' }; setPhase('verdict', 3000); }
    }
    if (G.phase === 'speech' && G.D) { var ni = G.D.noms.indexOf(id); if (ni >= 0) { G.D.noms.splice(ni, 1); } }
    var w = M.winner(G.alive, G.roles);
    if (w && G.phase !== 'deal') { finish(w); }
  }
  function finish(w) {
    G.winner = w;
    setPhase('end');
    G.endedAt = now();
    if (w !== 'stopped') {
      var st = TV.store.get('stats', {}) || {};
      st.games = (st.games || 0) + 1;
      st[w] = (st[w] || 0) + 1;
      TV.store.set('stats', st);
    }
    if (!G.log.length) { log(G.no ? 'night' : 'day', 'Партия остановлена в самом начале'); }
    TV.sfx('win');
    changed();
    var c = TV.current();
    if (c && c.name === 'game') { TV.replace('final'); }
  }
  A.party.finish = function () { finish(M.winner(G.alive, G.roles) || 'stopped'); };

  /* ------------------------------------------------------------ phone events */
  function onEvent(id, ev) {
    var c = cur[id];
    if (!c || ev.view_id !== c.id || !G.started) { return; }
    var v = String(ev.value), pid = v.indexOf('P:') === 0 ? v.slice(2) : null;
    if (pid && !G.players[pid]) { return; }
    switch (c.kind) {
      case 'rest':
        if (v === 'card') { G.cardOpen[id] = true; }
        else if (v === 'nom' && G.phase === 'speech') {
          if (G.D.nomBy[id]) { TV.toast(nm(id) + ': выставить можно одного за день', 2500); }
          else { G.nomPick[id] = true; G.pg[id] = 0; }
        }
        break;
      case 'card':
        delete G.cardOpen[id];
        break;
      case 'deal':
        G.ready[id] = true;
        break;
      case 'speech':
        if (v === 'done') { speechNext(); return; }
        if (v === 'card') { G.cardOpen[id] = true; }
        if (v === 'nom') { if (G.D.nomBy[id]) { TV.toast(nm(id) + ': выставить можно одного за день', 2500); } else { G.nomPick[id] = true; G.pg[id] = 0; } }
        break;
      case 'nom':
        if (v === 'more') { G.pg[id] = (c.meta.page || 0) + 1; }
        else if (v === 'cancel') { delete G.nomPick[id]; delete G.pg[id]; }
        else if (pid && G.phase === 'speech' && isAlive(pid) && !G.D.nomBy[id]) {
          if (G.D.noms.indexOf(pid) < 0) { G.D.noms.push(pid); }
          G.D.nomBy[id] = pid;
          delete G.nomPick[id]; delete G.pg[id];
          TV.sfx('ok');
        }
        break;
      case 'step':
        if (G.phase !== 'night' || !isAlive(id)) { return; }
        var N = G.N, i = N.idx[id], kind = N.steps[id][i];
        if (v === 'more') { G.pg[id] = (c.meta.page || 0) + 1; break; }
        var target = v === 'skip' ? null : pid;
        if (v !== 'skip' && (!pid || !isAlive(pid))) { return; }
        var why = M.allowed(kind, id, target, G.S, N.picks[id]);
        if (why) { N.err[id] = why; G.pg[id] = 0; break; }
        delete N.err[id];
        N.picks[id][kind] = target;
        if (kind === 'kill') { N.at[id] = ev.at || now(); }
        N.idx[id] = i + 1;
        delete G.pg[id];
        if (nightDone()) { G.endsAt = Math.max(now() + 2500, N.start + NIGHT_MIN_MS); }
        break;
      case 'vote':
        if (G.phase !== 'vote' || G.V.voters.indexOf(id) < 0 || G.V.votes[id] !== undefined || !isAlive(id)) { return; }
        if (v === 'more') { G.pg[id] = (c.meta.page || 0) + 1; break; }
        if (G.V.kind === 'all') { if (v !== 'yes' && v !== 'no') { return; } G.V.votes[id] = v; }
        else if (v === 'none') { G.V.votes[id] = 'none'; }
        else if (pid && G.V.cands.indexOf(pid) >= 0 && pid !== id) { G.V.votes[id] = pid; }
        else { return; }
        delete G.pg[id];
        if (voteDone()) { G.endsAt = Math.min(G.endsAt, now() + 1500); }
        break;
      case 'kami':
        var head = lastHead();
        if (!head || head.id !== id || !head.kami || head.done) { return; }
        if (v === 'more') { G.pg[id] = (c.meta.page || 0) + 1; break; }
        head.done = true;
        if (pid && isAlive(pid)) {
          eliminate(pid, 'kami');
          head.took = pid;
          log('day', roleCap('kami') + ' ' + nm(id) + ' ' + T().kamiTake + ': ' + nm(pid) + ' (' + roleName(pid) + ')');
          A.cue('death');
          if (G.opts.last !== 'off') { G.L.queue.splice(1, 0, { id: pid, kind: 'day', n: (G.lastN = (G.lastN || 0) + 1) }); }
        } else { log('day', roleCap('kami') + ' ' + nm(id) + ' никого не забирает'); }
        if (G.endsAt - now() < 6000) { timed(6000); }
        G.L.endsAt = G.endsAt;
        break;
      default:
        return;
    }
    changed();
    if (G.phase === 'deal') { var all = true; for (var k = 0; k < G.alive.length; k++) { if (!G.ready[G.alive[k]]) { all = false; } } if (all) { startNight(); } }
  }

  /* ------------------------------------------------------------------ clock */
  function tick() {
    if (!G || !G.started || G.paused || !G.endsAt || G.endsAt > now()) { return; }
    switch (G.phase) {
      case 'night': resolveNight(); break;
      case 'dawn': dawnNext(); break;
      case 'last': lastNext(); break;
      case 'speech': speechNext(); break;
      case 'vote': closeVote(); break;
      case 'verdict': verdictNext(); break;
    }
  }
  setInterval(tick, 250);
  A.party.pause = function () { if (G && !G.paused && G.endsAt) { G.left = Math.max(0, G.endsAt - now()); G.paused = true; changed(); } };
  A.party.resume = function () { if (G && G.paused) { G.endsAt = now() + G.left; G.paused = false; if (G.N && G.phase === 'night') { G.N.endsAt = G.endsAt; } changed(); } };
  A.party.extend = function (s) {
    if (!G || !G.endsAt) { return; }
    if (G.paused) { G.left += s * 1000; } else { G.endsAt += s * 1000; }
    if (G.phase === 'night') { G.N.endsAt = G.endsAt; }
    if (G.phase === 'vote') { G.V.endsAt = G.endsAt; G.V.ext++; }
    if (G.phase === 'last') { G.L.endsAt = G.endsAt; }
    changed();
  };
  A.party.skip = function () {   /* «Дальше» on the TV */
    if (!G) { return; }
    if (G.phase === 'deal') { startNight(); return; }
    if (G.paused) { A.party.resume(); }
    G.endsAt = now() - 1;
    tick();
  };
  A.party.left = function () { return !G || !G.endsAt ? 0 : (G.paused ? G.left : Math.max(0, G.endsAt - now())); };
  A.party.backToLobby = function () {
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } else { all[i].spect = false; } }
    G.phase = 'lobby'; G.started = false; G.roles = null; G.alive = []; G.endsAt = 0; G.paused = false;
    G.fest = A.mode === 'fest';
    cur = {};
    changed();
  };

  /* ================================================================ screens */
  function seatCard(id, parent) {
    var e = G.players[id], dead = inGame(id) && !isAlive(id);
    var c = el('div', 'mf-seat' + (dead ? ' is-out' : '') + (e && !online(id) && !e.gone ? ' is-offline' : ''), null, parent);
    el('div', 'mf-seat-n', String(seatOf(id)), c);
    var tx = el('div', 'mf-seat-text', null, c);
    el('div', 'mf-seat-name', nm(id), tx);
    var status = '';
    if (dead) { status = (G.opts.reveal || G.phase === 'end') ? roleName(id) : 'вне игры'; }
    else if (e && !online(id)) { status = 'нет связи'; }
    c.statusEl = el('div', 'mf-seat-status', status, tx);
    c.setAttribute('data-pid', id);
    return c;
  }

  /* -------------------------------------------------------------------- lobby */
  var LOBBY = {
    render: function (root) {
      var self = this;
      root.classList.add('mf-lobby-screen');
      var ui = TV.layout(root, { title: A.T().title, sub: 'Сбор игроков', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['Назад', 'выйти']] });
      this.chip = el('div', 'tv-chip mf-hubchip', '', ui.right);
      var wrap = el('div', 'mf-lobby', null, ui.body);
      var join = el('div', 'mf-panel mf-join', null, wrap);
      el('div', 'tv-eyebrow', 'Заходите с телефонов', join);
      this.qr = el('div', 'mf-qr', null, join);
      this.code = el('div', 'mf-code', '····', join);
      this.url = el('div', 'mf-url', '', join);
      var right = el('div', 'mf-lobby-right', null, wrap);
      this.head = el('div', 'mf-lobby-head', null, right);
      this.grid = el('div', 'mf-lobby-grid', null, right);
      this.comp = el('p', 'mf-comp', '', right);
      var row = el('div', 'tv-row mf-lobby-btns', null, right);
      this.bStart = TV.button('Раздать роли', function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      row.appendChild(TV.button('Настройки партии', function () { TV.go('options'); }, '', { id: 'opts' }));
      openRoom();
      if (G && G.started && G.phase !== 'lobby' && G.phase !== 'end') { TV.after(60, function () { if (TV.current().name === 'lobby') { TV.go('game'); } }); }
      this.paint();
    },
    onShow: function () { A.scene('game', 'dusk'); this.paint(); },
    onHide: function () {},
    start: function () {
      if (!room || !G || !G.code) { TV.toast('Комната ещё не готова'); return; }
      if (startGame()) { TV.go('game'); }
    },
    paint: function () {
      var self = this;
      if (!G) { this.chip.textContent = 'Создаём комнату…'; return; }
      var st = hubStatus;
      this.chip.className = 'tv-chip mf-hubchip' + (st === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = st === 'connected' ? 'Хаб на связи' : (st === 'reconnecting' ? 'Переподключаемся…' : 'Хаб не отвечает');
      if (G.code && this.qr.codeShown !== G.code && G.joinUrl) {
        TV.clear(this.qr);
        this.qr.appendChild(Party.qr(G.joinUrl, 330));
        this.qr.codeShown = G.code;
      }
      this.code.textContent = G.code || '····';
      this.url.textContent = G.joinUrl ? G.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + '  ·  код ' + (G.code || '') : '';
      var list = present(), n = list.length;
      TV.clear(this.head);
      el('div', 'tv-h2', n ? n + ' ' + M.plural(n, 'игрок', 'игрока', 'игроков') : 'Пока никого', this.head);
      el('div', 'mf-lobby-need', n < M.MIN ? 'Нужно от ' + M.MIN + ' до ' + M.MAX : (n > M.MAX ? 'Слишком много: не больше ' + M.MAX : 'Можно начинать'), this.head);
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.grid);
      this.grid.classList.toggle('is-dense', n > 10);
      for (var i = 0; i < list.length; i++) {
        (function (e, i) {
          var c = el('div', 'mf-pchip' + (online(e.id) ? '' : ' is-offline'), null, self.grid);
          c.setAttribute('data-focus', '');
          c.setAttribute('data-id', 'p-' + e.id);
          el('span', 'mf-pchip-n', String(i + 1), c);
          el('span', 'mf-pchip-name', e.name, c);
          c.addEventListener('click', function () {
            TV.dialog({ title: 'Исключить: ' + e.name + '?', text: 'Телефон вернётся на экран входа.',
                        buttons: [{ label: 'Нет', primary: true }, { label: 'Исключить', onPick: function () { kick(e.id); } }] });
          });
        })(list[i], i);
      }
      if (!list.length) { el('p', 'tv-lead', 'Наведите камеру телефона на QR-код или откройте адрес и введите код комнаты.', this.grid); }
      var counts = A.countsFor(n), err = M.checkCounts(counts, Math.max(n, M.MIN));
      this.comp.textContent = (A.mode === 'fest' ? 'Роли — сюрприз. ' : 'Роли для ' + Math.max(n, M.MIN) + ': ' + M.composition(counts, A.T()) + '. ') + A.optsSummary() + (err ? '. ' + err : '');
      this.comp.classList.toggle('is-wrong', !!err);
      A.disable(this.bStart, n < M.MIN || n > M.MAX || !!err);
      var ff = TV.focused();
      if (!TV.dialogOpen() && (!ff || !document.body.contains(ff) || ff.hasAttribute('data-disabled'))) {
        if (!(fid && TV.focus('[data-id="' + fid + '"]', true))) { TV.focus(this.bStart.hasAttribute('data-disabled') ? '[data-id="opts"]' : this.bStart, true); }
      }
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        TV.dialog({ title: 'Закрыть комнату?', text: 'Телефоны отключатся. Чтобы сыграть снова, все войдут по новому коду.',
                    buttons: [{ label: 'Остаться', primary: true }, { label: 'Закрыть', onPick: function () { closeRoom(); TV.back(); } }] });
        return true;
      }
      return false;
    }
  };
  TV.screen('lobby', LOBBY);

  /* -------------------------------------------------------------------- game */
  var GAME = {
    render: function (root) {
      var self = this;
      root.classList.add('mf-game-screen');
      var ui = TV.layout(root, { title: T().title, sub: '', hints: [['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'пауза и меню']] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip mf-codechip', '', ui.right);
      var board = el('div', 'mf-board', null, ui.body);
      var main = el('div', 'mf-main', null, board);
      this.eyebrow = el('div', 'tv-eyebrow mf-phase', '', main);
      this.narr = el('div', 'mf-narr', '', main);
      this.sub = el('div', 'mf-sub', '', main);
      this.center = el('div', 'mf-center', null, main);
      this.ctrl = el('div', 'tv-row mf-ctrl', null, main);
      var side = el('div', 'mf-side', null, board);
      this.sideHead = el('div', 'mf-side-head', '', side);
      this.seats = el('div', 'mf-seats', null, side);
      this.pauseEl = el('div', 'mf-paused', null, root);
      el('div', 'mf-paused-title', 'Пауза', this.pauseEl);
      el('div', 'mf-paused-sub', 'Таймер стоит. OK на «Продолжить» — и дальше', this.pauseEl);
      this.paint();
    },
    onShow: function () {
      var self = this;
      this.ctrlKey = null;
      this.paint();
      TV.every(250, function () { self.tickPaint(); });
    },
    controls: function (list) {
      var key = list.map(function (b) { return b[0] + b[2]; }).join('|');
      if (key === this.ctrlKey) { return; }
      this.ctrlKey = key;
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.ctrl);
      for (var i = 0; i < list.length; i++) {
        this.ctrl.appendChild(TV.button(list[i][1], list[i][3], i === 0 ? 'tv-btn--primary' : '', { id: list[i][0] }));
      }
      if (TV.dialogOpen()) { return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    paint: function () {
      if (!G || !G.started) { return; }
      if (G.phase === 'end') { var c = TV.current(); if (c && c.name === 'game') { TV.replace('final'); } return; }
      var t = T(), P = A.party, ph = G.phase, self = this;
      A.scene('game', ph === 'night' ? 'night' : (ph === 'deal' ? 'dusk' : 'day'));
      this.chip.textContent = 'Код ' + (G.code || '');
      this.chip.classList.toggle('is-down', hubStatus !== 'connected');
      if (hubStatus !== 'connected') { this.chip.textContent = 'Хаб не отвечает · ' + (G.code || ''); }
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      var phaseLabel = ph === 'deal' ? 'Раздача ролей' : (ph === 'night' ? 'Ночь ' + G.no : 'День ' + G.no);
      if (sub) { sub.textContent = phaseLabel; }
      var sk = ph + '|' + (G.beat || 0) + '|' + (G.D ? G.D.i + G.D.kind : '') + '|' + (G.L ? G.L.queue.length : '') + '|' + G.alive.length;
      if (sk !== this.sceneKey) { this.sceneKey = sk; this.narr.classList.remove('tv-anim-fade'); void this.narr.offsetWidth; this.narr.classList.add('tv-anim-fade'); }
      TV.clear(this.center);
      var main = this['ph_' + ph];
      if (main) { main.call(this, t); }
      /* seats */
      var alive = G.alive.length, total = G.seats.length;
      this.sideHead.textContent = (G.theme === 'kids' ? 'Жители деревни' : (G.theme === 'fest' ? 'Жители городка' : 'Жители города')) + ' · ' + alive + ' из ' + total;
      TV.clear(this.seats);
      this.seats.classList.toggle('is-dense', total > 10);
      for (var i = 0; i < G.seats.length; i++) {
        var id = G.seats[i], card = seatCard(id, this.seats);
        if (ph === 'speech' && G.D && G.D.order[G.D.i] === id) { card.classList.add('is-speaking'); card.statusEl.textContent = G.D.kind === 'defense' ? 'оправдывается' : 'говорит'; }
        if ((ph === 'speech' || ph === 'vote') && G.D && G.D.noms.indexOf(id) >= 0 && G.opts.nominate === 'nom' && isAlive(id)) {
          card.classList.add('is-nominee');
          if (!card.classList.contains('is-speaking')) { card.statusEl.textContent = 'на голосовании'; }
        }
        if (ph === 'last' && lastHead() && lastHead().id === id) { card.classList.add('is-speaking'); card.statusEl.textContent = 'последнее слово'; }
        if (ph === 'vote' && isAlive(id) && G.V.votes[id] !== undefined) { card.classList.add('is-voted'); if (!card.statusEl.textContent) { card.statusEl.textContent = 'голос отдан'; } }
      }
      this.tickPaint();
    },
    timerBox: function (label, parent) {
      var box = el('div', 'mf-timer', null, parent || this.center);
      this.tNum = el('div', 'tv-num tv-num--m mf-timer-num', '', box);
      var tr = el('div', 'tv-progress tv-progress--thick mf-timer-bar', null, box);
      this.tBar = el('div', 'tv-progress-bar', null, tr);
      if (label) { el('div', 'mf-timer-label', label, box); }
    },
    tickPaint: function () {
      var f = TV.focused();
      if (!TV.dialogOpen() && this.ctrl && this.ctrl.firstChild && (!f || !document.body.contains(f)) && TV.current().name === 'game') { TV.focus(this.ctrl.firstChild, true); }
      if (!G || !G.started || !this.tNum || !this.tNum.parentNode) { return; }
      var left = A.party.left(), total = this.tTotal || 60000;
      this.tNum.textContent = M.clock(left);
      this.tNum.classList.toggle('is-urgent', left < 10000 && G.phase !== 'dawn');
      this.tBar.style.setProperty('--p', Math.max(0, Math.min(1, left / total)));
      this.tBar.classList.toggle('is-urgent', left < 10000);
      if (G.phase === 'night' && this.lineEl) {
        var lines = this.nightLines || [], k = Math.floor((now() - G.N.start) / 4200) % Math.max(1, lines.length);
        if (this.lineEl.textContent !== lines[k]) { this.lineEl.textContent = lines[k] || ''; this.lineEl.classList.remove('tv-anim-fade'); void this.lineEl.offsetWidth; this.lineEl.classList.add('tv-anim-fade'); }
      }
    },
    ph_deal: function (t) {
      var self = this, n = 0, i;
      for (i = 0; i < G.alive.length; i++) { if (G.ready[G.alive[i]]) { n++; } }
      this.eyebrow.textContent = t.place + ' · раздача ролей';
      this.narr.textContent = 'Посмотрите свои роли';
      this.sub.textContent = 'Роль — на телефоне. Запомни и нажми «Запомнил(а) — скрыть». Никому не показывай!';
      var box = el('div', 'mf-bigstat', null, this.center);
      el('div', 'tv-num tv-num--m', n + ' / ' + G.alive.length, box);
      el('div', 'mf-timer-label', 'уже посмотрели', box);
      el('p', 'mf-comp mf-comp--game', 'В игре: ' + M.composition(G.counts, t), this.center);
      this.tNum = null;
      this.controls([['night', 'Начать ночь', '', function () {
        if (n < G.alive.length) {
          TV.dialog({ title: 'Не все посмотрели роли', text: 'Начать ночь всё равно? Роль можно посмотреть и потом — кнопкой «Моя роль».',
                      buttons: [{ label: 'Подождать', primary: true }, { label: 'Начать', onPick: function () { A.party.skip(); } }] });
        } else { A.party.skip(); }
      }], ['menu', 'Пауза и меню', '', function () { self.menu(); }]]);
    },
    ph_night: function (t) {
      var self = this, n = 0, i;
      for (i = 0; i < G.alive.length; i++) { if (G.N.idx[G.alive[i]] >= 2) { n++; } }
      this.eyebrow.textContent = 'Ночь ' + G.no + (G.N.intro ? ' · знакомство' : '');
      this.narr.textContent = t.night.fall;
      this.sub.textContent = G.N.intro ? t.night.introSub : t.night.sub;
      var lines = [];
      for (i = 0; i < M.ROLES.length; i++) {
        var r = M.ROLES[i];
        if (G.counts[r] && !(G.N.intro && (r === 'maf' || r === 'doc' || r === 'maniac' || r === 'guard'))) { lines.push(t.night.lines[r]); }
      }
      if (G.N.intro && G.counts.maf + G.counts.don) { lines.unshift(t.night.meet); }
      this.nightLines = lines;
      this.lineEl = el('div', 'mf-nightline', '', this.center);
      var row = el('div', 'mf-night-row', null, this.center);
      var st = el('div', 'mf-bigstat', null, row);
      el('div', 'tv-num tv-num--m', n + ' / ' + G.alive.length, st);
      el('div', 'mf-timer-label', 'ходы сделаны', st);
      this.tTotal = G.opts.night * 1000;
      var tb = el('div', 'mf-timer', null, row);
      this.tNum = el('div', 'tv-num tv-num--m mf-timer-num', '', tb);
      var tr = el('div', 'tv-progress tv-progress--thick mf-timer-bar', null, tb);
      this.tBar = el('div', 'tv-progress-bar', null, tr);
      el('div', 'mf-timer-label', 'до утра', tb);
      this.controls([['pause', G.paused ? 'Продолжить' : 'Пауза', G.paused, function () { self.togglePause(); }],
                     ['morning', 'Утро сейчас', '', function () {
                       TV.dialog({ title: 'Закончить ночь?', text: 'Кто не сделал ход — пропустит его.',
                                   buttons: [{ label: 'Нет', primary: true }, { label: 'Да, утро', onPick: function () { A.party.skip(); } }] });
                     }], ['menu', 'Меню', '', function () { self.menu(); }]]);
    },
    ph_dawn: function (t) {
      var self = this, i;
      this.tNum = null;
      if (!G.beat) {
        this.eyebrow.textContent = 'Утро · день ' + G.no;
        this.narr.textContent = t.morning;
        this.sub.textContent = t.wake;
      } else if (G.res.deaths.length) {
        this.eyebrow.textContent = 'Утро · день ' + G.no;
        this.narr.textContent = t.lost;
        this.sub.textContent = G.res.prevented ? t.saved : '';
        var list = el('div', 'mf-deaths tv-stagger' + (G.res.deaths.length > 2 ? ' is-many' : ''), null, this.center);
        for (i = 0; i < G.res.deaths.length; i++) {
          var id = G.res.deaths[i], c = el('div', 'mf-death tv-anim-pop', null, list);
          el('div', 'mf-death-name', nm(id), c);
          el('div', 'mf-death-cap', t.nightOut + (G.opts.reveal ? ' · ' + roleName(id) : ''), c);
        }
      } else {
        this.eyebrow.textContent = 'Утро · день ' + G.no;
        this.narr.textContent = t.calm;
        this.sub.textContent = G.res.prevented ? t.saved : t.calmSub;
      }
      this.controls([['next', 'Дальше', '', function () { A.party.skip(); }], ['menu', 'Меню', '', function () { self.menu(); }]]);
    },
    ph_last: function (t) {
      var self = this, head = lastHead();
      if (!head) { return; }
      this.eyebrow.textContent = 'День ' + G.no + ' · последнее слово';
      this.narr.textContent = 'Последнее слово';
      var srow = el('div', 'mf-speak-row', null, this.center);
      var spk = el('div', 'mf-speaker', null, srow);
      el('div', 'mf-speaker-name', nm(head.id), spk);
      var cap = (head.kind === 'night' ? t.nightOut : t.dayOut) + (G.opts.reveal ? ' · ' + roleName(head.id) : '');
      el('div', 'mf-speaker-cap', cap, spk);
      if (head.kami) {
        this.sub.textContent = head.took ? roleCap('kami') + ' ' + t.kamiTake + ': ' + nm(head.took) + (G.opts.reveal ? ' (' + roleName(head.took) + ')' : '') :
                               (head.done ? roleCap('kami') + ' никого не забирает' : roleCap('kami') + ' выбирает на телефоне, кого забрать с собой…');
      } else { this.sub.textContent = G.L.queue.length > 1 ? 'Следом: ' + nm(G.L.queue[1].id) : 'Потом — ' + (G.L.then === 'speech' ? 'обсуждение' : 'ночь'); }
      this.tTotal = G.opts.lastSecs * 1000;
      this.timerBox(null, srow);
      this.controls([['next', 'Дальше', '', function () { A.party.skip(); }], ['more', '+30 с', '', function () { A.party.extend(30); }],
                     ['menu', 'Меню', '', function () { self.menu(); }]]);
    },
    ph_speech: function (t) {
      var self = this, D = G.D, sp = D.order[D.i];
      this.eyebrow.textContent = 'День ' + G.no + (D.kind === 'defense' ? ' · оправдания' : ' · обсуждение') + ' · ' + (D.i + 1) + ' из ' + D.order.length;
      this.narr.textContent = D.kind === 'defense' ? 'Оправдывается' : 'Говорит';
      var srow = el('div', 'mf-speak-row', null, this.center);
      var spk = el('div', 'mf-speaker', null, srow);
      el('div', 'mf-speaker-name', seatOf(sp) + '. ' + nm(sp), spk);
      var nxt = D.order[D.i + 1];
      el('div', 'mf-speaker-cap', nxt ? 'Следом: ' + nm(nxt) : (D.kind === 'defense' ? 'Потом — переголосование' : 'Потом — голосование'), spk);
      this.sub.textContent = D.kind === 'defense' ? 'Голоса разделились поровну. У каждого — ' + DEFENSE_SECS + ' секунд, потом голосуем снова.' :
        (G.opts.nominate === 'nom' ? 'Выставить подозреваемого можно с телефона — одного за день.' : 'После речей голосуем за любого.');
      this.tTotal = (D.kind === 'defense' ? DEFENSE_SECS : G.opts.speech) * 1000;
      this.timerBox(null, srow);
      if (G.opts.nominate === 'nom' && D.kind === 'talk') {
        var noms = el('div', 'mf-noms', null, this.center);
        el('span', 'mf-noms-label', D.noms.length ? 'На голосовании:' : 'Пока никого не выставили', noms);
        for (var i = 0; i < D.noms.length; i++) {
          var by = null, k;
          for (k in D.nomBy) { if (D.nomBy.hasOwnProperty(k) && D.nomBy[k] === D.noms[i]) { by = k; } }
          el('span', 'tv-chip mf-nom', [el('b', '', nm(D.noms[i])), by ? ' ← ' + nm(by) : ''], noms);
        }
      }
      this.controls([['next', 'Следующий', '', function () { A.party.skip(); }], ['more', '+30 с', '', function () { A.party.extend(30); }],
                     ['pause', G.paused ? 'Продолжить' : 'Пауза', G.paused, function () { self.togglePause(); }], ['menu', 'Меню', '', function () { self.menu(); }]]);
    },
    ph_vote: function (t) {
      var self = this, V = G.V, n = 0, i;
      for (i = 0; i < V.voters.length; i++) { if (V.votes[V.voters[i]] !== undefined) { n++; } }
      this.eyebrow.textContent = 'День ' + G.no + ' · ' + (V.kind === 'all' ? 'последнее слово за городом' : (V.round > 1 ? 'переголосование' : 'голосование'));
      this.narr.textContent = V.kind === 'all' ? 'Выгнать всех?' : 'Голосование';
      this.sub.textContent = V.kind === 'all' ? 'Снова поровну. Если большинство за — уходят все: ' + V.cands.map(nm).join(', ') + '.' : 'Голосуйте на телефонах. Можно выбрать «Никого».';
      var cands = el('div', 'mf-cands', null, this.center);
      for (i = 0; i < V.cands.length; i++) { el('div', 'mf-cand', seatOf(V.cands[i]) + '. ' + nm(V.cands[i]), cands); }
      if (G.opts.nominate === 'free' && V.round === 1 && V.kind !== 'all') { TV.clear(cands); el('div', 'mf-cand mf-cand--all', 'Любой живой игрок', cands); }
      var row = el('div', 'mf-night-row', null, this.center);
      var st = el('div', 'mf-bigstat', null, row);
      el('div', 'tv-num tv-num--m', n + ' / ' + V.voters.filter(isAlive).length, st);
      el('div', 'mf-timer-label', 'проголосовали', st);
      this.tTotal = (V.kind === 'all' ? 20 : G.opts.vote) * 1000;
      var tb = el('div', 'mf-timer', null, row);
      this.tNum = el('div', 'tv-num tv-num--m mf-timer-num', '', tb);
      var tr = el('div', 'tv-progress tv-progress--thick mf-timer-bar', null, tb);
      this.tBar = el('div', 'tv-progress-bar', null, tr);
      el('div', 'mf-timer-label', 'на голос', tb);
      this.controls([['close', 'Подвести итог', '', function () { A.party.skip(); }], ['more', '+15 с', '', function () { A.party.extend(15); }],
                     ['menu', 'Меню', '', function () { self.menu(); }]]);
    },
    ph_verdict: function (t) {
      var self = this, v = G.verdict, i;
      this.tNum = null;
      this.eyebrow.textContent = 'День ' + G.no + ' · итог';
      if (v.reason === 'nonoms') {
        this.narr.textContent = 'Никого не выставили';
        this.sub.textContent = 'Голосования не будет. ' + t.night.fall;
      } else if (v.reason === 'allno') {
        this.narr.textContent = t.noneOut;
        this.sub.textContent = 'За то, чтобы выгнать всех: ' + v.yes + ', против: ' + v.no + '.';
      } else {
        this.narr.textContent = t.verdict;
        if (v.tally) {
          var bars = el('div', 'mf-tally', null, this.center), max = 1, k;
          var keys = v.cands.slice();
          if (v.tally.none) { keys.push('none'); }
          for (i = 0; i < keys.length; i++) { max = Math.max(max, v.tally[keys[i]]); }
          keys.sort(function (a, b) { return v.tally[b] - v.tally[a]; });
          var nz = keys.filter(function (k) { return v.tally[k] > 0; });
          keys = (nz.length ? nz : keys).slice(0, 5);
          for (i = 0; i < keys.length; i++) {
            k = keys[i];
            var voters = [], p;
            for (p in v.votes) { if (v.votes.hasOwnProperty(p) && v.votes[p] === k) { voters.push(nm(p)); } }
            var row = el('div', 'mf-bar' + ((v.kind === 'out' || v.kind === 'done') && v.ids.indexOf(k) >= 0 ? ' is-top' : '') + (v.kind === 'tie' && v.ids.indexOf(k) >= 0 ? ' is-tie' : ''), null, bars);
            el('div', 'mf-bar-name', k === 'none' ? 'Никого' : nm(k), row);
            var track = el('div', 'mf-bar-track', null, row);
            var fill = el('div', 'mf-bar-fill', null, track);
            fill.style.setProperty('--p', v.tally[k] / max);
            el('div', 'mf-bar-n', String(v.tally[k]), row);
            el('div', 'mf-bar-who', voters.join(', '), row);
          }
        }
        if (v.kind === 'out' || v.kind === 'done') {
          this.sub.textContent = v.ids.map(function (id) { return nm(id) + ' ' + t.dayOut + (G.opts.reveal ? ' · ' + roleName(id) : ''); }).join('; ');
        } else if (v.kind === 'tie') {
          this.sub.textContent = 'Поровну: ' + v.ids.map(nm).join(', ') + '. ' +
            ({ defense: 'Оправдания — и переголосование.', askall: 'Снова поровну — решаем, выгнать ли всех.', allout: 'По правилам партии уходят все.', none: 'По правилам партии никто не уходит.' })[v.next];
        } else {
          this.sub.textContent = t.noneOut + (v.withNone ? ': «Никого» набрал столько же голосов.' : '.');
        }
      }
      this.controls([['next', 'Дальше', '', function () { A.party.skip(); }], ['menu', 'Меню', '', function () { self.menu(); }]]);
    },
    togglePause: function () { if (G.paused) { A.party.resume(); } else { A.party.pause(); } this.ctrlKey = null; this.paint(); },
    menu: function () {
      var self = this, wasPaused = G.paused;
      A.party.pause();
      var btns = [{ label: 'Продолжить', primary: true, onPick: function () { A.party.resume(); } }];
      if (G.endsAt) { btns.push({ label: '+30 секунд', onPick: function () { A.party.extend(30); if (!wasPaused) { A.party.resume(); } } }); }
      btns.push({ label: 'Исключить игрока', onPick: function () { TV.go('kick'); } });
      btns.push({ label: 'Завершить партию', onPick: function () {
        TV.dialog({ title: 'Завершить партию?', text: 'Покажем все роли и историю. Победителем считается тот, кто сейчас впереди по правилам, иначе — ничья.',
                    buttons: [{ label: 'Нет', primary: true }, { label: 'Завершить', onPick: function () { A.party.finish(); } }] });
      } });
      btns.push({ label: 'Выйти в меню', onPick: function () { TV.home(); } });
      TV.dialog({ title: 'Пауза', text: 'Таймер остановлен. Партию можно продолжить и после выхода в меню.', buttons: btns,
                  onClose: function () { if (!wasPaused) { A.party.resume(); } } });
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { this.menu(); return true; }
      if (key === TV.KEY.PLAYPAUSE || key === TV.KEY.PAUSE || key === TV.KEY.PLAY) { this.togglePause(); return true; }
      return false;
    }
  };
  TV.screen('game', GAME);
  A.onChange(function () {
    var c = TV.current();
    if (!c) { return; }
    if (c.name === 'lobby') { LOBBY.paint(); } else if (c.name === 'game') { GAME.paint(); }
  });

  /* -------------------------------------------------------------------- kick */
  TV.screen('kick', {
    render: function (root) {
      var ui = TV.layout(root, { title: T().title, sub: 'Исключить игрока', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'исключить'], ['Назад', 'назад']] });
      el('p', 'tv-lead', 'Исключённый игрок выбывает, его роль считается раскрытой. Телефон вернётся на экран входа.', ui.body);
      var grid = el('div', 'mf-kick tv-mt-2', null, ui.body);
      var list = G ? G.alive.slice() : [];
      for (var i = 0; i < list.length; i++) {
        (function (id) {
          var c = el('div', 'mf-pchip', null, grid);
          c.setAttribute('data-focus', '');
          c.setAttribute('data-id', 'k-' + id);
          el('span', 'mf-pchip-n', String(seatOf(id)), c);
          el('span', 'mf-pchip-name', nm(id), c);
          c.addEventListener('click', function () {
            TV.dialog({ title: 'Исключить: ' + nm(id) + '?', text: 'Это нельзя отменить.',
                        buttons: [{ label: 'Нет', primary: true }, { label: 'Исключить', onPick: function () { TV.back(); kick(id); } }] });
          });
        })(list[i]);
      }
      if (!list.length) { grid.appendChild(TV.button('Назад', function () { TV.back(); }, 'tv-btn--primary')); }
    }
  });

  /* ------------------------------------------------------------------- final */
  TV.screen('final', {
    render: function (root) {
      var self = this, t = T(), w = G.winner, i;
      root.classList.add('mf-final-screen');
      var ui = TV.layout(root, { title: t.title, sub: 'Итоги', hints: [['▲ ▼ ◀ ▶', 'выбор и листать'], ['OK', 'нажать'], ['Назад', 'меню']] });
      var wrap = el('div', 'mf-final', null, ui.body);
      var left = el('div', 'mf-final-left', null, wrap);
      var ban = el('div', 'mf-banner mf-banner--' + w + ' tv-anim-pop', null, left);
      el('div', 'mf-banner-title', t.win[w][0], ban);
      el('div', 'mf-banner-sub', t.win[w][1] + ' Ночей: ' + G.no + '.', ban);
      var roles = el('div', 'mf-roles' + (G.seats.length > 10 ? ' is-dense' : ''), null, left);
      for (i = 0; i < G.seats.length; i++) {
        var id = G.seats[i], r = roleOf(id), tm = M.TEAM[r];
        var won = (w === 'town' && tm === 'town') || (w === 'mafia' && tm === 'mafia') || (w === 'maniac' && tm === 'solo');
        var c = el('div', 'mf-rrow mf-team--' + tm + (isAlive(id) ? '' : ' is-out') + (won ? ' is-won' : ''), null, roles);
        el('div', 'mf-rrow-name', nm(id), c);
        el('div', 'mf-rrow-role', t.roles[r].name, c);
      }
      var row = el('div', 'tv-row mf-final-btns', null, left);
      row.appendChild(TV.button('Ещё партия', function () { A.party.backToLobby(); TV.replace('lobby'); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button('В меню', function () { self.leave(); }, '', { id: 'menu' }));
      var right = el('div', 'mf-final-right', null, wrap);
      el('div', 'tv-eyebrow', 'Как это было', right);
      var tl = el('div', 'mf-timeline tv-scroll', null, right);
      for (i = 0; i < G.log.length; i++) {
        var e = G.log[i];
        var item = el('div', 'mf-tl mf-tl--' + e.part, null, tl);
        item.setAttribute('data-focus', '');
        item.setAttribute('data-id', 'tl-' + i);
        el('div', 'mf-tl-head', (e.part === 'night' ? '☾ Ночь ' : '☀ День ') + e.n, item);
        for (var j = 0; j < e.lines.length; j++) { el('div', 'mf-tl-line', e.lines[j], item); }
      }
      var gut = this.instinct();
      if (gut) {
        var g = el('div', 'mf-tl mf-tl--gut', null, tl);
        g.setAttribute('data-focus', '');
        g.setAttribute('data-id', 'tl-gut');
        el('div', 'mf-tl-head', 'Чутьё города', g);
        for (i = 0; i < gut.length; i++) { el('div', 'mf-tl-line', gut[i], g); }
      }
    },
    instinct: function () {
      var t = T(), out = [];
      function top(map) { var best = null, k; for (k in map) { if (map.hasOwnProperty(k) && G.players[k] && (!best || map[k] > map[best])) { best = k; } } return best; }
      var s = top(G.sus), tr = top(G.trust);
      if (s) { out.push('Больше всех подозревали: ' + nm(s) + ' (' + G.sus[s] + ') — ' + (M.isBlack(roleOf(s)) ? 'и не зря: ' : 'а это ') + roleName(s)); }
      if (tr) { out.push('Больше всех доверяли: ' + nm(tr) + ' (' + G.trust[tr] + ') — ' + roleName(tr)); }
      return out.length ? out : null;
    },
    onShow: function () { A.scene('game', G && G.winner === 'town' ? 'day' : 'night'); },
    leave: function () { closeRoom(); TV.home(); },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        var self = this;
        TV.dialog({ title: 'Выйти в меню?', text: 'Комната закроется, телефоны отключатся.',
                    buttons: [{ label: 'Остаться', primary: true }, { label: 'Выйти', onPick: function () { self.leave(); } }] });
        return true;
      }
      return false;
    }
  });
})();
