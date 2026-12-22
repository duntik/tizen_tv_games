/* «Своя игра» — the game: controller (timers, verdicts, specials, final), phone views, the game screen. */
(function (A) {
  'use strict';
  var S = Svoya, el = A.el;
  var READ_PENALTY = 1000;          /* a press before the signal locks that player for 1 s */
  var AUCTION_SEC = 20, REMOVE_SEC = 20, STAKE_SEC = 30, FINAL_SEC = 45, GRACE = 1500;

  /* ephemeral state (not persisted): deadlines, false starts, the picker's phone menu */
  var live = A.live = { readEnd: 0, buzzEnd: 0, ansEnd: 0, turnEnd: 0, stakeEnd: 0, finalEnd: 0,
    fs: {}, fsn: {}, att: 0, pickRow: null, pickN: 0, flash: null, timeUp: false, presses: [] };
  function resetLive() {
    live.readEnd = live.buzzEnd = live.ansEnd = live.turnEnd = live.stakeEnd = live.finalEnd = 0;
    live.fs = {}; live.fsn = {}; live.att = 0; live.pickRow = null; live.pickN = 0; live.flash = null; live.timeUp = false;
  }
  function G() { return A.G; }
  function name(pid) { var g = A.G; if (g && g.P[pid]) { return g.P[pid].name; } var p = A.hub.room && A.hub.room.player(pid); return p ? p.name : '?'; }
  function phones() { return !!(A.G && A.G.cfg.mode === 'phones'); }
  function hostPhone() { var g = A.G; return !!(g && g.hostId && A.online(g.hostId)); }
  function onlineFn(pid) { return A.online(pid); }

  /* ============================================================ start / stop */
  A.startGame = function (mode) {
    var cfg = Svoya.cfgWith(A.prefs.cfg);
    cfg.mode = mode;
    cfg.festive = A.festiveSetup && A.nyVisible();
    var players = [], i;
    if (mode === 'phones') {
      var list = A.roomPlayers();
      for (i = 0; i < list.length; i++) { if (list[i].id !== A.lobbyHost) { players.push({ id: list[i].id, name: list[i].name }); } }
    } else {
      for (i = 0; i < A.prefs.teams; i++) { players.push({ id: 't' + (i + 1), name: S.TEAM_NAMES[i] }); }
    }
    if (players.length < S.MIN_PLAYERS) { TV.toast('Нужно хотя бы ' + S.MIN_PLAYERS + ' игрока'); return false; }
    if (players.length > S.MAX_PLAYERS) { TV.toast('Не больше ' + S.MAX_PLAYERS + ' игроков — лишних удалите в лобби'); return false; }
    var pkg = cfg.festive ? null : A.findPackage(A.prefs.pkg), built;
    if (pkg) {
      built = S.buildPackage(pkg);
      built.title = pkg.title;
    } else {
      var sets = A.chosenSets().slice();
      if (cfg.festive && sets.indexOf(A.sets.bundled) < 0) { sets.unshift(A.sets.bundled); }
      built = S.buildMixed(sets, cfg, { rng: Math.random, used: A.used() });
      if (typeof built === 'string') { TV.dialog({ title: 'Не хватает вопросов', text: built + '. Добавьте наборы вопросов или выберите короткую игру.' }); return false; }
      built.title = cfg.festive ? 'Новогодняя игра' : '';
    }
    if (!built.rounds.length) { TV.dialog({ title: 'Пакет пустой', text: 'В пакете не нашлось текстовых вопросов.' }); return false; }
    var g = S.newGame(cfg, players, built, Math.random);
    if (mode === 'phones' && A.lobbyHost && A.hub.room && A.hub.room.player(A.lobbyHost)) { g.hostId = A.lobbyHost; }
    g.started = A.now();
    A.markUsed(built.ids);
    A.G = g;
    A.inGame = true;
    resetLive();
    A.sent = {};
    A.changed();
    TV.go('game');
    return true;
  };
  A.resumeGame = function (saved) {
    var g = saved.G;
    g.cfg = Svoya.cfgWith(g.cfg);
    A.G = g;
    A.inGame = true;
    resetLive();
    /* a question that was open for buzzing goes back to «reading»; the host opens it again */
    if (g.phase === 'q' && g.cur && g.cur.stage === 'open') { g.cur.stage = 'read'; }
    if (g.phase === 'q' && g.cur && g.cur.stage === 'read' && g.cfg.signal === 'auto') { live.readEnd = A.now() + 4000; }
    armTimers();
    A.sent = {};
    A.changed();
    TV.go('game');
  };
  A.leaveGame = function () {
    A.inGame = false;
    A.G = null;
    resetLive();
    TV.store.remove('game');
    A.syncPhones();
  };
  /* the game is kept; the TV goes to the menu */
  A.suspendGame = function () {
    A.save();
    A.inGame = false;
    A.G = null;
    resetLive();
    A.syncPhones();
  };

  A.joined = function (p) {
    var g = A.G;
    if (g && A.inGame && g.cfg.mode === 'phones' && g.phase !== 'over' && p.id !== g.hostId) {
      if (!g.P[p.id]) {
        if (S.active(g).length >= S.MAX_PLAYERS) { TV.toast(p.name + ' не поместился: максимум ' + S.MAX_PLAYERS + ' игроков'); }
        else { S.addPlayer(g, p); TV.toast(p.name + ' в игре'); }
      } else if (g.P[p.id].gone) { g.P[p.id].gone = false; }
      else if (g.P[p.id].name !== p.name) { g.P[p.id].name = p.name; }
    }
    A.changed();
  };
  A.dropPlayer = function (pid, kick) {
    if (kick && A.hub.room) { A.hub.room.kick(pid); }
    if (A.lobbyHost === pid) { A.lobbyHost = null; TV.store.set('lobbyHost', null); }
    var g = A.G;
    if (g && g.P[pid]) {
      S.removePlayer(g, pid);
      if (g.phase === 'q' && g.cur && g.cur.ans === pid && g.cur.stage === 'answer') { verdict(false); return; }
      if (g.phase === 'q' && g.cur && g.cur.stage === 'auction' && S.auctionTurn(g) === pid) { auctionAuto(); return; }
    }
    if (g && g.hostId === pid) { g.hostId = null; }
    A.changed();
  };

  /* ============================================================= controller */
  function armTimers() {
    var g = A.G, now = A.now();
    if (!g) { return; }
    if (g.phase === 'q' && g.cur) {
      if (g.cur.stage === 'auction') { live.turnEnd = now + AUCTION_SEC * 1000; }
      if (g.cur.stage === 'answer') { live.ansEnd = now + g.cfg.answerSec * 1000 + (S.solo(g) ? S.readMs(S.curCell(g).q) : 0); }
    }
    if (g.phase === 'final' && g.fin) {
      if (g.fin.stage === 'remove') { live.turnEnd = now + REMOVE_SEC * 1000; }
      if (g.fin.stage === 'stake') { live.stakeEnd = now + STAKE_SEC * 1000; }
      if (g.fin.stage === 'answer') { live.finalEnd = now + FINAL_SEC * 1000; }
    }
  }

  A.pickCell = function (r, c) {
    var g = A.G;
    if (!g || g.phase !== 'board') { return; }
    if (!S.pick(g, r, c)) { return; }
    live.att = 0; live.fs = {}; live.timeUp = false; live.pickRow = null; live.pickN++;
    var cur = g.cur;
    if (cur.kind === 'norisk') { S.setAnswerer(g, g.picker); }
    if (cur.stage === 'read' && g.cfg.signal === 'auto' && g.cfg.mode === 'phones') { live.readEnd = A.now() + S.readMs(S.curCell(g).q); }
    else { live.readEnd = 0; }
    armTimers();
    TV.sfx(cur.kind === 'plain' ? 'ok' : 'win');
    A.changed();
  };
  /* the signal: buzzers open */
  function openBuzz() {
    var g = A.G;
    if (!g || g.phase !== 'q' || !g.cur) { return; }
    if (g.cur.stage === 'read') { S.open(g); }
    if (g.cur.stage !== 'open') { return; }
    live.att++;
    live.readEnd = 0;
    live.buzzEnd = A.now() + g.cfg.buzzSec * 1000;
    TV.sfx('tick');
    A.changed();
  }
  A.openBuzz = openBuzz;
  function buzz(pid) {
    var g = A.G;
    if (!S.buzz(g, pid)) { return false; }
    live.buzzEnd = 0;
    live.timeUp = false;
    live.ansEnd = A.now() + g.cfg.answerSec * 1000;
    live.flash = pid;
    TV.sfx('ok');
    A.changed();
    return true;
  }
  A.buzzAs = function (pid) {             /* remote mode: «кто отвечает?» */
    var g = A.G;
    if (!g || !g.cur || g.cur.stage !== 'open') { return; }
    if (S.setAnswerer(g, pid)) { live.ansEnd = A.now() + g.cfg.answerSec * 1000; live.timeUp = false; TV.sfx('ok'); A.changed(); }
  };
  function verdict(right) {
    var g = A.G;
    if (!g || !g.cur || g.cur.stage !== 'answer') { return; }
    var r = S.judge(g, right);
    if (!r) { return; }
    TV.sfx(right ? 'good' : 'bad');
    live.ansEnd = 0;
    live.timeUp = false;
    if (r === 'next') {
      if (g.cfg.mode === 'phones') { openBuzz(); return; }
    }
    A.changed();
  }
  A.verdict = verdict;
  A.peek = function () {
    var g = A.G;
    if (g && g.cur && g.cur.stage === 'answer') { g.cur.peek = true; A.changed(); }
  };
  A.revealNow = function () {
    var g = A.G;
    if (!g || !g.cur || g.phase !== 'q') { return; }
    if (g.cur.stage === 'answer') { return; }
    S.reveal(g);
    live.readEnd = live.buzzEnd = 0;
    A.changed();
  };
  A.nextFromShown = function () {
    var g = A.G;
    if (!g || g.phase !== 'q' || !g.cur || g.cur.stage !== 'shown') { return; }
    var over = S.closeQuestion(g);
    if (over) { S.endRound(g); TV.sfx('win'); }
    A.changed();
  };
  A.endRoundNow = function () {
    var g = A.G;
    if (!g) { return; }
    S.endRound(g);
    A.changed();
  };
  /* break → next round / final / results */
  A.afterBreak = function () {
    var g = A.G;
    if (!g || g.phase !== 'break') { return; }
    if (S.hasNextRound(g)) { S.nextRound(g); }
    else if (g.cfg.final && g.finals.length) {
      if (S.startFinal(g)) { armTimers(); } else { finishGame(); return; }
    } else { finishGame(); return; }
    A.changed();
  };
  A.giveCat = function (pid) {
    var g = A.G;
    if (S.giveCat(g, pid)) { armTimers(); TV.sfx('ok'); A.changed(); }
  };
  A.auctionPick = function (id) {
    var g = A.G, pid = S.auctionTurn(g);
    if (!pid) { return; }
    var done = S.auctionAct(g, pid, id);
    live.turnEnd = A.now() + AUCTION_SEC * 1000;
    if (done) { armTimers(); TV.sfx('win'); } else { TV.sfx('tick'); }
    A.changed();
  };
  A.auctionSold = function () {
    var g = A.G;
    if (!g || !g.cur || g.cur.stage !== 'auction') { return; }
    S.auctionEnd(g);
    armTimers();
    TV.sfx('win');
    A.changed();
  };
  function auctionAuto() {
    var g = A.G, A_ = g.cur.auc, opts = S.auctionOptions(g);
    if (!opts.length) { A.auctionSold(); return; }
    A.auctionPick(A_.first ? opts[0].id : 'pass');
  }

  /* ------------------------------------------------------------- final */
  A.finalRemove = function (idx, pid) {
    var g = A.G;
    if (!S.finalRemove(g, idx, pid)) { return; }
    TV.sfx('back');
    armTimers();
    A.changed();
  };
  A.setStake = function (pid, v) {
    var g = A.G;
    if (!S.setStake(g, pid, v)) { return; }
    if (S.stakesDone(g, onlineFn) && g.cfg.mode === 'phones') { finalAsk(); return; }
    A.changed();
  };
  function finalAsk() {
    var g = A.G;
    if (!g.fin || g.fin.stage !== 'stake') { return; }
    S.finalAsk(g);
    live.finalEnd = A.now() + FINAL_SEC * 1000;
    TV.sfx('tick');
    A.changed();
  }
  A.finalAsk = finalAsk;
  A.setAnswer = function (pid, text) {
    var g = A.G;
    if (!S.setAnswer(g, pid, text)) { return; }
    if (S.answersDone(g, onlineFn)) { finalJudge(); return; }
    A.changed();
  };
  function finalJudge() {
    var g = A.G;
    if (!g.fin || g.fin.stage !== 'answer') { return; }
    S.finalJudgeStart(g);
    live.finalEnd = 0;
    A.changed();
  }
  A.finalJudge = finalJudge;
  A.finalVerdict = function (right) {
    var g = A.G;
    if (!S.finalJudge(g, right)) { return; }
    TV.sfx(right ? 'good' : 'bad');
    A.changed();
  };
  function finishGame() {
    var g = A.G;
    S.finish(g);
    var st = S.standings(g), top = st.length ? g.P[st[0]] : null;
    A.stats.games++;
    for (var i = 0; i < st.length; i++) { A.stats.right += g.P[st[i]].right; }
    if (top && (!A.stats.best || top.score > A.stats.best.score)) { A.stats.best = { name: top.name, score: top.score, day: A.today().toLocaleDateString('ru-RU') }; g.record = true; }
    A.saveStats();
    TV.store.remove('game');
    A.changed();
    TV.sfx('win');
    TV.replace('result');
  }
  A.finishGame = finishGame;
  A.finalDone = function () { var g = A.G; if (g && g.fin && g.fin.stage === 'done') { finishGame(); } };

  /* score correction from the pause menu */
  A.adjust = function (pid, delta) { var g = A.G; if (g && g.P[pid]) { g.P[pid].score += delta; A.changed(); } };

  /* ------------------------------------------------------------- the clock */
  A.tick = function () {
    var g = A.G, now = A.now();
    if (!g || !A.inGame) { return; }
    var dirty = false, k;
    for (k in live.fs) { if (live.fs.hasOwnProperty(k) && live.fs[k] && now >= live.fs[k]) { live.fs[k] = 0; dirty = true; } }
    if (g.phase === 'q' && g.cur) {
      var st = g.cur.stage;
      if (st === 'read' && live.readEnd && now >= live.readEnd) { openBuzz(); return; }
      if (st === 'open' && live.buzzEnd && now >= live.buzzEnd && g.cfg.mode === 'phones') {
        live.buzzEnd = 0; S.reveal(g); TV.sfx('bad'); A.changed(); return;
      }
      if (st === 'open' && g.cfg.mode === 'phones' && !S.eligible(g, onlineFn).length) { S.reveal(g); A.changed(); return; }
      if (st === 'answer' && live.ansEnd && now >= live.ansEnd && !live.timeUp) { live.timeUp = true; TV.sfx('bad'); dirty = true; }
      if (st === 'auction' && live.turnEnd && now >= live.turnEnd && g.cfg.mode === 'phones') { auctionAuto(); return; }
      if (st === 'auction' && g.cfg.mode === 'phones') {
        var t = S.auctionTurn(g);
        if (t && !A.online(t) && now >= live.turnEnd - (AUCTION_SEC - 3) * 1000) { auctionAuto(); return; }
      }
    }
    if (g.phase === 'final' && g.fin && g.cfg.mode === 'phones') {
      var F = g.fin;
      if (F.stage === 'remove' && live.turnEnd && now >= live.turnEnd) {
        A.finalRemove(F.left[Math.floor(Math.random() * F.left.length)]); return;
      }
      if (F.stage === 'stake' && live.stakeEnd && now >= live.stakeEnd) { finalAsk(); return; }
      if (F.stage === 'answer' && live.finalEnd && now >= live.finalEnd + GRACE) { finalJudge(); return; }
    }
    if (dirty) { A.changed(); }
    paintClocks();
  };

  /* ============================================================ phone views */
  function header() {
    var g = A.G;
    if (!g) { return 'Своя игра'; }
    if (g.phase === 'final') { return 'Финал'; }
    if (g.phase === 'over') { return 'Итоги'; }
    return (g.cfg.festive ? '❄ ' : '') + 'Раунд ' + (g.round + 1);
  }
  function msg(key, title, text, state, icon) {
    var v = { _key: key, type: 'message', title: title };
    if (text) { v.text = text; }
    if (state) { v.state = state; }
    if (icon) { v.icon = icon; }
    return v;
  }
  function answerLine(q) { return 'Ответ: ' + q.a + (q.alt && q.alt.length ? ' (также: ' + q.alt.slice(0, 3).join(', ') + ')' : ''); }
  function place(pid) { var st = S.standings(A.G); return st.indexOf(pid) + 1; }
  function secLeft(t) { return Math.max(1, Math.ceil((t - A.now()) / 1000)); }

  A.viewFor = function (pid) {
    var g = A.G, v;
    if (!g || !A.inGame || g.cfg.mode !== 'phones') {
      if (pid === A.lobbyHost) { v = msg('lhost', 'Ты ведущий', 'На твоём телефоне будут ответы и кнопки «Верно / Неверно». Игроки жмут свои кнопки, а ты решаешь.', null, '★'); }
      else { v = { _key: 'lobby', type: 'lobby', text: 'Смотри на телевизор — скоро начнём' }; }
      v.header = 'Своя игра';
      return v;
    }
    if (pid === g.hostId) { v = hostView(pid); }
    else if (!g.P[pid] || g.P[pid].gone) { v = msg('out', 'Игра идёт', 'Ты подключишься со следующей игры.'); }
    else { v = playerView(pid); }
    v.header = header();
    if (g.P[pid] && pid !== g.hostId) { v.score = S.fmt(g.P[pid].score); }
    return v;
  };

  function playerView(pid) {
    var g = A.G, me = g.P[pid], C = g.cur, cell, seq = g.seq, v;
    if (g.phase === 'board') {
      if (pid === g.picker) {
        if (!g.cfg.pickPhone) { return msg('bdp' + seq, 'Твой выбор!', 'Назови тему и цену — ведущий откроет вопрос.', null, '★'); }
        var R = S.board(g);
        if (live.pickRow !== null && R.rows[live.pickRow]) {
          var row = R.rows[live.pickRow], opts = [];
          for (var c = 0; c < row.cells.length; c++) { if (!row.cells[c].done) { opts.push({ id: c, text: S.fmt(row.cells[c].price), color: 'blue' }); } }
          opts.push({ id: 'back', text: '◀ Другая тема', color: 'gray' });
          return { _key: 'pp' + seq + '-' + live.pickN, type: 'choice', title: row.title, text: 'Выбери цену', options: opts };
        }
        var th = [];
        for (var r = 0; r < R.rows.length; r++) {
          var left = 0;
          for (var k = 0; k < R.rows[r].cells.length; k++) { if (!R.rows[r].cells[k].done) { left++; } }
          if (left) { th.push({ id: r, text: R.rows[r].title, color: 'blue' }); }
        }
        return { _key: 'pt' + seq + '-' + live.pickN, type: 'choice', title: 'Твой выбор!', text: 'Выбери тему', options: th.slice(0, 8) };
      }
      return msg('bd' + seq + '-' + g.picker, 'Выбирает ' + name(g.picker), 'Смотри на табло');
    }
    if (g.phase === 'q' && C) {
      cell = S.curCell(g);
      var title = S.curTheme(g) + ' · ' + S.fmt(S.stake(g));
      if (C.stage === 'cat') {
        if (pid === C.by) {
          var t = S.catTargets(g), o = [];
          for (var i = 0; i < t.length; i++) { o.push({ id: t[i], text: name(t[i]), color: g.P[t[i]].cname }); }
          return { _key: 'cat' + seq, type: 'choice', title: 'Кот в мешке!', text: 'Кому отдаёшь вопрос?', options: o };
        }
        return msg('catw' + seq, 'Кот в мешке!', name(C.by) + ' выбирает, кому отдать вопрос.', null, '?');
      }
      if (C.stage === 'auction') {
        var A_ = C.auc;
        if (S.auctionTurn(g) === pid) {
          var ao = S.auctionOptions(g), list = [];
          for (var j = 0; j < ao.length; j++) { list.push({ id: ao[j].id, text: ao[j].text, color: ao[j].id === 'pass' ? 'gray' : ao[j].id === 'allin' ? 'red' : 'green' }); }
          return { _key: 'au' + seq + '-' + A_.log.length, type: 'choice', title: 'Аукцион · твой ход',
            text: A_.leader ? 'Ставка ' + S.fmt(A_.bid) + ' — ' + name(A_.leader) + '. У тебя ' + S.fmt(me.score) + '.' : 'Номинал ' + S.fmt(A_.nominal) + '. У тебя ' + S.fmt(me.score) + '.',
            options: list, timer: { seconds: Math.max(3, secLeft(live.turnEnd)) } };
        }
        return msg('auw' + seq + '-' + A_.log.length, 'Аукцион', A_.leader ? 'Ставка ' + S.fmt(A_.bid) + ' — ' + name(A_.leader) + (A_.passed[pid] ? '. Ты спасовал(а).' : '') : 'Торги начинает ' + name(S.auctionTurn(g)), null, '$');
      }
      if (C.stage === 'read') {
        if (C.tried[pid]) { return msg('tr' + seq, 'Ты уже отвечал(а)', 'Ждём остальных.'); }
        if (g.cfg.early === 'block') {
          return { _key: 'rd' + seq + '-' + live.att, type: 'buzzer', title: title, text: cell.q, locked: true, lock_text: 'Слушай вопрос…' };
        }
        if (live.fs[pid]) { return { _key: 'fs' + seq + '-' + (live.fsn[pid] || 0), type: 'buzzer', title: 'Фальстарт — пауза 1 секунда', text: cell.q, locked: true, lock_text: 'Рано!' }; }
        return { _key: 'rd' + seq + '-' + live.att + '-' + (live.fsn[pid] || 0), type: 'buzzer', title: title + ' · жми после сигнала', text: cell.q,
          button: 'Жди сигнала', done_text: 'Рано!' };
      }
      if (C.stage === 'open') {
        if (C.tried[pid]) { return msg('tr' + seq + '-' + live.att, 'Ты уже отвечал(а)', 'Ждём остальных.'); }
        if (!S.canBuzz(g, pid)) { return msg('nb' + seq, title, 'Ждём…'); }
        var fsk = live.fs[pid] ? 'L' : '';
        var bv = { _key: 'op' + seq + '-' + live.att + '-' + (live.fsn[pid] || 0) + fsk, type: 'buzzer', title: title, text: cell.q, button: 'Жми!', done_text: 'Нажато!',
          timer: { seconds: Math.max(1, secLeft(live.buzzEnd)) } };
        if (fsk) { bv.locked = true; bv.lock_text = 'Рано!'; bv.title = 'Фальстарт — пауза 1 секунда'; }
        return bv;
      }
      if (C.stage === 'answer') {
        if (C.ans === pid) { return msg('an' + seq + '-' + live.att + '-' + pid, 'Отвечай!', (S.solo(g) ? title + '. ' : '') + 'Скажи ответ вслух.', null, '!'); }
        return msg('ao' + seq + '-' + live.att + '-' + C.ans, 'Отвечает ' + name(C.ans), C.kind === 'cat' ? 'Кот в мешке: ' + title : title);
      }
      if (C.stage === 'shown') {
        var mine = C.tried[pid], q = cell;
        var txt = (q.c ? q.c : '');
        if (mine === 'good') { return msg('sh' + seq, 'Верно! +' + S.fmt(C.last && C.last.pid === pid ? C.last.delta : S.stake(g)), answerLine(q).replace(/^Ответ: /, ''), 'good'); }
        if (mine === 'bad') { return msg('sh' + seq, 'Неверно', answerLine(q) + (txt ? '. ' + txt : ''), 'bad'); }
        return msg('sh' + seq, answerLine(q), txt);
      }
    }
    if (g.phase === 'break') {
      return msg('br' + g.round, 'Конец раунда', 'Ты на ' + place(pid) + '-м месте: ' + S.fmt(me.score) + '.', null, String(place(pid)));
    }
    if (g.phase === 'final' && g.fin) {
      var F = g.fin, inF = F.who.indexOf(pid) >= 0, ft = S.finalTheme(g);
      if (!inF) {
        if (F.stage === 'done' && F.verdict) { return msg('fo-done', 'Финал сыгран', 'Смотри итоги на телевизоре.'); }
        return msg('fo', 'Финал', 'В финал проходят игроки со счётом больше нуля. Болей за финалистов!');
      }
      if (F.stage === 'remove') {
        if (S.finalTurn(g) === pid) {
          var fo = [];
          for (var x = 0; x < F.left.length; x++) { fo.push({ id: F.left[x], text: g.finals[F.left[x]].title, color: 'gray' }); }
          return { _key: 'fr' + F.removed.length, type: 'choice', title: 'Финал · твой ход', text: 'Убери тему, которую не хочешь играть', options: fo,
            timer: { seconds: Math.max(3, secLeft(live.turnEnd)) } };
        }
        return msg('frw' + F.removed.length, 'Финал', 'Темы убирает ' + name(S.finalTurn(g)) + '.');
      }
      if (F.stage === 'stake') {
        if (F.stakes[pid] === undefined) {
          return { _key: 'fk', type: 'number', title: 'Тема финала: ' + ft.title, text: 'Твоя ставка — от 1 до ' + S.fmt(me.score), min: 1, max: Math.max(1, me.score), unit: 'очк.',
            button: 'Ставлю', timer: { seconds: Math.max(3, secLeft(live.stakeEnd)) } };
        }
        return msg('fkd', 'Ставка принята', 'Ставка: ' + S.fmt(F.stakes[pid]) + '. Ждём остальных.', null, '✓');
      }
      if (F.stage === 'answer') {
        if (F.answers[pid] === undefined) {
          return { _key: 'fa', type: 'text', title: ft.title + ' · ставка ' + S.fmt(F.stakes[pid]), text: ft.q.q, max: 60, placeholder: 'Твой ответ',
            button: 'Отправить', timer: { seconds: Math.max(3, secLeft(live.finalEnd)) } };
        }
        return msg('fad', 'Ответ принят', '«' + F.answers[pid] + '»', null, '✓');
      }
      if (F.stage === 'judge' || F.stage === 'done') {
        var vd = F.verdict[pid];
        if (vd) { return msg('fv' + vd, vd === 'good' ? 'Верно!' : 'Неверно', (vd === 'good' ? '+' : '−') + S.fmt(F.stakes[pid]) + '. ' + answerLine(ft.q), vd); }
        return msg('fj', 'Проверяем ответы', 'Ведущий смотрит, что вы написали.');
      }
    }
    if (g.phase === 'over') {
      var pl = place(pid);
      return msg('over', pl === 1 ? 'Победа!' : 'Игра окончена', pl + '-е место: ' + S.fmt(me.score) + '.', pl === 1 ? 'good' : null, String(pl));
    }
    return msg('wait', 'Своя игра', 'Смотри на телевизор.');
  }

  /* the host's phone: answers + judging buttons, a remote in the pocket */
  function hostView() {
    var g = A.G, C = g.cur, seq = g.seq;
    function ch(key, title, text, options) { return { _key: key, type: 'choice', title: title, text: text, options: options }; }
    if (g.phase === 'board') { return msg('hb' + seq + '-' + g.picker, 'Ты ведущий', 'Выбирает ' + name(g.picker) + '. Вопрос откроется на телевизоре.', null, '★'); }
    if (g.phase === 'q' && C) {
      var cell = S.curCell(g), title = S.curTheme(g) + ' · ' + S.fmt(S.stake(g)), ans = answerLine(cell);
      if (C.stage === 'cat') {
        var t = S.catTargets(g), o = [];
        for (var i = 0; i < t.length; i++) { o.push({ id: t[i], text: name(t[i]), color: g.P[t[i]].cname }); }
        return ch('hc' + seq, 'Кот в мешке', name(C.by) + ' отдаёт вопрос. ' + ans, o);
      }
      if (C.stage === 'auction') { return ch('hau' + seq + '-' + C.auc.log.length, 'Аукцион', (C.auc.leader ? 'Ставка ' + S.fmt(C.auc.bid) + ' — ' + name(C.auc.leader) + '. ' : '') + ans, [{ id: 'sold', text: 'Продано!', color: 'yellow' }]); }
      if (C.stage === 'read') { return ch('hr' + seq + '-' + live.att, title, cell.q + ' — ' + ans, [{ id: 'open', text: 'Можно жать!', color: 'green' }, { id: 'close', text: 'Показать ответ', color: 'gray' }]); }
      if (C.stage === 'open') { return ch('ho' + seq + '-' + live.att, title, ans, [{ id: 'close', text: 'Никто — показать ответ', color: 'gray' }]); }
      if (C.stage === 'answer') { return ch('ha' + seq + '-' + live.att + '-' + C.ans, 'Отвечает ' + name(C.ans), ans, [{ id: 'right', text: 'Верно', color: 'green' }, { id: 'wrong', text: 'Неверно', color: 'red' }]); }
      if (C.stage === 'shown') { return ch('hs' + seq, title, ans, [{ id: 'next', text: 'Дальше', color: 'blue' }]); }
    }
    if (g.phase === 'break') { return ch('hbr' + g.round, 'Конец раунда', 'Счёт на телевизоре.', [{ id: 'next', text: S.hasNextRound(g) ? 'Следующий раунд' : g.cfg.final && g.finals.length ? 'К финалу' : 'Итоги', color: 'blue' }]); }
    if (g.phase === 'final' && g.fin) {
      var F = g.fin, ft = S.finalTheme(g);
      if (F.stage === 'remove') { return msg('hfr' + F.removed.length, 'Финал', 'Темы убирает ' + name(S.finalTurn(g)) + '.'); }
      if (F.stage === 'stake') { return ch('hfk', 'Финал: ставки', 'Тема: ' + ft.title + '. ' + answerLine(ft.q), [{ id: 'ask', text: 'Все поставили — вопрос', color: 'blue' }]); }
      if (F.stage === 'answer') { return ch('hfa', 'Финал: пишут ответы', answerLine(ft.q), [{ id: 'judge', text: 'Проверять ответы', color: 'blue' }]); }
      if (F.stage === 'judge') {
        var w = S.finalJudgeWho(g), typed = F.answers[w];
        return ch('hfj' + F.judged, name(w) + ' · ставка ' + S.fmt(F.stakes[w]), (typed !== undefined ? 'Написал(а): «' + typed + '». ' : 'Ответа нет. ') + answerLine(ft.q),
          [{ id: 'right', text: 'Верно', color: 'green' }, { id: 'wrong', text: 'Неверно', color: 'red' }]);
      }
      if (F.stage === 'done') { return ch('hfd', 'Финал сыгран', 'Все ответы проверены.', [{ id: 'end', text: 'Итоги', color: 'blue' }]); }
    }
    return msg('hw', 'Ты ведущий', 'Смотри на телевизор.', null, '★');
  }

  A.onPhoneEvent = function (player, ev) {
    var pid = player.id, key = A.eventKey(pid, ev), g = A.G;
    if (!key) { return; }
    A.sent[pid].answered = true;
    if (!g || !A.inGame || g.cfg.mode !== 'phones') { A.syncPhones(); return; }
    var val = ev.value, p2 = key.slice(0, 2), p3 = key.slice(0, 3);
    if (pid === g.hostId) { hostEvent(key, val); A.syncPhones(); return; }
    if (p2 === 'pt' && g.phase === 'board' && g.picker === pid) { live.pickRow = typeof val === 'number' ? val : null; live.pickN++; A.changed(); return; }
    if (p2 === 'pp' && g.phase === 'board' && g.picker === pid) {
      if (val === 'back') { live.pickRow = null; live.pickN++; A.changed(); return; }
      if (live.pickRow !== null) { A.pickCell(live.pickRow, val); }
      return;
    }
    if (p2 === 'rd' && g.phase === 'q' && g.cur && g.cur.stage === 'read' && g.cfg.early === 'penalty') {
      live.fs[pid] = A.now() + READ_PENALTY;
      live.fsn[pid] = (live.fsn[pid] || 0) + 1;
      TV.sfx('bad');
      A.changed();
      return;
    }
    if (p2 === 'op' && ev.type === 'press') {
      live.presses.push({ pid: pid, at: ev.at, att: live.att, seq: g.seq });
      if (live.presses.length > 40) { live.presses.shift(); }
      if (g.phase === 'q' && g.cur && g.cur.stage === 'open' && !live.fs[pid]) { if (!buzz(pid)) { A.syncPhones(); } }
      else { A.syncPhones(); }
      return;
    }
    if (p3 === 'cat' && g.cur && g.cur.by === pid) { A.giveCat(val); return; }
    if (p2 === 'au' && g.cur && g.cur.stage === 'auction' && S.auctionTurn(g) === pid) { A.auctionPick(val); return; }
    if (p2 === 'fr') { A.finalRemove(val, pid); return; }
    if (p2 === 'fk') { A.setStake(pid, val); return; }
    if (p2 === 'fa') { A.setAnswer(pid, val); return; }
    A.syncPhones();
  };
  function hostEvent(key, val) {
    var g = A.G, C = g.cur;
    if (key.slice(0, 2) === 'hc') { A.giveCat(val); return; }
    if (key.slice(0, 3) === 'hau') { if (val === 'sold') { A.auctionSold(); } return; }
    if (key.slice(0, 2) === 'hr') { if (val === 'open') { openBuzz(); } else { A.revealNow(); } return; }
    if (key.slice(0, 2) === 'ho') { A.revealNow(); return; }
    if (key.slice(0, 2) === 'ha') { if (C && C.stage === 'answer') { verdict(val === 'right'); } return; }
    if (key.slice(0, 2) === 'hs') { A.nextFromShown(); return; }
    if (key.slice(0, 3) === 'hbr') { A.afterBreak(); return; }
    if (key === 'hfk') { finalAsk(); return; }
    if (key === 'hfa') { finalJudge(); return; }
    if (key.slice(0, 3) === 'hfj') { A.finalVerdict(val === 'right'); return; }
    if (key === 'hfd') { A.finalDone(); return; }
  }

  /* ============================================================ the screen */
  var KEY = TV.KEY;

  function plate(pid, parent) {
    var g = A.G, p = g.P[pid], C = g.cur;
    var d = el('div', 'sv-plate', null, parent);
    d.style.setProperty('--c', p.color);
    var state = '';
    if (g.phase === 'board' && g.picker === pid) { state = ' is-picker'; }
    if (C && C.ans === pid) { state = ' is-answering'; }
    if (C && C.tried[pid] === 'bad') { state += ' is-missed'; }
    if (C && C.tried[pid] === 'good') { state += ' is-got'; }
    if (g.cfg.mode === 'phones' && !A.online(pid)) { state += ' is-offline'; }
    d.className += state;
    el('div', 'sv-plate-name', p.name, d);
    el('div', 'sv-plate-score' + (p.score < 0 ? ' is-neg' : ''), S.fmt(p.score), d);
    if (g.phase === 'board' && g.picker === pid) { el('div', 'sv-plate-tag', 'выбирает', d); }
    else if (C && C.ans === pid) { el('div', 'sv-plate-tag', 'отвечает', d); }
    else if (g.cfg.mode === 'phones' && !A.online(pid)) { el('div', 'sv-plate-tag is-dim', 'нет связи', d); }
    return d;
  }
  function scoreBar(parent) {
    var g = A.G, bar = el('div', 'sv-scores', null, parent), act = S.active(g);
    bar.className += ' n' + act.length;
    for (var i = 0; i < act.length; i++) { plate(act[i], bar); }
    return bar;
  }
  function clock(parent, endKey, total, label) {
    var c = el('div', 'sv-clock', null, parent);
    c.setAttribute('data-clock', endKey);
    c.setAttribute('data-total', String(total));
    var bar = el('div', 'sv-clock-track', null, c);
    el('div', 'sv-clock-bar', null, bar);
    el('div', 'sv-clock-num', '', c);
    if (label) { el('div', 'sv-clock-label', label, c); }
    return c;
  }
  function paintClocks() {
    var c = TV.current();
    if (!c || c.name !== 'game') { return; }
    var list = c.root.querySelectorAll('[data-clock]'), now = A.now();
    for (var i = 0; i < list.length; i++) {
      var end = live[list[i].getAttribute('data-clock')] || 0, total = +list[i].getAttribute('data-total') || 1;
      var left = Math.max(0, end - now), secs = Math.ceil(left / 1000);
      list[i].style.setProperty('--p', Math.min(1, left / (total * 1000)).toFixed(3));
      list[i].querySelector('.sv-clock-num').textContent = end ? String(secs) : '';
      list[i].classList.toggle('is-urgent', !!end && secs <= 3);
      list[i].classList.toggle('is-off', !end);
    }
  }
  function count(o) { var n = 0; for (var k in o) { if (o.hasOwnProperty(k)) { n++; } } return n; }
  function btn(label, fn, cls, id, auto) { return TV.button(label, fn, cls || '', { id: id, autofocus: !!auto }); }
  function playerBtn(pid, fn, id, auto, digit) {
    var g = A.G, p = g.P[pid], b = btn('', fn, 'sv-pbtn', id, auto);
    b.style.setProperty('--c', p.color);
    if (digit) { el('span', 'sv-pbtn-num', String(digit), b); }
    el('span', 'sv-pbtn-name', p.name, b);
    return b;
  }

  function hintsFor() {
    var g = A.G, C = g && g.cur;
    if (!g) { return [['Назад', 'меню']]; }
    if (g.phase === 'board') { return [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть вопрос'], ['Назад', 'меню']]; }
    if (g.phase === 'q' && C) {
      if (C.stage === 'read') { return [['OK', g.cfg.mode === 'remote' ? 'кто отвечает' : 'можно жать'], ['C', 'показать ответ', 'yellow'], ['Назад', 'меню']]; }
      if (C.stage === 'open') { return g.cfg.mode === 'remote' ? [['1–' + S.active(g).length, 'кто отвечает'], ['C', 'никто', 'yellow'], ['Назад', 'меню']] : [['C', 'никто — ответ', 'yellow'], ['Назад', 'меню']]; }
      if (C.stage === 'answer') { return [['B', 'верно', 'green'], ['A', 'неверно', 'red'], ['C', 'показать ответ', 'yellow'], ['Назад', 'меню']]; }
      if (C.stage === 'shown') { return [['OK', 'дальше'], ['Назад', 'меню']]; }
      if (C.stage === 'cat') { return [['◀ ▶', 'кому'], ['OK', 'отдать'], ['Назад', 'меню']]; }
      if (C.stage === 'auction') { return [['◀ ▶', 'ставка'], ['OK', 'выбрать'], ['Назад', 'меню']]; }
    }
    if (g.phase === 'final' && g.fin) {
      var F = g.fin;
      if (F.stage === 'remove') { return [['◀ ▶ ▲ ▼', 'тема'], ['OK', 'убрать'], ['Назад', 'меню']]; }
      if (F.stage === 'stake' && g.cfg.mode === 'remote') { return [['◀ ▶', 'ставка'], ['OK', 'дальше'], ['Назад', 'меню']]; }
      if (F.stage === 'judge') { return [['B', 'верно', 'green'], ['A', 'неверно', 'red'], ['Назад', 'меню']]; }
    }
    return [['OK', 'дальше'], ['Назад', 'меню']];
  }

  A.screen('game', {
    render: function (root) {
      var g = A.G;
      root.classList.add('sv-game');
      if (!g) { var u = TV.layout(root, { hints: [['Назад', 'меню']] }); el('div', 'tv-lead', 'Игра не идёт.', u.body); return; }
      var sub = g.phase === 'final' ? 'Финал' : (S.board(g) ? S.board(g).name : '');
      var right = el('div', 'tv-row sv-head-right');
      if (g.cfg.mode === 'phones') { right.appendChild(A.hubChip()); }
      var ui = TV.layout(root, { sub: sub, right: right, hints: hintsFor() });
      if (g.cfg.festive) { A.inlineFlake(ui.title); }
      this.ui = ui;
      var body = ui.body;
      body.classList.add('sv-body');
      if (g.phase === 'board') { this.drawBoard(body); }
      else if (g.phase === 'q' && g.cur) { this.drawQuestion(body); }
      else if (g.phase === 'break') { this.drawBreak(body); }
      else if (g.phase === 'final' && g.fin) { this.drawFinal(body); }
      else { el('div', 'tv-lead', 'Игра окончена.', body); }
      if (g.phase !== 'break') { scoreBar(body); }
      this.key = this.stateKey();
      paintClocks();
      TV.every(200, function () { A.tick(); });
    },
    stateKey: function () {
      var g = A.G;
      if (!g) { return 'none'; }
      var C = g.cur, F = g.fin;
      return [g.phase, g.round, C ? C.stage + C.seq + (C.ans || '') + live.att + (C.peek ? 'p' : '') + (C.to || '') + (C.auc ? C.auc.log.length : '') : '',
        F ? F.stage + F.removed.length + F.judged + ':' + count(F.stakes) + ':' + count(F.answers) : ''].join('|');
    },
    onState: function () {
      var c = TV.current();
      if (!c || c.name !== 'game' || !A.G) { return; }
      var k = this.stateKey();
      if (k !== this.key) { TV.refresh(); return; }
      /* same screen: plates, statuses and the hub chip only */
      var bar = c.root.querySelector('.sv-scores');
      if (bar) { var nb = el('div'); scoreBar(nb); bar.parentNode.replaceChild(nb.firstChild, bar); }
      var st = c.root.querySelector('[data-status]');
      if (st && this.statusText) { st.textContent = this.statusText(); }
      A.paintHubChips(c.root);
    },
    onHub: function () { var c = TV.current(); if (c) { A.paintHubChips(c.root); } },
    onShow: function () { if (A.G && A.inGame) { this.onState(); } },

    /* ------------------------------------------------------------ board */
    drawBoard: function (body) {
      var g = A.G, R = S.board(g), wrap = el('div', 'sv-board-wrap', null, body);
      var board = el('div', 'sv-board rows' + R.rows.length, null, wrap);
      var maxCells = 0, r, c, first = null;
      for (r = 0; r < R.rows.length; r++) { maxCells = Math.max(maxCells, R.rows[r].cells.length); }
      board.style.setProperty('--cols', String(maxCells));
      board.style.setProperty('--rows', String(R.rows.length));
      for (r = 0; r < R.rows.length; r++) {
        var row = R.rows[r], line = el('div', 'sv-row', null, board);
        var th = el('div', 'sv-theme' + (row.title.length > 22 ? ' is-long' : ''), null, line);
        el('span', null, row.title, th);
        for (c = 0; c < maxCells; c++) {
          var cell = row.cells[c];
          if (!cell) { el('div', 'sv-cell is-none', null, line); continue; }
          var d = el('div', 'sv-cell' + (cell.done ? ' is-done' : ''), null, line);
          if (cell.done) { continue; }
          el('span', 'sv-price', S.fmt(cell.price), d);
          A.focusable(d, 'c-' + r + '-' + c, false);
          if (!first) { first = d; }
          (function (rr, cc) { d.addEventListener('click', function () { A.pickCell(rr, cc); }); })(r, c);
        }
      }
      if (first) { first.setAttribute('data-autofocus', ''); }
      var who = el('div', 'sv-board-who', null, wrap);
      var pk = g.P[g.picker];
      if (pk) {
        var chip = el('span', 'sv-who-chip', pk.name, who);
        chip.style.setProperty('--c', pk.color);
        el('span', 'sv-who-text', g.cfg.mode === 'phones' && g.cfg.pickPhone ? ' выбирает вопрос — на своём телефоне или пультом' : ' выбирает вопрос — открой его пультом', who);
      }
    },

    /* --------------------------------------------------------- question */
    drawQuestion: function (body) {
      var g = A.G, C = g.cur, cell = S.curCell(g), self = this;
      var panel = el('div', 'sv-q sv-q--' + C.stage + (C.kind !== 'plain' ? ' sv-q--' + C.kind : ''), null, body);
      var top = el('div', 'sv-q-top', null, panel);
      var kinds = { cat: 'Кот в мешке', auction: 'Аукцион', norisk: 'Вопрос без риска' };
      if (C.stage === 'cat') {
        this.drawCat(panel);
        return;
      }
      if (C.stage === 'auction') {
        this.drawAuction(panel);
        return;
      }
      el('div', 'sv-q-theme', S.curTheme(g), top);
      if (kinds[C.kind]) { el('div', 'sv-q-kind', kinds[C.kind], top); }
      el('div', 'sv-q-price', S.fmt(S.stake(g)), top);
      var qt = cell.q, len = qt.length;
      var srcLine = S.board(g).rows[C.r].src;
      if (srcLine && srcLine.indexOf('Wikidata') < 0) { el('div', 'sv-q-src', srcLine, panel); }
      if (C.stage === 'shown') {
        el('div', 'sv-q-text is-s', qt, panel);
        this.drawAnswer(panel, false);
      } else {
        var text = el('div', 'sv-q-text' + (len > 200 ? ' is-xl' : len > 130 ? ' is-l' : len > 70 ? ' is-m' : ''), qt, panel);
        text.className += ' tv-anim-rise';
      }
      if (C.stage === 'answer') {
        var who = el('div', 'sv-answering' + (live.timeUp ? ' is-late' : ''), null, panel), p = g.P[C.ans];
        who.style.setProperty('--c', p.color);
        el('span', 'sv-answering-name', p.name, who);
        el('span', 'sv-answering-text', live.timeUp ? 'время вышло!' : (C.kind === 'cat' ? 'получил(а) кота и отвечает' : C.kind === 'auction' ? 'купил(а) вопрос и отвечает' : 'отвечает'), who);
        clock(who, 'ansEnd', g.cfg.answerSec + (S.solo(g) ? S.readMs(cell.q) / 1000 : 0), '');
      }
      var foot = el('div', 'sv-q-foot' + (C.stage === 'open' && g.cfg.mode === 'remote' ? ' sv-q-foot--wrap' : ''), null, panel);
      if (C.stage === 'read') {
        if (g.cfg.mode === 'phones') {
          if (live.readEnd) { clock(foot, 'readEnd', S.readMs(cell.q) / 1000, 'до сигнала'); }
          el('div', 'sv-q-status', g.cfg.early === 'penalty' ? 'Читаем вопрос. Нажмёшь до сигнала — пауза 1 секунда.' : 'Читаем вопрос. Кнопки пока закрыты.', foot);
          foot.appendChild(btn('Можно жать!', function () { openBuzz(); }, 'tv-btn--primary sv-go', 'open', true));
        } else {
          el('div', 'sv-q-status', 'Ведущий читает вопрос. Знаешь ответ — поднимай руку!', foot);
          foot.appendChild(btn('Кто отвечает?', function () { openBuzz(); }, 'tv-btn--primary sv-go', 'open', true));
        }
        foot.appendChild(btn('Показать ответ', function () { A.revealNow(); }, 'tv-btn--small', 'reveal'));
      } else if (C.stage === 'open') {
        if (g.cfg.mode === 'phones') {
          clock(foot, 'buzzEnd', g.cfg.buzzSec, '');
          var n = S.eligible(g, onlineFn).length;
          this.statusText = function () { return 'Жмите кнопку! Могут ответить: ' + S.eligible(A.G, onlineFn).length; };
          var s = el('div', 'sv-q-status sv-q-status--go', 'Жмите кнопку! Могут ответить: ' + n, foot);
          s.setAttribute('data-status', '');
          foot.appendChild(btn('Никто — показать ответ', function () { A.revealNow(); }, 'tv-btn--small', 'reveal', true));
        } else {
          el('div', 'sv-q-status sv-q-status--short', 'Кто отвечает?', foot);
          var row = el('div', 'sv-pick-row', null, foot), el1 = S.eligible(g), act = S.active(g);
          for (var i = 0; i < act.length; i++) {
            if (C.tried[act[i]]) { continue; }
            (function (pid, idx) { row.appendChild(playerBtn(pid, function () { A.buzzAs(pid); }, 'who-' + pid, el1[0] === pid, idx + 1)); })(act[i], i);
          }
          row.appendChild(btn('Никто', function () { A.revealNow(); }, 'tv-btn--small', 'reveal'));
        }
      } else if (C.stage === 'answer') {
        var bt = el('div', 'sv-verdict', null, foot);
        bt.appendChild(btn('Верно', function () { verdict(true); }, 'sv-yes', 'yes', true));
        bt.appendChild(btn('Неверно', function () { verdict(false); }, 'sv-no', 'no'));
        if (!C.peek) { bt.appendChild(btn('Показать ответ', function () { A.peek(); }, 'tv-btn--small', 'peek')); }
        if (C.peek) {
          var pk = el('div', 'sv-peek tv-anim-pop', null, foot);
          el('span', 'sv-peek-label', 'Ответ:', pk);
          el('span', 'sv-peek-text', cell.a, pk);
        } else {
          el('div', 'sv-q-note', hostPhone() ? 'Ведущий решает на телефоне — или пультом.' : 'Ведущий слушает ответ и решает. Открыть ответ — C: тогда при ошибке вопрос закроется.', foot);
        }
      } else if (C.stage === 'shown') {
        var res = el('div', 'sv-q-status', '', foot);
        if (C.last && C.last.right) { res.textContent = g.P[C.last.pid].name + ': +' + S.fmt(C.last.delta) + '. Следующий вопрос выбирает ' + g.P[C.last.pid].name + '.'; }
        else { res.textContent = 'Никто не ответил верно. Выбирает ' + (g.P[g.picker] ? g.P[g.picker].name : '—') + '.'; }
        foot.appendChild(btn('Дальше', function () { A.nextFromShown(); }, 'tv-btn--primary', 'next', true));
      }
      void self;
    },
    drawAnswer: function (panel, small) {
      var cell = S.curCell(A.G), box = el('div', 'sv-answer' + (small ? ' is-small' : '') + ' tv-anim-pop', null, panel);
      el('div', 'sv-answer-label', 'Правильный ответ', box);
      el('div', 'sv-answer-text', cell.a, box);
      if (cell.alt && cell.alt.length && !small) { el('div', 'sv-answer-alt', 'Засчитываем: ' + cell.alt.slice(0, 4).join(', '), box); }
      if (cell.c && !small) { el('div', 'sv-answer-c', cell.c, box); }
    },
    drawCat: function (panel) {
      var g = A.G, C = g.cur, cell = S.curCell(g);
      var mid = el('div', 'sv-special', null, panel);
      A.art('sv-special-art tv-anim-pop', A.ART.cat, mid);
      var col = el('div', 'sv-special-col', null, mid);
      el('div', 'sv-special-title', 'Кот в мешке!', col);
      el('div', 'sv-special-text', 'Тема: «' + cell.ct + '», ' + S.fmt(cell.price) + '. ' + name(C.by) + ' отдаёт вопрос другому игроку — тот обязан ответить.', col);
      var row = el('div', 'sv-pick-row', null, col), t = S.catTargets(g);
      for (var i = 0; i < t.length; i++) {
        (function (pid, idx) { row.appendChild(playerBtn(pid, function () { A.giveCat(pid); }, 'cat-' + pid, idx === 0)); })(t[i], i);
      }
    },
    drawAuction: function (panel) {
      var g = A.G, C = g.cur, AU = C.auc, turn = S.auctionTurn(g);
      var mid = el('div', 'sv-special', null, panel);
      A.art('sv-special-art tv-anim-pop', A.ART.gavel, mid);
      var col = el('div', 'sv-special-col', null, mid);
      el('div', 'sv-special-title', 'Аукцион!', col);
      el('div', 'sv-special-text', 'Тема «' + S.curTheme(g) + '», номинал ' + S.fmt(AU.nominal) + '. Кто поставит больше — тот и отвечает.', col);
      var tbl = el('div', 'sv-bids', null, col);
      for (var i = 0; i < AU.order.length; i++) {
        var pid = AU.order[i], p = g.P[pid];
        if (!p || p.gone) { continue; }
        var r = el('div', 'sv-bid' + (pid === turn ? ' is-turn' : '') + (AU.passed[pid] ? ' is-pass' : '') + (AU.leader === pid ? ' is-lead' : ''), null, tbl);
        r.style.setProperty('--c', p.color);
        el('span', 'sv-bid-name', p.name, r);
        el('span', 'sv-bid-score', S.fmt(p.score), r);
        el('span', 'sv-bid-state', AU.leader === pid ? 'ставка ' + S.fmt(AU.bid) + (AU.allin ? ' (ва-банк)' : '') : AU.passed[pid] ? 'пас' : pid === turn ? 'думает…' : '', r);
      }
      var acts = el('div', 'sv-pick-row', null, col);
      if (turn) {
        var lab = el('div', 'sv-turn-label', 'Ход: ' + g.P[turn].name, acts);
        lab.style.setProperty('--c', g.P[turn].color);
        if (g.cfg.mode === 'phones') { clock(lab, 'turnEnd', AUCTION_SEC, '').className += ' sv-clock--inline'; }
        var opts = S.auctionOptions(g);
        for (var j = 0; j < opts.length; j++) {
          (function (o, idx) { acts.appendChild(btn(o.text, function () { A.auctionPick(o.id); }, 'tv-btn--small' + (o.id === 'pass' ? '' : ' tv-btn--primary'), 'au-' + o.id, idx === 0)); })(opts[j], j);
        }
      }
      if (AU.leader) { acts.appendChild(btn('Продано!', function () { A.auctionSold(); }, 'tv-btn--small', 'sold')); }

    },

    /* ------------------------------------------------------------- break */
    drawBreak: function (body) {
      var g = A.G, box = el('div', 'sv-break', null, body);
      el('div', 'tv-eyebrow', S.board(g).name + ' сыгран', box);
      el('h1', 'sv-break-title', S.hasNextRound(g) ? 'Перерыв! Цены удваиваются' : (g.cfg.final && g.finals.length ? 'Впереди финал' : 'Последний раунд сыгран'), box);
      var st = S.standings(g), list = el('div', 'sv-standings' + (st.length > 4 ? ' is-two' : ''), null, box);
      for (var i = 0; i < st.length; i++) {
        var p = g.P[st[i]], r = el('div', 'sv-stand', null, list);
        r.style.setProperty('--c', p.color);
        el('span', 'sv-stand-place', String(i + 1), r);
        el('span', 'sv-stand-name', p.name, r);
        el('span', 'sv-stand-score' + (p.score < 0 ? ' is-neg' : ''), S.fmt(p.score), r);
      }
      var label = S.hasNextRound(g) ? g.rounds[g.round + 1].name : g.cfg.final && g.finals.length ? 'К финалу' : 'Итоги';
      if (!S.hasNextRound(g) && g.cfg.final && g.finals.length) {
        var fin = S.finalists(g);
        el('div', 'tv-lead sv-break-note', fin.length ? 'В финал проходят все, у кого больше нуля: ' + fin.length + ' ' + S.plural(fin.length, 'игрок', 'игрока', 'игроков') + '.' : 'Ни у кого нет плюса — финала не будет.', box);
      }
      box.appendChild(btn(label, function () { A.afterBreak(); }, 'tv-btn--primary tv-btn--big', 'next', true));
    },

    /* ------------------------------------------------------------- final */
    drawFinal: function (body) {
      var g = A.G, F = g.fin, ft = S.finalTheme(g), panel = el('div', 'sv-q sv-final', null, body), i;
      var top = el('div', 'sv-q-top', null, panel);
      el('div', 'sv-q-theme', 'Финал', top);
      if (F.stage === 'remove') {
        var turn = S.finalTurn(g);
        el('div', 'sv-q-kind', 'Убирает: ' + g.P[turn].name, top);
        var grid = el('div', 'sv-fthemes n' + g.finals.length, null, panel);
        grid.setAttribute('data-fin-list', '');
        var firstLeft = true;
        for (i = 0; i < g.finals.length; i++) {
          var gone = F.left.indexOf(i) < 0, t = el('div', 'sv-ftheme' + (gone ? ' is-gone' : ''), g.finals[i].title, grid);
          if (!gone) {
            A.focusable(t, 'ft-' + i, firstLeft); firstLeft = false;
            (function (idx) { t.addEventListener('click', function () { A.finalRemove(idx); }); })(i);
          }
        }
        var foot = el('div', 'sv-q-foot', null, panel);
        el('div', 'sv-q-status', g.cfg.mode === 'phones' ? g.P[turn].name + ' убирает тему на телефоне — или назови её ведущему.' : g.P[turn].name + ' называет тему, которую убрать.', foot);
        if (g.cfg.mode === 'phones') { clock(foot, 'turnEnd', REMOVE_SEC, ''); }
        return;
      }
      el('div', 'sv-q-kind sv-q-kind--theme', ft.title, top);
      if (F.stage === 'stake') {
        el('div', 'sv-q-text is-m', 'Тема финала — «' + ft.title + '». Делайте ставки: от 1 до всей суммы на счету.', panel);
        if (g.cfg.mode === 'phones') { this.finStatus(panel, F.stakes, 'ставка сделана'); }
        var foot2 = el('div', 'sv-q-foot', null, panel);
        if (g.cfg.mode === 'phones') {
          el('div', 'sv-q-status', 'Ставки делают на телефонах. Сумму видит только тот, кто ставит.', foot2);
          clock(foot2, 'stakeEnd', STAKE_SEC, '');
          foot2.appendChild(btn('Все поставили — вопрос', function () { finalAsk(); }, 'tv-btn--primary', 'ask', true));
        } else { this.stakeEditor(foot2); }
        return;
      }
      if (F.stage === 'answer') {
        var len = ft.q.q.length;
        el('div', 'sv-q-text' + (len > 130 ? ' is-l' : len > 70 ? ' is-m' : ''), ft.q.q, panel);
        if (g.cfg.mode === 'phones') { this.finStatus(panel, F.answers, 'ответ написан'); }
        var foot3 = el('div', 'sv-q-foot', null, panel);
        if (g.cfg.mode === 'phones') {
          el('div', 'sv-q-status', 'Пишите ответ на телефоне — у вас ' + FINAL_SEC + ' секунд.', foot3);
          clock(foot3, 'finalEnd', FINAL_SEC, '');
        } else {
          el('div', 'sv-q-status', 'Пишите ответы на бумажке! Потом ведущий проверит.', foot3);
          live.finalEnd = live.finalEnd || A.now() + FINAL_SEC * 1000;
          clock(foot3, 'finalEnd', FINAL_SEC, '');
        }
        foot3.appendChild(btn('Проверять ответы', function () { finalJudge(); }, 'tv-btn--primary', 'judge', true));
        return;
      }
      if (F.stage === 'judge') {
        var w = S.finalJudgeWho(g), p = g.P[w], typed = F.answers[w];
        el('div', 'sv-q-text is-s', ft.q.q, panel);
        var jrow = el('div', 'sv-judge-row', null, panel);
        var card = el('div', 'sv-fcard tv-anim-pop', null, jrow);
        card.style.setProperty('--c', p.color);
        el('div', 'sv-fcard-name', p.name + ' · ставка ' + S.fmt(F.stakes[w]), card);
        if (g.cfg.mode === 'phones') {
          el('div', 'sv-fcard-typed' + (typed && typed.length > 24 ? ' is-long' : ''), typed !== undefined && typed !== '' ? '«' + typed + '»' : 'нет ответа', card);
          var m = typed ? S.match(typed, ft.q) : 'no';
          el('div', 'sv-fcard-hint is-' + m, m === 'yes' ? 'Похоже на правильный ответ' : m === 'close' ? 'Почти — решает ведущий' : 'Не совпадает с ответом', card);
        } else {
          el('div', 'sv-fcard-typed', 'Покажите бумажку!', card);
        }
        var ab = el('div', 'sv-answer sv-answer--judge', null, jrow);
        el('div', 'sv-answer-label', 'Правильный ответ', ab);
        el('div', 'sv-answer-text', ft.q.a, ab);
        var foot4 = el('div', 'sv-q-foot', null, panel), vb = el('div', 'sv-verdict', null, foot4);
        var auto = g.cfg.mode === 'phones' && typed && S.match(typed, ft.q) !== 'no';
        vb.appendChild(btn('Верно', function () { A.finalVerdict(true); }, 'sv-yes', 'fyes', !!auto));
        vb.appendChild(btn('Неверно', function () { A.finalVerdict(false); }, 'sv-no', 'fno', !auto));
        el('div', 'sv-q-status', 'Проверено ' + F.judged + ' из ' + F.order.length, foot4);
        return;
      }
      if (F.stage === 'done') {
        this.drawAnswerFinal(panel, ft);
        var foot5 = el('div', 'sv-q-foot', null, panel);
        foot5.appendChild(btn('Итоги игры', function () { A.finalDone(); }, 'tv-btn--primary tv-btn--big', 'end', true));
      }
    },
    drawAnswerFinal: function (panel, ft) {
      var box = el('div', 'sv-answer tv-anim-pop', null, panel);
      el('div', 'sv-answer-label', 'Правильный ответ', box);
      el('div', 'sv-answer-text', ft.q.a, box);
      if (ft.q.c) { el('div', 'sv-answer-c', ft.q.c, box); }
    },
    finStatus: function (parent, map, doneText) {
      var g = A.G, F = g.fin, list = el('div', 'sv-fstatus', null, parent);
      for (var i = 0; i < F.who.length; i++) {
        var pid = F.who[i], p = g.P[pid], ok = map[pid] !== undefined;
        var r = el('div', 'sv-fst' + (ok ? ' is-ok' : '') + (!A.online(pid) ? ' is-offline' : ''), null, list);
        r.style.setProperty('--c', p.color);
        el('span', 'sv-fst-name', p.name, r);
        el('span', 'sv-fst-state', ok ? '✓' : A.online(pid) ? 'думает…' : 'нет связи', r);
        void doneText;
      }
    },
    /* remote mode: stakes are entered on the TV, one finalist at a time */
    stakeEditor: function (parent) {
      var g = A.G, F = g.fin, pid = null, i;
      for (i = 0; i < F.who.length; i++) { if (F.stakes[F.who[i]] === undefined) { pid = F.who[i]; break; } }
      if (!pid) {
        el('div', 'sv-q-status', 'Ставки записаны.', parent);
        parent.appendChild(btn('Вопрос!', function () { finalAsk(); }, 'tv-btn--primary', 'ask', true));
        return;
      }
      var p = g.P[pid], step = p.score >= 2000 ? 100 : 50;
      if (live.stakeFor !== pid) { live.stakeFor = pid; live.stakeVal = Math.min(p.score, Math.max(1, Math.round(p.score / 2 / step) * step || 1)); }
      var row = el('div', 'sv-stake', null, parent);
      var who = el('div', 'sv-stake-who', p.name + ' ставит', row);
      who.style.setProperty('--c', p.color);
      row.appendChild(btn('−' + step, function () { live.stakeVal = Math.max(1, live.stakeVal - step); TV.refresh(); }, 'tv-btn--small', 'st-minus'));
      el('div', 'sv-stake-val', S.fmt(live.stakeVal), row);
      row.appendChild(btn('+' + step, function () { live.stakeVal = Math.min(p.score, live.stakeVal + step); TV.refresh(); }, 'tv-btn--small', 'st-plus'));
      row.appendChild(btn('Ва-банк', function () { live.stakeVal = p.score; TV.refresh(); }, 'tv-btn--small', 'st-all'));
      parent.appendChild(btn('Записать ставку', function () { S.setStake(g, pid, live.stakeVal); live.stakeFor = null; A.changed(); TV.refresh(); }, 'tv-btn--primary', 'st-ok', true));
    },

    onKey: function (key) {
      var g = A.G;
      if (!g) { return false; }
      var C = g.cur;
      if (key === KEY.BACK) { pauseMenu(); return true; }
      if (key === KEY.PLAY || key === KEY.PLAYPAUSE) { pauseMenu(); return true; }
      if (g.phase === 'q' && C) {
        if (C.stage === 'read' && key === KEY.YELLOW) { A.revealNow(); return true; }
        if (C.stage === 'open' && key === KEY.YELLOW) { A.revealNow(); return true; }
        if (C.stage === 'open' && g.cfg.mode === 'remote') {
          var d = TV.digit(key), act = S.active(g);
          if (d >= 1 && d <= act.length) { A.buzzAs(act[d - 1]); return true; }
        }
        if (C.stage === 'answer') {
          if (key === KEY.GREEN) { verdict(true); return true; }
          if (key === KEY.RED) { verdict(false); return true; }
          if (key === KEY.YELLOW) { A.peek(); return true; }
        }
      }
      if (g.phase === 'final' && g.fin && g.fin.stage === 'judge') {
        if (key === KEY.GREEN) { A.finalVerdict(true); return true; }
        if (key === KEY.RED) { A.finalVerdict(false); return true; }
      }
      return false;
    }
  });

  function pauseMenu() {
    var g = A.G;
    TV.dialog({
      title: 'Пауза', text: g.cfg.mode === 'phones' ? 'Комната ' + A.hub.code + ' — игроки могут переподключиться в любой момент.' : '',
      column: true,
      buttons: [
        { label: 'Продолжить', primary: true },
        { label: 'Поправить счёт', onPick: function () { TV.go('scores'); } },
        { label: g.phase === 'final' ? 'Закончить игру' : 'Закончить раунд', onPick: function () {
          TV.dialog({ title: g.phase === 'final' ? 'Закончить игру?' : 'Закончить раунд?', text: g.phase === 'final' ? 'Итоги покажем по текущему счёту.' : 'Оставшиеся вопросы раунда сгорят.',
            buttons: [{ label: 'Нет', primary: true }, { label: 'Да', onPick: function () { if (g.phase === 'final') { finishGame(); } else { A.endRoundNow(); } } }] });
        } },
        { label: 'Выйти в меню', onPick: function () {
          TV.dialog({ title: 'Выйти в меню?', text: 'Игра сохранится — её можно будет продолжить с главного экрана.',
            buttons: [{ label: 'Остаться', primary: true }, { label: 'Выйти', onPick: function () { A.suspendGame(); TV.home(); } }] });
        } }
      ]
    });
  }

  /* --------------------------------------------------------- score fix */
  A.screen('scores', {
    render: function (root) {
      var g = A.G, ui = TV.layout(root, { sub: 'Поправить счёт', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'к игре']] });
      if (!g) { return; }
      var step = 100 * ((g.phase === 'final' ? g.rounds.length - 1 : g.round) + 1), act = S.active(g);
      el('div', 'tv-lead', 'Если ведущий ошибся — поправьте счёт. Шаг: ' + S.fmt(step) + '.', ui.body);
      var list = el('div', 'sv-fix tv-mt-2', null, ui.body);
      for (var i = 0; i < act.length; i++) {
        (function (pid, idx) {
          var p = g.P[pid], row = el('div', 'sv-fix-row', null, list);
          row.style.setProperty('--c', p.color);
          row.appendChild(btn('−' + step, function () { A.adjust(pid, -step); TV.refresh(); }, 'tv-btn--small', 'm-' + pid, idx === 0));
          el('div', 'sv-fix-name', p.name, row);
          el('div', 'sv-fix-score' + (p.score < 0 ? ' is-neg' : ''), S.fmt(p.score), row);
          row.appendChild(btn('+' + step, function () { A.adjust(pid, step); TV.refresh(); }, 'tv-btn--small', 'p-' + pid));
        })(act[i], i);
      }
      ui.body.appendChild(btn('Готово', function () { TV.back(); }, 'tv-btn--primary sv-fix-done', 'done'));
    }
  });
})(SV);
