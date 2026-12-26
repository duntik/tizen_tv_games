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
    if (g.phase === 'deal') { return L('раздача ролей', 'dealing roles'); }
    if (g.phase === 'night') { return L('ночь ', 'night ') + g.no; }
    return L('день ', 'day ') + g.no;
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
    if (G.phase === 'deal') { return T().title + L(' · роли', ' · roles'); }
    return (G.phase === 'night' ? L('Ночь ', 'Night ') : L('День ', 'Day ')) + G.no;
  }
  function plist(ids, me) {
    return ids.map(function (p) { return { id: 'P:' + p, text: (p === me ? nm(p) + L(' (это ты)', ' (you)') : seatOf(p) + '. ' + nm(p)) }; });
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
      out.push(nm(p) + (pk.kill !== undefined ? (pk.kill ? ' → ' + nm(pk.kill) : L(' → пропуск', ' → skip')) : L(' — думает', ' — thinking')));
    }
    return out.join('; ');
  }
  function cardView(id, deal) {
    var r = roleOf(id), t = T(), desc = t.roles[r].desc, line;
    if (r === 'com' && G.opts.comShoot) { desc += L(' После проверки можешь ещё и выстрелить.', ' After checking you may also shoot.'); }
    if (M.isBlack(r)) {
      var mates = team(id);
      line = mates.length ? t.family + ': ' + mates.join(', ') : t.family + L(': ты один (одна) против всех', ': you\'re on your own against everyone');
    } else {
      line = M.TEAM[r] === 'solo' ? L('Ты сам по себе', 'You\'re on your own') : L('Команда: ', 'Team: ') + t.teams.town;
    }
    var notes = (G.notes[id] || []).slice(-3);
    var v = { type: 'card', hint: L('Твоя роль', 'Your role'), word: t.roles[r].name, title: line, text: desc,
              sub: notes.length ? notes.join(' · ') : (isAlive(id) ? L('Здесь будут результаты твоих ночных ходов', 'The results of your night moves will appear here') : L('Ты вне игры', 'You\'re out of the game')),
              warn: L('Никому не показывай!', 'Don\'t show anyone!') };
    v.actions = deal ? [{ id: 'ok', text: L('Запомнил(а) — скрыть', 'Got it — hide'), color: 'green' }] : [{ id: 'hide', text: L('Скрыть роль', 'Hide role'), color: 'gray' }];
    return { key: (deal ? 'deal' : 'card') + '|' + (G.notes[id] || []).length + '|' + G.alive.length, view: v, kind: deal ? 'deal' : 'card' };
  }
  function restView(id, title, text, withNom) {
    var opts = [{ id: 'card', text: L('Моя роль', 'My role'), color: 'blue' }];
    if (withNom) { opts.push({ id: 'nom', text: L('Выставить на голосование', 'Nominate for the vote'), color: 'red' }); }
    return { key: 'rest|' + title + '|' + text + '|' + opts.length, view: { type: 'choice', title: title, text: text, options: opts }, kind: 'rest' };
  }
  function nightLeft() { return Math.max(5, Math.round((G.N.endsAt - now()) / 1000)); }
  function stepView(id) {
    var N = G.N, i = N.idx[id], kind = N.steps[id][i], t = T(), page = G.pg[id] || 0, err = N.err[id];
    var dummy = kind === 'sus' || kind === 'trust';
    /* the list never has yourself, so 7 others + the last button fit one page at 8 players; the Doctor's last
       button is «Себя» while the self-heal is unused (same number of buttons for everybody) */
    var skip = { id: 'skip', text: dummy ? L('Никого', 'Nobody') : L('Пропустить ход', 'Skip the move'), color: 'gray' };
    if (kind === 'heal' && !G.S.selfHealUsed && G.S.lastHeal !== id) { skip = { id: 'P:' + id, text: L('Себя (раз за игру)', 'Myself (once a game)'), color: 'gray' }; }
    var pg = M.page(plist(G.alive.filter(function (p) { return p !== id; }), id), page, skip);
    var text = t.ask[kind];
    var r = roleOf(id), mafia = M.isBlack(r);
    if (kind === 'kill') {
      var mates = team(id);
      text = mates.length ? t.ask.kill : t.ask.killSolo;
      if (mates.length) { text += L(' Выбор: ', ' Picks: ') + mafiaPicks() + '.'; }
    } else if (mafia && N.intro && i === 0) {
      var m2 = team(id);
      text = (m2.length ? t.family + ': ' + m2.join(', ') + '. ' : '') + t.ask[kind];
    }
    if (pg.pages > 1) { text += L(' Страница ', ' Page ') + (pg.page + 1) + L(' из ', ' of ') + pg.pages + '.'; }
    var title = err ? L('Нельзя: ', 'Not allowed: ') + err : L('Ночь ', 'Night ') + G.no + L(' · ход ', ' · move ') + (i + 1) + L(' из 2', ' of 2');
    return { key: 'step|' + G.no + '|' + i + '|' + pg.page + '|' + (err || '') + '|' + G.alive.length,
             view: { type: 'choice', title: title, text: text, options: pg.options, timer: { seconds: nightLeft() } },
             kind: 'step', meta: { page: pg.page, kind: kind }, live: kind === 'kill' };
  }
  function nomView(id) {
    var page = G.pg[id] || 0;
    var cands = G.alive.filter(function (p) { return p !== id && G.D.noms.indexOf(p) < 0; });
    var pg = M.page(plist(cands, id), page, { id: 'cancel', text: L('Отмена', 'Cancel'), color: 'gray' });
    return { key: 'nom|' + pg.page + '|' + G.D.noms.length + '|' + G.alive.length,
             view: { type: 'choice', title: L('Выставить на голосование', 'Nominate for the vote'), text: L('Кого? Выставить можно одного за день.', 'Who? You can nominate one player a day.') + (pg.pages > 1 ? L(' Страница ', ' Page ') + (pg.page + 1) + L(' из ', ' of ') + pg.pages + '.' : ''), options: pg.options },
             kind: 'nom', meta: { page: pg.page } };
  }
  function voteView(id) {
    var V = G.V, page = G.pg[id] || 0, left = Math.max(3, Math.round((V.endsAt - now()) / 1000));
    if (V.kind === 'all') {
      return { key: 'all|' + V.round + '|' + V.ext, kind: 'vote',
               view: { type: 'choice', title: L('Выгнать всех?', 'Vote them all out?'), text: L('Снова поровну: ', 'Another tie: ') + V.cands.map(nm).join(', ') + L('. Выгнать их всех?', '. Vote them all out?'),
                       options: [{ id: 'yes', text: L('Да, всех', 'Yes, all of them'), color: 'red' }, { id: 'no', text: L('Нет, пусть остаются', 'No, let them stay'), color: 'gray' }], timer: { seconds: left } } };
    }
    var cands = V.cands.filter(function (p) { return p !== id; });
    var pg = M.page(plist(cands, id), page, { id: 'none', text: L('Никого', 'Nobody'), color: 'gray' });
    return { key: 'vote|' + V.round + '|' + pg.page + '|' + V.ext + '|' + V.cands.length, kind: 'vote', meta: { page: pg.page },
             view: { type: 'choice', title: V.round > 1 ? L('Переголосование', 'Revote') : L('Голосование', 'Vote'),
                     text: L('Кто покидает игру?', 'Who leaves the game?') + (pg.pages > 1 ? L(' Страница ', ' Page ') + (pg.page + 1) + L(' из ', ' of ') + pg.pages + '.' : ''),
                     options: pg.options, timer: { seconds: left } } };
  }
  function kamiView(id) {
    var page = G.pg[id] || 0;
    var pg = M.page(plist(G.alive.filter(function (p) { return p !== id; }), id), page, { id: 'none', text: L('Никого', 'Nobody'), color: 'gray' });
    return { key: 'kami|' + pg.page + '|' + G.alive.length, kind: 'kami', meta: { page: pg.page },
             view: { type: 'choice', title: roleCap('kami'), text: T().ask.kamiPick + (pg.pages > 1 ? L(' Страница ', ' Page ') + (pg.page + 1) + L(' из ', ' of ') + pg.pages + '.' : ''),
                     options: pg.options, timer: { seconds: Math.max(5, Math.round((G.L.endsAt - now()) / 1000)) } } };
  }
  function msg(key, title, text, state, icon) {
    return { key: key + '|' + title + '|' + text, view: { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' }, kind: 'msg' };
  }
  function lastHead() { return G.phase === 'last' && G.L && G.L.queue.length ? G.L.queue[0] : null; }

  function viewFor(id) {
    var e = G.players[id], t = T();
    if (!G.started || G.phase === 'lobby') {
      return { key: 'lobby', view: { type: 'lobby', text: L('Ждём остальных. Когда все в сборе, ведущий раздаст роли с телевизора.', 'Waiting for the others. When everyone\'s here, the host deals the roles from the TV.') }, kind: 'lobby' };
    }
    if (!inGame(id) || (e && e.spect)) {
      return msg('spect', L('Партия уже идёт', 'A game is in progress'), L('Ты зритель: смотри на телевизор. В следующей партии ты с нами.', 'You\'re watching: keep an eye on the TV. You\'ll play in the next game.'), 'neutral', '☾');
    }
    if (G.phase === 'end') {
      var w = G.winner, mine = M.TEAM[roleOf(id)];
      var won = (w === 'town' && mine === 'town') || (w === 'mafia' && mine === 'mafia') || (w === 'maniac' && mine === 'solo');
      var neutral = w === 'draw' || w === 'stopped';
      return msg('end|' + w, w === 'stopped' ? L('Партия остановлена', 'Game stopped') : (w === 'draw' ? L('Ничья', 'Draw') : (won ? L('Победа!', 'Victory!') : L('Поражение', 'Defeat'))),
                 L('Ты — ', 'You were: ') + roleName(id) + '. ' + t.win[w][0] + (/[!.]$/.test(t.win[w][0]) ? '' : '.') + L(' Все роли — на телевизоре.', ' All the roles are on the TV.'), neutral ? 'neutral' : (won ? 'good' : 'bad'), won ? '★' : '');
    }
    var head = lastHead();
    if (!isAlive(id)) {
      if (head && head.id === id) {
        if (head.kami && !head.done) { return kamiView(id); }
        return msg('lastword|' + head.n, L('Твоё последнее слово', 'Your last words'), L('Скажи его вслух — все слушают. Потом можно только наблюдать.', 'Say them out loud — everyone\'s listening. After that you can only watch.'), 'neutral', '☾');
      }
      return msg('dead', L('Ты вне игры', 'You\'re out of the game'), L('Твоя роль: ', 'Your role: ') + roleName(id) + L('. Теперь ты наблюдаешь — не подсказывай живым!', '. Now you\'re watching — no hints for the living!'), 'neutral', '☾');
    }
    if (G.cardOpen[id]) { return cardView(id, false); }
    switch (G.phase) {
      case 'deal':
        if (!G.ready[id]) { return cardView(id, true); }
        return restView(id, L('Роль запомнена', 'Role memorised'), L('Ждём, пока все посмотрят свои роли. Скоро ночь.', 'Waiting for everyone to see their roles. Night is coming.'));
      case 'night':
        if (G.N.idx[id] < 2) { return stepView(id); }
        return restView(id, L('Ночь ', 'Night ') + G.no + L(' · ход сделан', ' · move made'), L('Город спит. Жди утра и не показывай экран соседям.', 'The town is asleep. Wait for morning and don\'t show your screen to your neighbours.'));
      case 'speech':
        if (G.pg[id] !== undefined && G.nomPick[id]) { return nomView(id); }
        var D = G.D, sp = D.order[D.i];
        if (sp === id) {
          var opts = [{ id: 'done', text: L('Закончить речь', 'End my speech'), color: 'green' }];
          if (D.kind === 'talk' && G.opts.nominate === 'nom') { opts.push({ id: 'nom', text: L('Выставить на голосование', 'Nominate for the vote'), color: 'red' }); }
          opts.push({ id: 'card', text: L('Моя роль', 'My role'), color: 'blue' });
          return { key: 'speak|' + D.kind + '|' + D.i + '|' + G.no, view: { type: 'choice', title: D.kind === 'defense' ? L('Твоё оправдание', 'Your defence') : L('Твоя речь', 'Your speech'),
                   text: L('Говори — все слушают. Закончишь раньше — нажми «Закончить речь».', 'Speak — everyone\'s listening. Finished early? Press “End my speech”.'), options: opts }, kind: 'speech' };
        }
        return restView(id, L('День ', 'Day ') + G.no + (D.kind === 'defense' ? L(' · оправдания', ' · defence') : L(' · обсуждение', ' · discussion')), L('Кто говорит — на телевизоре. Слушай и ищи, кто врёт.', 'The TV shows who\'s speaking. Listen and work out who\'s lying.'),
                        D.kind === 'talk' && G.opts.nominate === 'nom');
      case 'vote':
        if (G.V.voters.indexOf(id) >= 0 && G.V.votes[id] === undefined) { return voteView(id); }
        if (G.V.votes[id] !== undefined) {
          var v = G.V.votes[id];
          return msg('voted|' + G.V.round, L('Голос принят', 'Vote in'), v === 'none' ? L('Ты голосуешь: никого.', 'Your vote: nobody.') : (v === 'yes' ? L('Ты за: выгнать всех.', 'You voted: all out.') : (v === 'no' ? L('Ты против.', 'You voted against.') : L('Твой голос: ', 'Your vote: ') + nm(v) + '.')), 'neutral', '✓');
        }
        return restView(id, L('Голосование', 'Vote'), L('Смотри на телевизор.', 'Watch the TV.'));
      default:
        return restView(id, G.phase === 'dawn' ? L('Утро', 'Morning') : L('День ', 'Day ') + G.no, L('Смотри на телевизор. Результаты ночи — в твоей роли.', 'Watch the TV. Your night results are under your role.'));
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
    if (Party.configure) { Party.configure({ lang: LANG }); }     /* party.js 1.3 does this from TV.lang anyway */
    room = Party.host({ game: A.GAME, lang: LANG, title: A.mode === 'fest' ? L('Новогодняя мафия', 'Christmas Mafia') : (A.cfg.theme === 'kids' ? L('Волки', 'Wolves') : L('Мафия', 'Mafia')) }, {
      onReady: function (i) {
        var saved = TV.store.get('party', null);
        if (i.resumed && saved && saved.code === i.code && saved.players) {
          G = saved; A.mode = G.fest ? 'fest' : 'normal';
        } else {
          if (saved && saved.started && saved.phase !== 'lobby' && saved.phase !== 'end') { TV.toast(L('Прошлая комната пропала на хабе — начинаем заново', 'The previous room disappeared from the hub — starting again'), 4000); }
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
          TV.toast(L('Комната пропала на хабе — создаём новую. Игрокам нужно войти заново.', 'The room disappeared from the hub — making a new one. Players need to join again.'), 4000);
          G = fresh(null); cur = {};
          changed();
        } else if (err && err.code === 'replaced') {
          TV.toast(L('Эта комната открыта на другом экране', 'This room is open on another screen'), 3500);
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
      log('day', nm(id) + L(' выходит из игры (', ' leaves the game (') + roleName(id) + ')');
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
    var LG = G.log, last = LG[LG.length - 1];
    if (!last || last.n !== G.no || last.part !== part) { last = { n: G.no, part: part, lines: [] }; LG.push(last); }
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
    if (n < M.MIN) { TV.sfx('bad'); TV.toast(L('Нужно хотя бы ', 'You need at least ') + M.MIN + L(' игроков — сейчас ', ' players — now ') + n); return false; }
    if (n > M.MAX) { TV.sfx('bad'); TV.toast(L('Не больше ', 'No more than ') + M.MAX + L(' игроков. Лишних можно исключить', ' players. You can remove the extra ones')); return false; }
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
        var r = res.results[k][i], s = L('Ночь ', 'Night ') + G.no + ': ';
        if (r.k === 'guest') { s += t.notes.guest; }
        else if (r.k === 'guarded') { s += t.notes.guarded; }
        else if (r.k === 'check') { s += nm(r.t) + ' — ' + (r.r ? t.black : t.blackNot); }
        else if (r.k === 'dcheck') { s += nm(r.t) + ' — ' + (r.r ? t.red : t.redNot); }
        else if (r.k === 'journ') { s += nm(r.t) + L(' и ', ' and ') + nm(r.t2) + ' — ' + (r.r ? L('из одной команды', 'same team') : L('из разных команд', 'different teams')); }
        (G.notes[k] = G.notes[k] || []).push(s);
      }
    }
  }
  function gang() { return { city: L('Мафия', 'Mafia'), kids: L('Волки', 'Wolves'), fest: L('Гринчи', 'Grinches') }[G.theme] || L('Мафия', 'Mafia'); }
  function nightLog(res) {
    var i, e, t = T(), g = null, lines = 0, s;
    var who = { mafia: gang(), maniac: roleCap('maniac'), com: roleCap('com') + L(' (выстрел)', ' (shot)') };
    for (i = 0; i < res.events.length; i++) {
      e = res.events[i];
      s = null;
      if (e.k === 'block') { s = roleCap('beauty') + L(' · в гостях: ', ' · guest: ') + nm(e.t); }
      else if (e.k === 'away') { s = who[e.by] + ' → ' + nm(e.t) + L(' · не застали дома', ' · not at home'); }
      else if (e.k === 'guarded') { g = e; continue; }
      else if (e.k === 'healed' || e.k === 'kill') {
        var guarded = g && e.t === g.g, victim = guarded ? g.t : e.t;
        s = who[e.by] + ' → ' + nm(victim) + ' · ';
        if (guarded) { s += roleCap('guard') + ' ' + nm(g.g) + L(' принимает удар', ' takes the hit') + (e.k === 'healed' ? L(' · спасение: ', ' · saved by: ') + roleCap('doc') : L(' и ', ' and ') + t.nightOut); }
        else { s += e.k === 'healed' ? L('спасение: ', 'saved by: ') + roleCap('doc') : nm(e.t) + ' ' + t.nightOut + ' (' + roleName(e.t) + ')'; }
        g = null;
      }
      else if (e.k === 'miss') { s = gang() + L(': промах — не договорились', ': a miss — they didn\'t agree'); }
      else if (e.k === 'check') { s = roleCap('com') + L(' · проверка: ', ' · check: ') + nm(e.t) + ' — ' + (e.r ? t.black : t.blackNot); }
      else if (e.k === 'dcheck') { s = roleCap('don') + L(' · проверка: ', ' · check: ') + nm(e.t) + ' — ' + (e.r ? t.red : t.redNot); }
      else if (e.k === 'journ') { s = roleCap('journ') + ' · ' + nm(e.t) + L(' и ', ' and ') + nm(e.t2) + ' — ' + (e.r ? L('одна команда', 'same team') : L('разные команды', 'different teams')); }
      if (s) { log('night', s); lines++; }
    }
    if (!lines) { log('night', G.N.intro ? L('Ночь знакомства', 'Introduction night') : L('Тихая ночь: никто никуда не ходил', 'A quiet night: nobody went anywhere')); }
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
    if (head && head.kami && !head.done) { head.done = true; log('day', roleCap('kami') + ' ' + nm(head.id) + L(' никого не забирает', ' takes nobody along')); }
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
    if (G.opts.nominate === 'nom') { log('day', D.noms.length ? L('Выставлены: ', 'Nominated: ') + D.noms.map(nm).join(', ') : L('Никого не выставили', 'Nobody was nominated')); }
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
      log('day', L('Выгнать всех (', 'Vote all out (') + V.cands.map(nm).join(', ') + L(')? За ', ')? For ') + r.yes + L(', против ', ', against ') + r.no);
      G.verdict = r.out ? { kind: 'out', ids: V.cands.slice(), all: true, yes: r.yes, no: r.no } : { kind: 'none', reason: 'allno', yes: r.yes, no: r.no };
    } else {
      d = M.decide(V.cands, V.votes);
      var parts = V.cands.filter(function (c) { return d.tally[c] > 0; }).map(function (c) { return nm(c) + ' ' + d.tally[c]; });
      if (d.tally.none) { parts.push(L('никого ', 'nobody ') + d.tally.none); }
      log('day', (V.round > 1 ? L('Переголосование: ', 'Revote: ') : L('Голоса: ', 'Votes: ')) + parts.join(' · '));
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
    if (!G.log.length) { log(G.no ? 'night' : 'day', L('Партия остановлена в самом начале', 'The game was stopped at the very start')); }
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
          if (G.D.nomBy[id]) { TV.toast(nm(id) + L(': выставить можно одного за день', ': you can nominate one a day'), 2500); }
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
        if (v === 'nom') { if (G.D.nomBy[id]) { TV.toast(nm(id) + L(': выставить можно одного за день', ': you can nominate one a day'), 2500); } else { G.nomPick[id] = true; G.pg[id] = 0; } }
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
        } else { log('day', roleCap('kami') + ' ' + nm(id) + L(' никого не забирает', ' takes nobody along')); }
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
    if (room && room.vote()) { room.nextVote(null); }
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
    if (dead) { status = (G.opts.reveal || G.phase === 'end') ? roleName(id) : L('вне игры', 'out'); }
    else if (e && !online(id)) { status = L('нет связи', 'offline'); }
    c.statusEl = el('div', 'mf-seat-status', status, tx);
    c.setAttribute('data-pid', id);
    return c;
  }

  /* -------------------------------------------------------------------- lobby */
  var LOBBY = {
    render: function (root) {
      var self = this;
      root.classList.add('mf-lobby-screen');
      var ui = TV.layout(root, { title: A.T().title, sub: L('Сбор игроков', 'Players gather'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip mf-hubchip', '', ui.right);
      var wrap = el('div', 'mf-lobby', null, ui.body);
      var join = el('div', 'mf-panel mf-join', null, wrap);
      el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
      this.qr = el('div', 'mf-qr', null, join);
      this.code = el('div', 'mf-code', '····', join);
      this.url = el('div', 'mf-url', '', join);
      var right = el('div', 'mf-lobby-right', null, wrap);
      this.head = el('div', 'mf-lobby-head', null, right);
      this.grid = el('div', 'mf-lobby-grid', null, right);
      this.comp = el('p', 'mf-comp', '', right);
      var row = el('div', 'tv-row mf-lobby-btns', null, right);
      this.bStart = TV.button(L('Раздать роли', 'Deal roles'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      row.appendChild(TV.button(L('Настройки партии', 'Game settings'), function () { TV.go('options'); }, '', { id: 'opts' }));
      openRoom();
      if (G && G.started && G.phase !== 'lobby' && G.phase !== 'end') { TV.after(60, function () { if (TV.current().name === 'lobby') { TV.go('game'); } }); }
      this.paint();
    },
    onShow: function () { A.scene('game', 'dusk'); this.paint(); },
    onHide: function () {},
    start: function () {
      if (!room || !G || !G.code) { TV.toast(L('Комната ещё не готова', 'The room isn\'t ready yet')); return; }
      if (startGame()) { TV.go('game'); }
    },
    paint: function () {
      var self = this;
      if (!G) { this.chip.textContent = L('Создаём комнату…', 'Creating the room…'); return; }
      var st = hubStatus;
      this.chip.className = 'tv-chip mf-hubchip' + (st === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = st === 'connected' ? L('Хаб на связи', 'Hub online') : (st === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding'));
      if (G.code && this.qr.codeShown !== G.code && G.joinUrl) {
        TV.clear(this.qr);
        this.qr.appendChild(Party.qr(G.joinUrl, 330));
        this.qr.codeShown = G.code;
      }
      this.code.textContent = G.code || '····';
      this.url.textContent = G.joinUrl ? G.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L('  ·  код ', '  ·  code ') + (G.code || '') : '';
      var list = present(), n = list.length;
      TV.clear(this.head);
      el('div', 'tv-h2', n ? n + ' ' + M.plural(n, L('игрок', 'player'), L('игрока', 'players'), L('игроков', 'players')) : L('Пока никого', 'Nobody yet'), this.head);
      el('div', 'mf-lobby-need', n < M.MIN ? L('Нужно от ', 'You need ') + M.MIN + L(' до ', ' to ') + M.MAX : (n > M.MAX ? L('Слишком много: не больше ', 'Too many: no more than ') + M.MAX : L('Можно начинать', 'Ready to start')), this.head);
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
            TV.dialog({ title: L('Исключить: ', 'Remove ') + e.name + '?', text: L('Телефон вернётся на экран входа.', 'Their phone goes back to the join screen.'),
                        buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
          });
        })(list[i], i);
      }
      if (!list.length) { el('p', 'tv-lead', L('Наведите камеру телефона на QR-код или откройте адрес и введите код комнаты.', 'Point your phone camera at the QR code, or open the address and enter the room code.'), this.grid); }
      var counts = A.countsFor(n), err = M.checkCounts(counts, Math.max(n, M.MIN));
      this.comp.textContent = (A.mode === 'fest' ? L('Роли — сюрприз. ', 'Roles — a surprise. ') : L('Роли для ', 'Roles for ') + Math.max(n, M.MIN) + ': ' + M.composition(counts, A.T()) + '. ') + A.optsSummary() + (err ? '. ' + err : '');
      this.comp.classList.toggle('is-wrong', !!err);
      A.disable(this.bStart, n < M.MIN || n > M.MAX || !!err);
      var ff = TV.focused();
      if (!TV.dialogOpen() && (!ff || !document.body.contains(ff) || ff.hasAttribute('data-disabled'))) {
        if (!(fid && TV.focus('[data-id="' + fid + '"]', true))) { TV.focus(this.bStart.hasAttribute('data-disabled') ? '[data-id="opts"]' : this.bStart, true); }
      }
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        TV.dialog({ title: L('Закрыть комнату?', 'Close the room?'), text: L('Телефоны отключатся. Чтобы сыграть снова, все войдут по новому коду.', 'Phones will disconnect. To play again, everyone joins with a new code.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Закрыть', 'Close'), onPick: function () { closeRoom(); TV.back(); } }] });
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
      var ui = TV.layout(root, { title: T().title, sub: '', hints: [['◀ ▶', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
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
      el('div', 'mf-paused-title', L('Пауза', 'Pause'), this.pauseEl);
      el('div', 'mf-paused-sub', L('Таймер стоит. OK на «Продолжить» — и дальше', 'The timer is stopped. OK on “Continue” to go on'), this.pauseEl);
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
      this.chip.textContent = L('Код ', 'Code ') + (G.code || '');
      this.chip.classList.toggle('is-down', hubStatus !== 'connected');
      if (hubStatus !== 'connected') { this.chip.textContent = L('Хаб не отвечает · ', 'Hub not responding · ') + (G.code || ''); }
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      var phaseLabel = ph === 'deal' ? L('Раздача ролей', 'Dealing roles') : (ph === 'night' ? L('Ночь ', 'Night ') + G.no : L('День ', 'Day ') + G.no);
      if (sub) { sub.textContent = phaseLabel; }
      var sk = ph + '|' + (G.beat || 0) + '|' + (G.D ? G.D.i + G.D.kind : '') + '|' + (G.L ? G.L.queue.length : '') + '|' + G.alive.length;
      if (sk !== this.sceneKey) { this.sceneKey = sk; this.narr.classList.remove('tv-anim-fade'); void this.narr.offsetWidth; this.narr.classList.add('tv-anim-fade'); }
      TV.clear(this.center);
      var main = this['ph_' + ph];
      if (main) { main.call(this, t); }
      /* seats */
      var alive = G.alive.length, total = G.seats.length;
      this.sideHead.textContent = (G.theme === 'kids' ? L('Жители деревни', 'Villagers') : (G.theme === 'fest' ? L('Жители городка', 'Townspeople') : L('Жители города', 'Townspeople'))) + ' · ' + alive + L(' из ', ' of ') + total;
      TV.clear(this.seats);
      this.seats.classList.toggle('is-dense', total > 10);
      for (var i = 0; i < G.seats.length; i++) {
        var id = G.seats[i], card = seatCard(id, this.seats);
        if (ph === 'speech' && G.D && G.D.order[G.D.i] === id) { card.classList.add('is-speaking'); card.statusEl.textContent = G.D.kind === 'defense' ? L('оправдывается', 'defending') : L('говорит', 'speaking'); }
        if ((ph === 'speech' || ph === 'vote') && G.D && G.D.noms.indexOf(id) >= 0 && G.opts.nominate === 'nom' && isAlive(id)) {
          card.classList.add('is-nominee');
          if (!card.classList.contains('is-speaking')) { card.statusEl.textContent = L('на голосовании', 'up for the vote'); }
        }
        if (ph === 'last' && lastHead() && lastHead().id === id) { card.classList.add('is-speaking'); card.statusEl.textContent = L('последнее слово', 'last words'); }
        if (ph === 'vote' && isAlive(id) && G.V.votes[id] !== undefined) { card.classList.add('is-voted'); if (!card.statusEl.textContent) { card.statusEl.textContent = L('голос отдан', 'voted'); } }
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
      this.eyebrow.textContent = t.place + L(' · раздача ролей', ' · dealing roles');
      this.narr.textContent = L('Посмотрите свои роли', 'Look at your roles');
      this.sub.textContent = L('Роль — на телефоне. Запомни и нажми «Запомнил(а) — скрыть». Никому не показывай!', 'Your role is on your phone. Remember it and press “Got it — hide”. Don\'t show anyone!');
      var box = el('div', 'mf-bigstat', null, this.center);
      el('div', 'tv-num tv-num--m', n + ' / ' + G.alive.length, box);
      el('div', 'mf-timer-label', L('уже посмотрели', 'have looked'), box);
      el('p', 'mf-comp mf-comp--game', L('В игре: ', 'In play: ') + M.composition(G.counts, t), this.center);
      this.tNum = null;
      this.controls([['night', L('Начать ночь', 'Start the night'), '', function () {
        if (n < G.alive.length) {
          TV.dialog({ title: L('Не все посмотрели роли', 'Not everyone has seen their role'), text: L('Начать ночь всё равно? Роль можно посмотреть и потом — кнопкой «Моя роль».', 'Start the night anyway? Players can still see their role later with “My role”.'),
                      buttons: [{ label: L('Подождать', 'Wait'), primary: true }, { label: L('Начать', 'Start'), onPick: function () { A.party.skip(); } }] });
        } else { A.party.skip(); }
      }], ['menu', L('Пауза и меню', 'Pause and menu'), '', function () { self.menu(); }]]);
    },
    ph_night: function (t) {
      var self = this, n = 0, i;
      for (i = 0; i < G.alive.length; i++) { if (G.N.idx[G.alive[i]] >= 2) { n++; } }
      this.eyebrow.textContent = L('Ночь ', 'Night ') + G.no + (G.N.intro ? L(' · знакомство', ' · introductions') : '');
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
      el('div', 'mf-timer-label', L('ходы сделаны', 'moves made'), st);
      this.tTotal = G.opts.night * 1000;
      var tb = el('div', 'mf-timer', null, row);
      this.tNum = el('div', 'tv-num tv-num--m mf-timer-num', '', tb);
      var tr = el('div', 'tv-progress tv-progress--thick mf-timer-bar', null, tb);
      this.tBar = el('div', 'tv-progress-bar', null, tr);
      el('div', 'mf-timer-label', L('до утра', 'until morning'), tb);
      this.controls([['pause', G.paused ? L('Продолжить', 'Continue') : L('Пауза', 'Pause'), G.paused, function () { self.togglePause(); }],
                     ['morning', L('Утро сейчас', 'Morning now'), '', function () {
                       TV.dialog({ title: L('Закончить ночь?', 'End the night?'), text: L('Кто не сделал ход — пропустит его.', 'Anyone who hasn\'t moved skips their move.'),
                                   buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Да, утро', 'Yes, morning'), onPick: function () { A.party.skip(); } }] });
                     }], ['menu', L('Меню', 'Menu'), '', function () { self.menu(); }]]);
    },
    ph_dawn: function (t) {
      var self = this, i;
      this.tNum = null;
      if (!G.beat) {
        this.eyebrow.textContent = L('Утро · день ', 'Morning · day ') + G.no;
        this.narr.textContent = t.morning;
        this.sub.textContent = t.wake;
      } else if (G.res.deaths.length) {
        this.eyebrow.textContent = L('Утро · день ', 'Morning · day ') + G.no;
        this.narr.textContent = t.lost;
        this.sub.textContent = G.res.prevented ? t.saved : '';
        var list = el('div', 'mf-deaths tv-stagger' + (G.res.deaths.length > 2 ? ' is-many' : ''), null, this.center);
        for (i = 0; i < G.res.deaths.length; i++) {
          var id = G.res.deaths[i], c = el('div', 'mf-death tv-anim-pop', null, list);
          el('div', 'mf-death-name', nm(id), c);
          el('div', 'mf-death-cap', t.nightOut + (G.opts.reveal ? ' · ' + roleName(id) : ''), c);
        }
      } else {
        this.eyebrow.textContent = L('Утро · день ', 'Morning · day ') + G.no;
        this.narr.textContent = t.calm;
        this.sub.textContent = G.res.prevented ? t.saved : t.calmSub;
      }
      this.controls([['next', L('Дальше', 'Next'), '', function () { A.party.skip(); }], ['menu', L('Меню', 'Menu'), '', function () { self.menu(); }]]);
    },
    ph_last: function (t) {
      var self = this, head = lastHead();
      if (!head) { return; }
      this.eyebrow.textContent = L('День ', 'Day ') + G.no + L(' · последнее слово', ' · last words');
      this.narr.textContent = L('Последнее слово', 'Last words');
      var srow = el('div', 'mf-speak-row', null, this.center);
      var spk = el('div', 'mf-speaker', null, srow);
      el('div', 'mf-speaker-name', nm(head.id), spk);
      var cap = (head.kind === 'night' ? t.nightOut : t.dayOut) + (G.opts.reveal ? ' · ' + roleName(head.id) : '');
      el('div', 'mf-speaker-cap', cap, spk);
      if (head.kami) {
        this.sub.textContent = head.took ? roleCap('kami') + ' ' + t.kamiTake + ': ' + nm(head.took) + (G.opts.reveal ? ' (' + roleName(head.took) + ')' : '') :
                               (head.done ? roleCap('kami') + L(' никого не забирает', ' takes nobody along') : roleCap('kami') + L(' выбирает на телефоне, кого забрать с собой…', ' is choosing on their phone who to take along…'));
      } else { this.sub.textContent = G.L.queue.length > 1 ? L('Следом: ', 'Next: ') + nm(G.L.queue[1].id) : L('Потом — ', 'Then — ') + (G.L.then === 'speech' ? L('обсуждение', 'discussion') : L('ночь', 'night')); }
      this.tTotal = G.opts.lastSecs * 1000;
      this.timerBox(null, srow);
      this.controls([['next', L('Дальше', 'Next'), '', function () { A.party.skip(); }], ['more', L('+30 с', '+30 s'), '', function () { A.party.extend(30); }],
                     ['menu', L('Меню', 'Menu'), '', function () { self.menu(); }]]);
    },
    ph_speech: function (t) {
      var self = this, D = G.D, sp = D.order[D.i];
      this.eyebrow.textContent = L('День ', 'Day ') + G.no + (D.kind === 'defense' ? L(' · оправдания', ' · defence') : L(' · обсуждение', ' · discussion')) + ' · ' + (D.i + 1) + L(' из ', ' of ') + D.order.length;
      this.narr.textContent = D.kind === 'defense' ? L('Оправдывается', 'Defending') : L('Говорит', 'Speaking');
      var srow = el('div', 'mf-speak-row', null, this.center);
      var spk = el('div', 'mf-speaker', null, srow);
      el('div', 'mf-speaker-name', seatOf(sp) + '. ' + nm(sp), spk);
      var nxt = D.order[D.i + 1];
      el('div', 'mf-speaker-cap', nxt ? L('Следом: ', 'Next: ') + nm(nxt) : (D.kind === 'defense' ? L('Потом — переголосование', 'Then — revote') : L('Потом — голосование', 'Then — vote')), spk);
      this.sub.textContent = D.kind === 'defense' ? L('Голоса разделились поровну. У каждого — ', 'The votes are tied. Each gets ') + DEFENSE_SECS + L(' секунд, потом голосуем снова.', ' seconds, then we vote again.') :
        (G.opts.nominate === 'nom' ? L('Выставить подозреваемого можно с телефона — одного за день.', 'Nominate a suspect from your phone — one a day.') : L('После речей голосуем за любого.', 'After the speeches, vote for anyone.'));
      this.tTotal = (D.kind === 'defense' ? DEFENSE_SECS : G.opts.speech) * 1000;
      this.timerBox(null, srow);
      if (G.opts.nominate === 'nom' && D.kind === 'talk') {
        var noms = el('div', 'mf-noms', null, this.center);
        el('span', 'mf-noms-label', D.noms.length ? L('На голосовании:', 'Up for the vote:') : L('Пока никого не выставили', 'Nobody nominated yet'), noms);
        for (var i = 0; i < D.noms.length; i++) {
          var by = null, k;
          for (k in D.nomBy) { if (D.nomBy.hasOwnProperty(k) && D.nomBy[k] === D.noms[i]) { by = k; } }
          el('span', 'tv-chip mf-nom', [el('b', '', nm(D.noms[i])), by ? ' ← ' + nm(by) : ''], noms);
        }
      }
      this.controls([['next', L('Следующий', 'Next speaker'), '', function () { A.party.skip(); }], ['more', L('+30 с', '+30 s'), '', function () { A.party.extend(30); }],
                     ['pause', G.paused ? L('Продолжить', 'Continue') : L('Пауза', 'Pause'), G.paused, function () { self.togglePause(); }], ['menu', L('Меню', 'Menu'), '', function () { self.menu(); }]]);
    },
    ph_vote: function (t) {
      var self = this, V = G.V, n = 0, i;
      for (i = 0; i < V.voters.length; i++) { if (V.votes[V.voters[i]] !== undefined) { n++; } }
      this.eyebrow.textContent = L('День ', 'Day ') + G.no + ' · ' + (V.kind === 'all' ? L('последнее слово за городом', 'the town has the last word') : (V.round > 1 ? L('переголосование', 'revote') : L('голосование', 'vote')));
      this.narr.textContent = V.kind === 'all' ? L('Выгнать всех?', 'Vote them all out?') : L('Голосование', 'Vote');
      this.sub.textContent = V.kind === 'all' ? L('Снова поровну. Если большинство за — уходят все: ', 'Another tie. If the majority agrees, all of them go: ') + V.cands.map(nm).join(', ') + '.' : L('Голосуйте на телефонах. Можно выбрать «Никого».', 'Vote on your phones. You can choose “Nobody”.');
      var cands = el('div', 'mf-cands', null, this.center);
      for (i = 0; i < V.cands.length; i++) { el('div', 'mf-cand', seatOf(V.cands[i]) + '. ' + nm(V.cands[i]), cands); }
      if (G.opts.nominate === 'free' && V.round === 1 && V.kind !== 'all') { TV.clear(cands); el('div', 'mf-cand mf-cand--all', L('Любой живой игрок', 'Any living player'), cands); }
      var row = el('div', 'mf-night-row', null, this.center);
      var st = el('div', 'mf-bigstat', null, row);
      el('div', 'tv-num tv-num--m', n + ' / ' + V.voters.filter(isAlive).length, st);
      el('div', 'mf-timer-label', L('проголосовали', 'voted'), st);
      this.tTotal = (V.kind === 'all' ? 20 : G.opts.vote) * 1000;
      var tb = el('div', 'mf-timer', null, row);
      this.tNum = el('div', 'tv-num tv-num--m mf-timer-num', '', tb);
      var tr = el('div', 'tv-progress tv-progress--thick mf-timer-bar', null, tb);
      this.tBar = el('div', 'tv-progress-bar', null, tr);
      el('div', 'mf-timer-label', L('на голос', 'to vote'), tb);
      this.controls([['close', L('Подвести итог', 'Count the votes'), '', function () { A.party.skip(); }], ['more', L('+15 с', '+15 s'), '', function () { A.party.extend(15); }],
                     ['menu', L('Меню', 'Menu'), '', function () { self.menu(); }]]);
    },
    ph_verdict: function (t) {
      var self = this, v = G.verdict, i;
      this.tNum = null;
      this.eyebrow.textContent = L('День ', 'Day ') + G.no + L(' · итог', ' · result');
      if (v.reason === 'nonoms') {
        this.narr.textContent = L('Никого не выставили', 'Nobody was nominated');
        this.sub.textContent = L('Голосования не будет. ', 'No vote. ') + t.night.fall;
      } else if (v.reason === 'allno') {
        this.narr.textContent = t.noneOut;
        this.sub.textContent = L('За то, чтобы выгнать всех: ', 'For voting them all out: ') + v.yes + L(', против: ', ', against: ') + v.no + '.';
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
            el('div', 'mf-bar-name', k === 'none' ? L('Никого', 'Nobody') : nm(k), row);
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
          this.sub.textContent = L('Поровну: ', 'Tie: ') + v.ids.map(nm).join(', ') + '. ' +
            ({ defense: L('Оправдания — и переголосование.', 'Defence speeches — then a revote.'), askall: L('Снова поровну — решаем, выгнать ли всех.', 'Another tie — decide whether to vote them all out.'), allout: L('По правилам партии уходят все.', 'By this game\'s rules, all of them go.'), none: L('По правилам партии никто не уходит.', 'By this game\'s rules, nobody goes.') })[v.next];
        } else {
          this.sub.textContent = t.noneOut + (v.withNone ? L(': «Никого» набрал столько же голосов.', ': “Nobody” got just as many votes.') : '.');
        }
      }
      this.controls([['next', L('Дальше', 'Next'), '', function () { A.party.skip(); }], ['menu', L('Меню', 'Menu'), '', function () { self.menu(); }]]);
    },
    togglePause: function () { if (G.paused) { A.party.resume(); } else { A.party.pause(); } this.ctrlKey = null; this.paint(); },
    menu: function () {
      var self = this, wasPaused = G.paused;
      A.party.pause();
      var btns = [{ label: L('Продолжить', 'Continue'), primary: true, onPick: function () { A.party.resume(); } }];
      if (G.endsAt) { btns.push({ label: L('+30 секунд', '+30 seconds'), onPick: function () { A.party.extend(30); if (!wasPaused) { A.party.resume(); } } }); }
      btns.push({ label: L('Исключить игрока', 'Remove a player'), onPick: function () { TV.go('kick'); } });
      btns.push({ label: L('Завершить партию', 'End the game'), onPick: function () {
        TV.dialog({ title: L('Завершить партию?', 'End the game?'), text: L('Покажем все роли и историю. Победителем считается тот, кто сейчас впереди по правилам, иначе — ничья.', 'We\'ll show all the roles and the story. Whoever is ahead by the rules right now wins; otherwise it\'s a draw.'),
                    buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Завершить', 'End'), onPick: function () { A.party.finish(); } }] });
      } });
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Таймер остановлен. Партию можно продолжить и после выхода в меню.', 'The timer is stopped. You can continue the game after going to the menu.'), buttons: btns,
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
      var ui = TV.layout(root, { title: T().title, sub: L('Исключить игрока', 'Remove a player'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('исключить', 'remove')], [L('Назад', 'Back'), L('назад', 'back')]] });
      el('p', 'tv-lead', L('Исключённый игрок выбывает, его роль считается раскрытой. Телефон вернётся на экран входа.', 'A removed player is out and their role counts as revealed. Their phone goes back to the join screen.'), ui.body);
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
            TV.dialog({ title: L('Исключить: ', 'Remove ') + nm(id) + '?', text: L('Это нельзя отменить.', 'This can\'t be undone.'),
                        buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Исключить', 'Remove'), onPick: function () { TV.back(); kick(id); } }] });
          });
        })(list[i]);
      }
      if (!list.length) { grid.appendChild(TV.button(L('Назад', 'Back'), function () { TV.back(); }, 'tv-btn--primary')); }
    }
  });

  /* ------------------------------------------------------------------- final */
  TV.screen('final', {
    render: function (root) {
      var self = this, t = T(), w = G.winner, i;
      root.classList.add('mf-final-screen');
      var ui = TV.layout(root, { title: t.title, sub: L('Итоги', 'Results'), hints: [['▲ ▼ ◀ ▶', L('выбор и листать', 'select and scroll')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'mf-final', null, ui.body);
      var left = el('div', 'mf-final-left', null, wrap);
      var ban = el('div', 'mf-banner mf-banner--' + w + ' tv-anim-pop', null, left);
      el('div', 'mf-banner-title', t.win[w][0], ban);
      el('div', 'mf-banner-sub', t.win[w][1] + L(' Ночей: ', ' Nights: ') + G.no + '.', ban);
      var roles = el('div', 'mf-roles' + (G.seats.length > 10 ? ' is-dense' : ''), null, left);
      for (i = 0; i < G.seats.length; i++) {
        var id = G.seats[i], r = roleOf(id), tm = M.TEAM[r];
        var won = (w === 'town' && tm === 'town') || (w === 'mafia' && tm === 'mafia') || (w === 'maniac' && tm === 'solo');
        var c = el('div', 'mf-rrow mf-team--' + tm + (isAlive(id) ? '' : ' is-out') + (won ? ' is-won' : ''), null, roles);
        el('div', 'mf-rrow-name', nm(id), c);
        el('div', 'mf-rrow-role', t.roles[r].name, c);
      }
      var row = el('div', 'tv-row mf-final-btns', null, left);
      row.appendChild(TV.button(L('Ещё партия', 'Play again'), function () { A.party.backToLobby(); TV.replace('lobby'); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      /* 1.1.0: both choices on the phones too; the first to get a majority wins (party.js voteButtons) */
      var nv = room && present().length ? room.voteButtons([row.children[0], row.children[1]], { key: 'final' + G.no + ':' + Date.now() }) : null;
      if (nv) { el('div', 'mf-vote', [nv.badge()], left); }
      var right = el('div', 'mf-final-right', null, wrap);
      el('div', 'tv-eyebrow', L('Как это было', 'How it went'), right);
      var tl = el('div', 'mf-timeline tv-scroll', null, right);
      for (i = 0; i < G.log.length; i++) {
        var e = G.log[i];
        var item = el('div', 'mf-tl mf-tl--' + e.part, null, tl);
        item.setAttribute('data-focus', '');
        item.setAttribute('data-id', 'tl-' + i);
        el('div', 'mf-tl-head', (e.part === 'night' ? L('☾ Ночь ', '☾ Night ') : L('☀ День ', '☀ Day ')) + e.n, item);
        for (var j = 0; j < e.lines.length; j++) { el('div', 'mf-tl-line', e.lines[j], item); }
      }
      var gut = this.instinct();
      if (gut) {
        var g = el('div', 'mf-tl mf-tl--gut', null, tl);
        g.setAttribute('data-focus', '');
        g.setAttribute('data-id', 'tl-gut');
        el('div', 'mf-tl-head', L('Чутьё города', 'The town\'s instincts'), g);
        for (i = 0; i < gut.length; i++) { el('div', 'mf-tl-line', gut[i], g); }
      }
    },
    instinct: function () {
      var t = T(), out = [];
      function top(map) { var best = null, k; for (k in map) { if (map.hasOwnProperty(k) && G.players[k] && (!best || map[k] > map[best])) { best = k; } } return best; }
      var s = top(G.sus), tr = top(G.trust);
      if (s) { out.push(L('Больше всех подозревали: ', 'Most suspected: ') + nm(s) + ' (' + G.sus[s] + ') — ' + (M.isBlack(roleOf(s)) ? L('и не зря: ', 'rightly so: ') : L('а это ', 'but they were: ')) + roleName(s)); }
      if (tr) { out.push(L('Больше всех доверяли: ', 'Most trusted: ') + nm(tr) + ' (' + G.trust[tr] + ') — ' + roleName(tr)); }
      return out.length ? out : null;
    },
    onShow: function () { A.scene('game', G && G.winner === 'town' ? 'day' : 'night'); },
    leave: function () { closeRoom(); TV.home(); },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        var self = this;
        TV.dialog({ title: L('Выйти в меню?', 'Go to the menu?'), text: L('Комната закроется, телефоны отключатся.', 'The room will close and phones will disconnect.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Выйти', 'Exit'), onPick: function () { self.leave(); } }] });
        return true;
      }
      return false;
    }
  });
})();
