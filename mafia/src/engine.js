/* «Мафия» — the rules without a browser: roles, presets, dealing, the night (who acts, what is allowed, what happens),
   day votes and ties, win checks. No DOM, no TV, no hub: tests/test_engine.js runs it in Node.
   Every secret (who is who) lives only in the state objects this file works on — the TV draws from them on purpose. */
var Mafia = (function () {
  'use strict';
  var M = {};
  /* language: L(ru, en) from lang.js on the TV; Russian in Node unless global LANG is 'en' */
  var EN = typeof LANG !== 'undefined' && LANG === 'en';
  var L = typeof window !== 'undefined' && typeof window.L === 'function' ? window.L : function (ru, en) { return EN && en !== undefined ? en : ru; };
  M.EN = EN;
  M.MIN = 5;
  M.MAX = 16;

  /* ------------------------------------------------------------------ roles */
  /* order = the order in the setup screens and in the composition line */
  M.ROLES = ['maf', 'don', 'com', 'doc', 'beauty', 'maniac', 'guard', 'journ', 'kami', 'civ'];
  M.TEAM = { civ: 'town', maf: 'mafia', don: 'mafia', com: 'town', doc: 'town', beauty: 'town', maniac: 'solo',
             guard: 'town', journ: 'town', kami: 'town' };
  M.UNIQUE = { don: 1, com: 1, doc: 1, beauty: 1, maniac: 1, guard: 1, journ: 1, kami: 1 };
  M.MAX_MAF = 5;
  M.isBlack = function (role) { return role === 'maf' || role === 'don'; };

  /* presets: counts of every role except civilians (they fill the rest) */
  var CLASSIC = {
    5:  [1, 0, 1, 1, 0, 0, 0, 0, 0],
    6:  [1, 0, 1, 1, 0, 0, 0, 0, 0],
    7:  [1, 1, 1, 1, 0, 0, 0, 0, 0],
    8:  [1, 1, 1, 1, 1, 0, 0, 0, 0],
    9:  [1, 1, 1, 1, 1, 0, 0, 0, 0],
    10: [2, 1, 1, 1, 1, 0, 0, 0, 0],
    11: [2, 1, 1, 1, 1, 1, 0, 0, 0],
    12: [2, 1, 1, 1, 1, 1, 1, 0, 0],
    13: [3, 1, 1, 1, 1, 1, 1, 0, 0],
    14: [3, 1, 1, 1, 1, 1, 1, 1, 0],
    15: [3, 1, 1, 1, 1, 1, 1, 1, 1],
    16: [3, 1, 1, 1, 1, 1, 1, 1, 1]
  };
  M.PRESETS = ['classic', 'sport', 'custom'];
  M.preset = function (kind, n, custom) {
    var c = {}, i;
    n = Math.max(M.MIN, Math.min(M.MAX, n));
    for (i = 0; i < M.ROLES.length; i++) { c[M.ROLES[i]] = 0; }
    if (kind === 'custom' && custom) {
      for (i = 0; i < M.ROLES.length; i++) {
        if (M.ROLES[i] !== 'civ') { c[M.ROLES[i]] = Math.max(0, custom[M.ROLES[i]] | 0); }
      }
    } else if (kind === 'sport') {
      /* «спортивная»: only red and black. A third of the table is black (10 players: 3), the Don is one of them
         when there are two or more; one Sheriff (here: the Комиссар). */
      var black = Math.floor(n / 3);
      c.don = black >= 2 ? 1 : 0;
      c.maf = black - c.don;
      c.com = 1;
    } else {
      var row = CLASSIC[n];
      var keys = ['maf', 'don', 'com', 'doc', 'beauty', 'maniac', 'guard', 'journ', 'kami'];
      for (i = 0; i < keys.length; i++) { c[keys[i]] = row[i]; }
    }
    var sum = 0;
    for (i = 0; i < M.ROLES.length; i++) { if (M.ROLES[i] !== 'civ') { sum += c[M.ROLES[i]]; } }
    c.civ = Math.max(0, n - sum);
    return c;
  };
  /* null when the counts make a fair game for n players, else a Russian explanation */
  M.checkCounts = function (c, n) {
    var sum = 0, i, r, black = (c.maf | 0) + (c.don | 0);
    for (i = 0; i < M.ROLES.length; i++) {
      r = M.ROLES[i];
      if (r === 'civ') { continue; }
      if (M.UNIQUE[r] && c[r] > 1) { return L('Эта роль может быть только одна', 'There can only be one of this role'); }
      sum += c[r] | 0;
    }
    if (n < M.MIN) { return L('Нужно хотя бы ', 'You need at least ') + M.MIN + L(' игроков', ' players'); }
    if (n > M.MAX) { return L('Не больше ', 'No more than ') + M.MAX + L(' игроков', ' players'); }
    if (black < 1) { return L('Нужна хотя бы одна мафия', 'You need at least one mafia'); }
    if ((c.maf | 0) > M.MAX_MAF) { return L('Не больше ', 'No more than ') + M.MAX_MAF + L(' мафий', ' mafia'); }
    if (sum > n) { return L('Особых ролей (', 'More special roles (') + sum + L(') больше, чем игроков (', ') than players (') + n + ')'; }
    if (black * 2 >= n) { return L('Мафии слишком много: её должно быть меньше половины', 'Too much mafia: it must be less than half the players'); }
    return null;
  };
  M.counts = function (roles) {   /* {pid: role} -> {role: n} */
    var c = {}, i, k;
    for (i = 0; i < M.ROLES.length; i++) { c[M.ROLES[i]] = 0; }
    for (k in roles) { if (roles.hasOwnProperty(k)) { c[roles[k]]++; } }
    return c;
  };

  /* ------------------------------------------------------------------ deal */
  M.shuffle = function (a, rng) {
    var out = a.slice(), i, j, t;
    rng = rng || Math.random;
    for (i = out.length - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); t = out[i]; out[i] = out[j]; out[j] = t; }
    return out;
  };
  M.deal = function (ids, counts, rng) {
    var deck = [], i, r, roles = {};
    for (i = 0; i < M.ROLES.length; i++) {
      r = M.ROLES[i];
      for (var k = 0; k < (counts[r] | 0); k++) { deck.push(r); }
    }
    while (deck.length < ids.length) { deck.push('civ'); }
    deck = M.shuffle(deck, rng).slice(0, ids.length);
    for (i = 0; i < ids.length; i++) { roles[ids[i]] = deck[i]; }
    return roles;
  };

  /* ------------------------------------------------------------------ night
     Every living player gets exactly two steps every night, each a list of all living players + «skip», so that
     nobody can tell from the phones who has a real job. Civilians get two harmless questions instead (they end up in
     the final timeline as «чутьё города»). */
  M.steps = function (role, intro, comShoot) {
    switch (role) {
      case 'maf': return intro ? ['sus', 'trust'] : ['kill', 'trust'];
      case 'don': return intro ? ['dcheck', 'trust'] : ['kill', 'dcheck'];
      case 'com': return comShoot && !intro ? ['check', 'shoot'] : ['check', 'trust'];
      case 'doc': return intro ? ['sus', 'trust'] : ['heal', 'trust'];
      case 'beauty': return ['block', 'trust'];
      case 'maniac': return intro ? ['sus', 'trust'] : ['mkill', 'trust'];
      case 'guard': return intro ? ['sus', 'trust'] : ['guard', 'trust'];
      case 'journ': return ['j1', 'j2'];
      default: return ['sus', 'trust'];
    }
  };
  M.REAL = { kill: 1, dcheck: 1, check: 1, shoot: 1, heal: 1, block: 1, mkill: 1, guard: 1, j1: 1, j2: 1 };

  /* Is `target` allowed for this step? null = yes, else a reason (Russian). S = the game memory
     {lastHeal, selfHealUsed, lastBlock}; picks = this night's picks of the player ({kind: target}). */
  M.allowed = function (kind, me, target, S, picks) {
    if (target === null) { return null; }                       /* skipping is always allowed */
    S = S || {};
    switch (kind) {
      case 'kill': case 'mkill': case 'shoot': case 'check': case 'dcheck': case 'j1':
        return target === me ? L('Себя выбрать нельзя', 'You can\'t pick yourself') : null;
      case 'j2':
        if (target === me) { return L('Себя выбрать нельзя', 'You can\'t pick yourself'); }
        return picks && picks.j1 === target ? L('Нужен другой игрок, не тот же самый', 'Pick a different player') : null;
      case 'heal':
        if (S.lastHeal && S.lastHeal === target) { return L('Нельзя спасать одного и того же две ночи подряд', 'You can\'t save the same player two nights running'); }
        if (target === me && S.selfHealUsed) { return L('Себя можно спасти только один раз за игру', 'You can save yourself only once a game'); }
        return null;
      case 'block':
        if (target === me) { return L('Себя пригласить нельзя', 'You can\'t invite yourself'); }
        return S.lastBlock && S.lastBlock === target ? L('Нельзя звать одного и того же две ночи подряд', 'You can\'t invite the same player two nights running') : null;
      case 'guard':
        return target === me ? L('Охранять себя нельзя', 'You can\'t guard yourself') : null;
      default:
        return null;
    }
  };

  /* Resolve a night.
     N = {alive: [ids], roles: {id: role}, picks: {id: {kind: target|null, ...}}, at: {id: ms of the kill pick},
          intro: bool, unanimous: bool, S: memory (mutated: lastHeal, selfHealUsed, lastBlock)}
     -> {deaths: [{id, by}], prevented: n, mafiaTarget, mafiaVotes: {id: target}, blocked: {id: true},
         results: {id: [{k, t, r}]} (private notes for the notebooks), events: [...] (for the final timeline)} */
  M.resolveNight = function (N) {
    var alive = {}, i, id, role, P = N.picks || {}, R = N.roles, S = N.S || (N.S = {});
    var res = { deaths: [], prevented: 0, mafiaTarget: null, mafiaVotes: {}, blocked: {}, results: {}, events: [], miss: false };
    for (i = 0; i < N.alive.length; i++) { alive[N.alive[i]] = true; }
    function pick(pid, kind) { var p = P[pid]; return p && p[kind] !== undefined && p[kind] !== null && alive[p[kind]] ? p[kind] : null; }
    function who(role) { for (var k = 0; k < N.alive.length; k++) { if (R[N.alive[k]] === role) { return N.alive[k]; } } return null; }
    function note(pid, ev) { (res.results[pid] = res.results[pid] || []).push(ev); }

    /* 1. the Beauty invites a guest: the guest's own action does nothing and nobody finds the guest at home */
    var beauty = who('beauty'), guest = beauty ? pick(beauty, 'block') : null;
    if (guest && M.allowed('block', beauty, guest, S) === null) {
      res.blocked[guest] = true;
      note(guest, { k: 'guest' });
      res.events.push({ k: 'block', by: beauty, t: guest });
    } else { guest = null; }
    if (beauty) { S.lastBlock = guest; }
    function active(pid) { return pid && alive[pid] && !res.blocked[pid]; }

    var attacks = [];
    /* 2. the mafia: majority of the votes of every living, not-invited mafioso; a tie -> the Don's choice if he is
       among the tied, else the earliest pick. Unanimous mode: any disagreement = a miss. */
    if (!N.intro) {
      var tally = {}, voters = 0, order = [], mafiaAlive = 0;
      for (i = 0; i < N.alive.length; i++) {
        id = N.alive[i];
        if (!M.isBlack(R[id])) { continue; }
        mafiaAlive++;
        if (res.blocked[id]) { continue; }
        var t = pick(id, 'kill');
        res.mafiaVotes[id] = t;
        if (!t) { continue; }
        voters++;
        tally[t] = (tally[t] || 0) + 1;
        order.push({ id: id, t: t, at: (N.at && N.at[id]) || 0 });
      }
      var target = null;
      if (voters) {
        if (N.unanimous) {
          var first = order[0].t, same = true;
          for (i = 0; i < order.length; i++) { if (order[i].t !== first) { same = false; } }
          var activeMafia = 0;
          for (i = 0; i < N.alive.length; i++) { if (M.isBlack(R[N.alive[i]]) && !res.blocked[N.alive[i]]) { activeMafia++; } }
          target = same && voters === activeMafia ? first : null;
        } else {
          var best = 0, tied = [], k;
          for (k in tally) { if (tally.hasOwnProperty(k)) { if (tally[k] > best) { best = tally[k]; tied = [k]; } else if (tally[k] === best) { tied.push(k); } } }
          if (tied.length === 1) { target = tied[0]; }
          else {
            var don = who('don');
            if (don && res.mafiaVotes[don] && tied.indexOf(res.mafiaVotes[don]) >= 0) { target = res.mafiaVotes[don]; }
            else {
              order.sort(function (a, b) { return a.at - b.at; });
              for (i = 0; i < order.length; i++) { if (tied.indexOf(order[i].t) >= 0) { target = order[i].t; break; } }
            }
          }
        }
        if (!target) { res.miss = true; }
      } else if (mafiaAlive) { res.miss = true; }
      res.mafiaTarget = target;
      if (target) { attacks.push({ t: target, by: 'mafia' }); }
      var man = who('maniac'), mt = active(man) ? pick(man, 'mkill') : null;
      if (mt && mt !== man) { attacks.push({ t: mt, by: 'maniac' }); }
      var com = who('com'), ct = active(com) ? pick(com, 'shoot') : null;
      if (ct && ct !== com) { attacks.push({ t: ct, by: 'com' }); }
    }

    /* 3. protection: the guest is away; the Bodyguard takes the blow instead; the Doctor saves whoever is hit */
    var doc = who('doc'), heal = null;
    if (doc && P[doc] && P[doc].heal !== undefined) {
      var h = P[doc].heal;
      if (h && alive[h] && M.allowed('heal', doc, h, S) === null) {
        if (active(doc)) { heal = h; }
        if (h === doc) { S.selfHealUsed = true; }
        S.lastHeal = h;
      } else { S.lastHeal = null; }
    } else if (doc) { S.lastHeal = null; }
    var guard = who('guard'), gt = active(guard) ? pick(guard, 'guard') : null;
    if (gt === guard) { gt = null; }
    var dead = {};
    for (i = 0; i < attacks.length; i++) {
      var a = attacks[i], victim = a.t;
      if (res.blocked[victim]) { res.prevented++; res.events.push({ k: 'away', by: a.by, t: victim }); continue; }
      if (gt && victim === gt && victim !== guard) {
        res.events.push({ k: 'guarded', by: a.by, t: victim, g: guard });
        note(guard, { k: 'guarded', t: victim });
        victim = guard;
      }
      if (heal && victim === heal) { res.prevented++; res.events.push({ k: 'healed', by: a.by, t: victim }); continue; }
      if (!dead[victim]) { dead[victim] = a.by; res.deaths.push({ id: victim, by: a.by }); }
      res.events.push({ k: 'kill', by: a.by, t: victim });
    }
    if (res.miss) { res.events.push({ k: 'miss', by: 'mafia' }); }

    /* 4. checks (they happen even if the checker dies this night: the check was made before the morning) */
    var c1 = who('com'), cc = active(c1) ? pick(c1, 'check') : null;
    if (cc && cc !== c1) {
      var isM = M.isBlack(R[cc]);
      note(c1, { k: 'check', t: cc, r: isM });
      res.events.push({ k: 'check', by: c1, t: cc, r: isM });
    }
    var d1 = who('don'), dc = active(d1) ? pick(d1, 'dcheck') : null;
    if (dc && dc !== d1) {
      var isC = R[dc] === 'com';
      note(d1, { k: 'dcheck', t: dc, r: isC });
      res.events.push({ k: 'dcheck', by: d1, t: dc, r: isC });
    }
    var j = who('journ');
    if (active(j)) {
      var ja = pick(j, 'j1'), jb = pick(j, 'j2');
      if (ja && jb && ja !== jb && ja !== j && jb !== j) {
        var same = M.TEAM[R[ja]] === M.TEAM[R[jb]];
        note(j, { k: 'journ', t: ja, t2: jb, r: same });
        res.events.push({ k: 'journ', by: j, t: ja, t2: jb, r: same });
      }
    }
    /* the dummy questions: «кого подозреваешь» / «кому доверяешь» */
    var sus = {}, trust = {};
    for (i = 0; i < N.alive.length; i++) {
      id = N.alive[i];
      var s1 = pick(id, 'sus'), s2 = pick(id, 'trust');
      if (s1 && s1 !== id) { sus[s1] = (sus[s1] || 0) + 1; }
      if (s2 && s2 !== id) { trust[s2] = (trust[s2] || 0) + 1; }
    }
    res.sus = sus;
    res.trust = trust;
    return res;
  };

  /* ------------------------------------------------------------------- day
     votes: {voter: candidate id | 'none'}; cands: [ids]. «Никого» counts like a candidate: alone at the top -> nobody
     leaves; a candidate alone at the top -> out; a shared top -> «никого» among them = nobody, else a tie. */
  M.tally = function (cands, votes) {
    var t = { none: 0 }, i, k;
    for (i = 0; i < cands.length; i++) { t[cands[i]] = 0; }
    for (k in votes) {
      if (!votes.hasOwnProperty(k)) { continue; }
      var v = votes[k];
      if (v === 'none') { t.none++; } else if (t.hasOwnProperty(v)) { t[v]++; }
    }
    return t;
  };
  M.decide = function (cands, votes) {
    var t = M.tally(cands, votes), best = 0, top = [], i;
    for (i = 0; i < cands.length; i++) {
      if (t[cands[i]] > best) { best = t[cands[i]]; top = [cands[i]]; } else if (t[cands[i]] === best && best > 0) { top.push(cands[i]); }
    }
    if (best === 0 || t.none > best) { return { kind: 'none', tally: t }; }
    if (t.none === best) { return { kind: 'none', tally: t, withNone: true }; }
    if (top.length === 1) { return { kind: 'out', ids: top, tally: t }; }
    return { kind: 'tie', ids: top, tally: t };
  };
  /* «выгнать всех?» vote: strictly more than half of those who answered */
  M.decideAll = function (votes) {
    var yes = 0, no = 0, k;
    for (k in votes) { if (votes.hasOwnProperty(k)) { if (votes[k] === 'yes') { yes++; } else { no++; } } }
    return { out: yes > no && yes > 0, yes: yes, no: no };
  };

  /* -------------------------------------------------------------- win check */
  M.winner = function (alive, roles) {
    var m = 0, x = 0, n = alive.length, i;
    for (i = 0; i < n; i++) { if (M.isBlack(roles[alive[i]])) { m++; } else if (roles[alive[i]] === 'maniac') { x++; } }
    if (n === 0) { return 'draw'; }
    if (!m && !x) { return 'town'; }
    if (x && !m && n <= 2) { return 'maniac'; }
    if (x && m && n === m + x && m === x) { return 'draw'; }
    if (m && m >= n - m) { return 'mafia'; }
    return null;
  };

  /* -------------------------------------------------------------- order of speeches: day k starts one seat later */
  M.speechOrder = function (seats, alive, day) {
    var live = seats.filter(function (id) { return alive.indexOf(id) >= 0; });
    if (!live.length) { return []; }
    var s = (Math.max(1, day) - 1) % live.length;
    return live.slice(s).concat(live.slice(0, s));
  };

  /* -------------------------------------------------------------- paging of phone lists (hub choice: 8 buttons max)
     list = [{id, text}], extra = the always-present last button ({id, text}). */
  M.page = function (list, page, extra) {
    var per = list.length + (extra ? 1 : 0) <= 8 ? list.length : 6;
    var pages = Math.max(1, Math.ceil(list.length / per));
    page = ((page | 0) % pages + pages) % pages;
    var opts = list.slice(page * per, page * per + per);
    if (pages > 1) { opts.push({ id: 'more', text: L('Ещё ▶ (', 'More ▶ (') + (page + 1) + L(' из ', ' of ') + pages + ')', color: 'gray' }); }
    if (extra) { opts.push(extra); }
    return { options: opts, page: page, pages: pages };
  };

  /* --------------------------------------------------------------- helpers */
  M.plural = function (n, one, few, many) {
    if (EN) { return Math.abs(n) === 1 ? one : many; }
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  };
  M.inSeason = function (d) {
    var m = d.getMonth(), day = d.getDate();
    return (m === 11 && day >= 1) || (m === 0 && day <= 15);
  };
  M.clock = function (ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  };

  /* themes live in themes.js (MAFIA_THEMES); a missing file must not break the engine in Node */
  M.theme = function (id) {
    var all = (typeof MAFIA_THEMES !== 'undefined') ? MAFIA_THEMES : (typeof module !== 'undefined' ? require('./themes.js') : null);
    return all[id] || all.city;
  };
  /* the composition line: «Дон, 2 мафии, Комиссар, Доктор, 3 мирных» */
  M.composition = function (counts, T) {
    var out = [], i, r, n;
    for (i = 0; i < M.ROLES.length; i++) {
      r = M.ROLES[i]; n = counts[r] | 0;
      if (!n) { continue; }
      out.push(n === 1 ? T.roles[r].name : n + ' ' + M.plural(n, T.roles[r].one, T.roles[r].few, T.roles[r].many));
    }
    return out.join(', ');
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = M; }
  return M;
})();
