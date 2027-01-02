/* «Гео» 1.2.0 — the new question kinds (cities, sights, nature, rivers, territories' flags, currencies, languages, Russian
 * regions and US states) and the rounds of the new modes (Where is it?, Higher or lower, Clue by clue, Neighbours,
 * Blitz). No DOM. Depends on GeoCore, GeoPlaces, GEO; GeoHistory is optional. ES5. */
var GeoModes = (function () {
  'use strict';
  var G = GeoCore, P = GeoPlaces, EN = G.EN;
  function L(ru, en) { return EN ? en : ru; }
  var shuffle = G.shuffle, norm = G.norm;

  /* ---------------------------------------------------------------- the modes */
  var MODES = ['quiz', 'pin', 'hilo', 'clues', 'nb', 'blitz'];
  var MODE_NAME = EN ? { quiz: 'Quiz', pin: 'Where is it?', hilo: 'Higher or lower', clues: 'Clue by clue', nb: 'Neighbours', blitz: 'Blitz', daily: 'Daily game' } :
    { quiz: 'Викторина', pin: 'Где это?', hilo: 'Больше или меньше', clues: 'По подсказкам', nb: 'Соседи', blitz: 'Блиц', daily: 'Игра дня' };
  var MODE_SUB = EN ? {
    quiz: 'Four answers, one is right', pin: 'Put a pin on the map', hilo: 'Which of two is bigger?', clues: 'Guess early, score more',
    nb: 'Pick every neighbour', blitz: 'As many as you can in 60 s'
  } : {
    quiz: 'Четыре ответа, один верный', pin: 'Поставь булавку на карте', hilo: 'Кто из двух больше?', clues: 'Угадай раньше — больше очков',
    nb: 'Отметь всех соседей', blitz: 'Сколько успеешь за 60 секунд'
  };
  /* the rules, shown on the setup screen, before the first question and in How to play */
  var RULES = EN ? {
    quiz: 'Ten questions with four answers each: flags, outlines, capitals, the map, cities, sights, currencies and languages. Pick with the arrows and OK or press 1–4. A right answer is worth 100 points and up to 50 more for speed.',
    pin: 'A city, a sight or a mountain is named — put the pin where it is. Move the cross with the arrows (hold to go faster), OK puts the pin; on the world map the first OK zooms in. Up to 1000 points: the closer, the more.',
    hilo: 'Two countries: which has more people — or more land? ◀ or ▶ (or 1 / 2). The numbers are shown after the answer. 100 points and up to 50 for speed.',
    clues: 'A new clue every few seconds: part of the world, population, language, currency, neighbours, and at last the flag. Answer whenever you are sure — the fewer clues you needed, the more points (up to 300).',
    nb: 'A country (or region) is shown: mark all its land neighbours among the seven names, then «Done». +100 for each right one, −50 for each wrong one, +100 for all of them without a mistake.',
    blitz: 'One minute, as many questions as you can. No clock per question: a right answer gives 100 points plus a streak bonus, a wrong one costs a moment.'
  } : {
    quiz: 'Десять вопросов, у каждого четыре ответа: флаги, силуэты, столицы, карта, города, достопримечательности, валюты и языки. Выбирай стрелками и OK или цифрами 1–4. Верный ответ — 100 очков и до 50 за скорость.',
    pin: 'Названо место — город, достопримечательность, гора. Поставь булавку туда, где оно находится. Крестик двигают стрелки (если держать — быстрее), OK ставит булавку; на карте мира первое OK приближает. До 1000 очков: чем ближе, тем больше.',
    hilo: 'Две страны: где больше жителей — или больше площадь? ◀ или ▶ (или 1 / 2). После ответа покажем цифры. 100 очков и до 50 за скорость.',
    clues: 'Каждые несколько секунд — новая подсказка: часть света, население, язык, валюта, соседи, в конце флаг. Отвечай, как только уверен: чем меньше подсказок понадобилось, тем больше очков (до 300).',
    nb: 'Показана страна (или регион): отметь среди семи названий всех соседей по суше и нажми «Готово». +100 за каждого верного, −50 за ошибку и +100, если все без ошибок.',
    blitz: 'Одна минута — сколько успеешь. Таймера на вопрос нет: верный ответ — 100 очков и бонус за серию, ошибка отнимает немного времени.'
  };
  /* topics per mode ("type"); quiz and blitz use GeoCore's topics */
  var PIN_TYPES = ['all', 'capitals', 'cities', 'sights', 'nature'];
  var HILO_TYPES = ['mix', 'pop', 'area'];
  var TYPE_NAME = EN ? { all: 'Everything', capitals: 'Capitals', cities: 'Cities', sights: 'Sights', nature: 'Nature', pop: 'Population', area: 'Area' } :
    { all: 'Всё подряд', capitals: 'Столицы', cities: 'Города', sights: 'Места', nature: 'Природа', pop: 'Население', area: 'Площадь' };
  function typesOf(mode) {
    if (mode === 'quiz') { return G.TYPES; }
    if (mode === 'blitz') { return ['mix', 'flag', 'capital', 'places', 'money']; }
    if (mode === 'pin') { return PIN_TYPES; }
    if (mode === 'hilo') { return HILO_TYPES; }
    return ['mix'];
  }
  function typeName(mode, type) {
    if (mode === 'quiz' || mode === 'blitz') { return G.TYPE_NAME[type] || ''; }
    if (mode === 'hilo' && type === 'mix') { return G.TYPE_NAME.mix; }
    return TYPE_NAME[type] || G.TYPE_NAME[type] || '';
  }
  /* which regions a mode can be played in */
  function regionsOf(mode) {
    /* Oceania has too few big countries for "bigger or smaller" and no land borders to speak of */
    if (mode === 'hilo') { return ['world', 'europe', 'asia', 'africa', 'america']; }
    if (mode === 'clues') { return ['world', 'europe', 'asia', 'africa', 'america', 'oceania']; }
    if (mode === 'nb') { return ['world', 'europe', 'asia', 'africa', 'america', 'russia', 'usa']; }
    return G.REGIONS;
  }
  /* which topics a region allows (no flags or money for Russia / USA) */
  function typeOk(mode, type, region) {
    if ((mode === 'quiz' || mode === 'blitz') && G.ADM_REGIONS[region]) { return !!G.ADM_KINDS[type]; }
    if (mode === 'pin' && G.ADM_REGIONS[region]) { return type !== 'capitals'; }
    return true;
  }

  /* ---------------------------------------------------------------- helpers */
  function country(iso) { return G.country(iso); }
  function tierOf(iso) { var c = country(iso); return c ? c.tier : 2; }
  function regionOfIso(iso) { var c = country(iso); return c ? c.region : null; }
  function inRegion(iso, region) { return region === 'world' || regionOfIso(iso) === region; }
  function trivial(a, b) { var x = norm(a), y = norm(b); return !x || !y || x.slice(0, 4) === y.slice(0, 4) || x.indexOf(y) >= 0 || y.indexOf(x) >= 0; }
  function nbOf(isos) {
    var out = {}, i, j, g;
    for (i = 0; i < isos.length; i++) {
      out[isos[i]] = 1;
      g = GEO.info[isos[i]];
      if (g) { for (j = 0; j < g.nb.length; j++) { out[g.nb[j]] = 1; } }
    }
    return out;
  }
  /* a question whose answer is a country: subject text + the right country + the countries that may not be offered */
  function countryQ(kind, subject, iso, forbid, diff, rng, region, extra) {
    var wrong = G.pickOthers(iso, diff, rng, region, function (d) { return !!forbid[d]; }, 3), ids = shuffle(wrong.concat([iso]), rng), opts = [], i, q, k;
    if (ids.length < 4) { return null; }
    for (i = 0; i < ids.length; i++) { opts.push(country(ids[i]).name); }
    q = { kind: kind, iso: iso, id: subject, ids: ids, options: opts, correct: ids.indexOf(iso), diff: diff };
    if (extra) { for (k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) { q[k] = extra[k]; } } }
    return q;
  }
  /* the subject of an item kind must be about one of the 193 countries */
  function known(iso) { return !!country(iso); }

  /* ---------------------------------------------------------------- kinds: cities, sights, nature, rivers */
  var CITY_EXTRA = ['HK', 'MO'];
  G.addKind('city', {
    pool: function (region, set, t) {
      var out = [], i, c;
      if (G.ADM_REGIONS[region]) { return out; }
      for (i = 0; i < P.cities.length; i++) {
        c = P.cities[i];
        if (c.cap || !known(c.iso) || !inRegion(c.iso, region) || c.tier > t) { continue; }
        if (c.iso === 'RU' || c.iso === 'US') { if (!(c.tier === 0 || c.pop >= (t >= 2 ? 600 : 1500))) { continue; } }
        if (trivial(c.name, country(c.iso).name)) { continue; }
        out.push(c.id);
      }
      return out;
    },
    make: function (id, diff, rng, set, region) {
      var c = P.city(id), f = {}; f[c.iso] = 1;
      return countryQ('city', id, c.iso, f, diff, rng, region);
    },
    hk: function (id) { return 'city:' + id; }, country: function (id) { return P.city(id).iso; }
  });
  G.addKind('sight', {
    pool: function (region, set, t) {
      var out = [], i, s;
      if (G.ADM_REGIONS[region]) { return out; }
      for (i = 0; i < P.sights.length; i++) { s = P.sights[i]; if (known(s.iso) && inRegion(s.iso, region) && s.tier <= t) { out.push(s.id); } }
      return out;
    },
    make: function (id, diff, rng, set, region) { var s = P.sight(id), f = {}; f[s.iso] = 1; return countryQ('sight', id, s.iso, f, diff, rng, region); },
    hk: function (id) { return 'sight:' + id; }, country: function (id) { return P.sight(id).iso; }
  });
  G.addKind('nature', {
    pool: function (region, set, t) {
      var out = [], i, n;
      if (G.ADM_REGIONS[region]) { return out; }
      for (i = 0; i < P.nature.length; i++) { n = P.nature[i]; if (n.type !== 'river' && n.tier <= t && inRegion(n.isos[0], region)) { out.push(n.id); } }
      return out;
    },
    make: function (id, diff, rng, set, region) { var n = P.feature(id); return countryQ('nature', id, n.isos[0], nbOf(n.isos), diff, rng, region); },
    hk: function (id) { return 'nat:' + id; }, country: function (id) { return P.feature(id).isos[0]; }
  });
  G.addKind('river', {
    pool: function (region, set, t) {
      var out = [], i, n;
      if (G.ADM_REGIONS[region]) { return out; }
      for (i = 0; i < P.nature.length; i++) { n = P.nature[i]; if (n.type === 'river' && n.tier <= t && inRegion(n.isos[0], region)) { out.push(n.id); } }
      return out;
    },
    make: function (id, diff, rng, set, region) {
      var n = P.feature(id), iso = n.isos[Math.floor(rng() * n.isos.length)];
      /* one of the countries it flows through; none of the others, nor any of their neighbours, is offered */
      return countryQ('river', id, iso, nbOf(n.isos), diff, rng, region);
    },
    hk: function (id) { return 'river:' + id; }, country: function () { return null; }
  });

  /* ---------------------------------------------------------------- territories' flags (Flags, Hard) */
  G.addKind('terr', {
    pool: function (region, set, t, diff) {
      var out = [], i, x;
      if (diff !== 'hard' || G.ADM_REGIONS[region]) { return out; }
      for (i = 0; i < P.terr.length; i++) { x = P.terr[i]; if (region === 'world' || x.region === region) { out.push(x.id); } }
      return out;
    },
    make: function (id, diff, rng, set, region) {
      var x = P.territory(id), others = [], i, ids, opts = [], o, list;
      /* other territories of the same part of the world first, then countries there (never the one it belongs to) */
      list = shuffle(P.terr.filter(function (y) { return y.id !== id && y.region === x.region; }), rng);
      for (i = 0; i < list.length && others.length < 2; i++) { others.push('t:' + list[i].id); }
      var cs = shuffle(G.all().filter(function (c) { return country(c).region === x.region && c !== x.owner; }), rng);
      for (i = 0; i < cs.length && others.length < 3; i++) { others.push(cs[i]); }
      ids = shuffle(others.concat(['t:' + id]), rng);
      for (i = 0; i < ids.length; i++) { o = ids[i].indexOf('t:') === 0 ? P.territory(ids[i].slice(2)).name : country(ids[i]).name; opts.push(o); }
      return { kind: 'terr', iso: x.owner, id: id, ids: ids, options: opts, correct: ids.indexOf('t:' + id), diff: diff };
    },
    hk: function (id) { return 'terr:' + id; }, country: function () { return null; }
  });

  /* ---------------------------------------------------------------- currencies and languages */
  function mainCur(iso) { var f = P.facts(iso); return f && f.cur.length ? f.cur[0] : null; }
  function mainLang(iso) { var f = P.facts(iso); return f && f.lang.length ? f.lang[0] : null; }
  /* currency codes whose name (without the country) belongs to one country only: "форинт" -> Hungary */
  var uniqueCur = (function () {
    var byName = {}, out = {}, all = G.all(), i, c, k;
    for (i = 0; i < all.length; i++) { c = mainCur(all[i]); if (c) { k = norm(P.curName(c)); (byName[k] || (byName[k] = [])).push(all[i]); } }
    for (i = 0; i < all.length; i++) { c = mainCur(all[i]); if (c && byName[norm(P.curName(c))].length === 1) { out[c] = all[i]; } }
    return out;
  })();
  function optionWords(iso, getMain, getAll, nameOf, diff, rng, region) {
    /* wrong answers: the main currency / language of other countries, never one of this country's own */
    var own = {}, f = P.facts(iso), list = getAll(f), i, picked = [], names = {}, right = getMain(iso), cands, d, w;
    for (i = 0; i < list.length; i++) { own[norm(nameOf(list[i]))] = 1; }
    names[norm(nameOf(right))] = 1;
    cands = G.pickOthers(iso, diff, rng, region, function (x) { return !getMain(x); }, 60);
    for (i = 0; i < cands.length && picked.length < 3; i++) {
      d = getMain(cands[i]); w = norm(nameOf(d));
      if (own[w] || names[w]) { continue; }
      names[w] = 1; picked.push(d);
    }
    if (picked.length < 3) { return null; }
    var ids = shuffle(picked.concat([right]), rng), opts = [];
    for (i = 0; i < ids.length; i++) { opts.push(nameOf(ids[i])); }
    return { ids: ids, options: opts, correct: ids.indexOf(right) };
  }
  function countryPoolWith(get) {
    return function (region, set, t) {
      var out = [], all = G.all(), i;
      if (G.ADM_REGIONS[region]) { return out; }
      for (i = 0; i < all.length; i++) { if (get(all[i]) && inRegion(all[i], region) && tierOf(all[i]) <= t) { out.push(all[i]); } }
      return out;
    };
  }
  G.addKind('cur', {
    pool: countryPoolWith(mainCur),
    make: function (iso, diff, rng, set, region) {
      var o = optionWords(iso, mainCur, function (f) { return f.curAll; }, P.curName, diff, rng, region);
      if (!o) { return null; }
      return { kind: 'cur', iso: iso, id: iso, ids: o.ids, options: o.options, correct: o.correct, diff: diff };
    },
    hk: function (iso) { return 'cur:' + iso; }, country: function (iso) { return iso; }
  });
  G.addKind('curr', {
    pool: function (region, set, t) {
      var out = [], k;
      if (G.ADM_REGIONS[region]) { return out; }
      for (k in uniqueCur) { if (Object.prototype.hasOwnProperty.call(uniqueCur, k) && inRegion(uniqueCur[k], region) && tierOf(uniqueCur[k]) <= t) { out.push(k); } }
      return out.sort();
    },
    make: function (code, diff, rng, set, region) {
      var iso = uniqueCur[code], forbid = {}, all = G.all(), i;
      for (i = 0; i < all.length; i++) { var f = P.facts(all[i]); if (f && f.curAll.indexOf(code) >= 0) { forbid[all[i]] = 1; } }
      delete forbid[iso];
      return countryQ('curr', code, iso, forbid, diff, rng, region);
    },
    hk: function (code) { return 'curr:' + code; }, country: function (code) { return uniqueCur[code]; }
  });
  G.addKind('lang', {
    pool: countryPoolWith(mainLang),
    make: function (iso, diff, rng, set, region) {
      var o = optionWords(iso, mainLang, function (f) { return f.langAll; }, P.langName, diff, rng, region);
      if (!o) { return null; }
      return { kind: 'lang', iso: iso, id: iso, ids: o.ids, options: o.options, correct: o.correct, diff: diff };
    },
    hk: function (iso) { return 'lang:' + iso; }, country: function (iso) { return iso; }
  });

  /* ---------------------------------------------------------------- Russian regions and US states */
  function admSet(region) { return P.setOf(region); }
  function admTier(s, id) { return s.byId[id].tier; }
  /* wrong answers among the regions of the set: hard = neighbours and nearest, medium = around, easy = far away */
  function pickAdm(s, id, diff, rng, forbid, n) {
    var info = s.info[id], all = s.order.filter(function (x) { return x !== id && !(forbid && forbid(x)); }), pools = [], picked = [], p, k, d;
    var near = info.nb.concat(info.near);
    if (diff === 'hard') { pools.push(shuffle(all.filter(function (x) { return near.indexOf(x) >= 0; }), rng)); }
    else if (diff === 'medium') { pools.push(shuffle(all.filter(function (x) { return admTier(s, x) <= 1 && info.nb.indexOf(x) < 0; }), rng)); }
    else { pools.push(shuffle(all.filter(function (x) { return admTier(s, x) === 0 && near.indexOf(x) < 0; }), rng)); pools.push(shuffle(all.filter(function (x) { return admTier(s, x) <= 1 && near.indexOf(x) < 0; }), rng)); }
    pools.push(shuffle(all, rng));
    for (p = 0; p < pools.length && picked.length < n; p++) { for (k = 0; k < pools[p].length && picked.length < n; k++) { d = pools[p][k]; if (picked.indexOf(d) < 0) { picked.push(d); } } }
    return picked;
  }
  function admQ(kind, s, subject, id, diff, rng, nameOf, forbid) {
    var wrong = pickAdm(s, id, diff, rng, forbid, 3), ids = shuffle(wrong.concat([id]), rng), opts = [], i;
    if (ids.length < 4) { return null; }
    for (i = 0; i < ids.length; i++) { opts.push(nameOf(s.byId[ids[i]])); }
    return { kind: kind, adm: s.key, id: subject, iso: null, ids: ids, options: opts, correct: ids.indexOf(id), diff: diff };
  }
  function title(it) { return it.title; }
  function admPool(test) {
    return function (region, set, t) {
      var s = admSet(region), out = [], i, it;
      if (!s) { return out; }
      for (i = 0; i < s.items.length; i++) { it = s.items[i]; if (it.tier <= t && test(s, it)) { out.push(it.id); } }
      return out;
    };
  }
  function admSpec(kind, test, make) {
    return { pool: admPool(test), make: make, hk: function (id) { return kind + ':' + id; }, country: function (id) { return id; } };
  }
  G.addKind('ashape', admSpec('ashape', function (s, it) { return !!s.shapes[it.id]; }, function (id, diff, rng, set, region) {
    return admQ('ashape', admSet(region), id, id, diff, rng, title);
  }));
  G.addKind('amap', admSpec('amap', function (s, it) { return !it.nomap && !!s.pathOf[it.id]; }, function (id, diff, rng, set, region) {
    return admQ('amap', admSet(region), id, id, diff, rng, title);
  }));
  G.addKind('acap', admSpec('acap', function (s, it) { return !!it.cap && !trivial(it.cap, it.title); }, function (id, diff, rng, set, region) {
    var s = admSet(region);
    /* the options are centres: only of regions that have one */
    return admQ('acap', s, id, id, diff, rng, function (it) { return it.cap; }, function (x) { return !s.byId[x].cap; });
  }));
  G.addKind('acapr', admSpec('acapr', function (s, it) { return !!it.cap && !trivial(it.cap, it.title); }, function (id, diff, rng, set, region) {
    return admQ('acapr', admSet(region), id, id, diff, rng, title);
  }));
  /* a city (or a sight) of Russia / the USA -> which region / state */
  function admCityTier(s, c) {
    if (c.tier === 0) { return 0; }
    if (s.key === 'ru') { return c.pop >= 1000 ? 0 : (c.pop >= 400 ? 1 : 2); }
    return c.pop >= 4000 ? 0 : (c.pop >= 1500 ? 1 : 2);
  }
  G.addKind('acity', {
    pool: function (region, set, t) {
      var s = admSet(region), out = [], i, c, iso;
      if (!s) { return out; }
      iso = s.key === 'ru' ? 'RU' : 'US';
      for (i = 0; i < P.cities.length; i++) {
        c = P.cities[i];
        if (c.iso !== iso || !c.adm || !s.byId[c.adm] || admCityTier(s, c) > t) { continue; }
        if (trivial(c.name, s.byId[c.adm].title) || (s.byId[c.adm].cap && norm(s.byId[c.adm].cap) === norm(c.name) && s.key === 'us')) { continue; }
        if (c.adm === 'RU-MOW' || c.adm === 'RU-SPE' || c.adm === 'RU-SEV') { continue; }       /* the city is the region */
        out.push(c.id);
      }
      return out;
    },
    make: function (id, diff, rng, set, region) { var c = P.city(id); var q = admQ('acity', admSet(region), id, c.adm, diff, rng, title); return q; },
    hk: function (id) { return 'acity:' + id; }, country: function (id) { return P.city(id).adm; }
  });
  G.addKind('asight', {
    pool: function (region, set, t) {
      var s = admSet(region), out = [], i, x, iso;
      if (!s) { return out; }
      iso = s.key === 'ru' ? 'RU' : 'US';
      for (i = 0; i < P.sights.length; i++) { x = P.sights[i]; if (x.iso === iso && x.adm && s.byId[x.adm] && x.tier <= t + 1) { out.push('s:' + x.id); } }
      for (i = 0; i < P.nature.length; i++) { x = P.nature[i]; if (x.adm && x.adm.slice(0, 2) === iso.slice(0, 2) && s.byId[x.adm] && x.tier <= t + 1) { out.push('n:' + x.id); } }
      return out;
    },
    make: function (key, diff, rng, set, region) { var x = P.get(key); return admQ('asight', admSet(region), key, x.adm, diff, rng, title); },
    hk: function (key) { return 'asight:' + key; }, country: function (key) { return P.get(key).adm; }
  });

  /* ---------------------------------------------------------------- prompts and labels of the new kinds */
  function admWord(set) { return set === 'us'; }
  function prompt(q) {
    var us = q.adm === 'us';
    switch (q.kind) {
      case 'city': return L('В какой стране этот город?', 'Which country is this city in?');
      case 'sight': case 'nature': return L('В какой стране это находится?', 'Which country is this in?');
      case 'river': return L('По какой из этих стран течёт эта река?', 'Which of these countries does this river flow through?');
      case 'terr': return L('Чей это флаг?', 'Whose flag is this?');
      case 'cur': return L('Какая валюта в этой стране?', 'What is the currency of this country?');
      case 'curr': return L('В какой стране эта валюта?', 'Which country uses this currency?');
      case 'lang': return L('Какой здесь официальный язык?', 'What is the official language here?');
      case 'ashape': return us ? L('Какой это штат?', 'Which state is this?') : L('Какой это регион?', 'Which region is this?');
      case 'amap': return us ? L('Какой штат отмечен на карте?', 'Which state is marked on the map?') : L('Какой регион отмечен на карте?', 'Which region is marked on the map?');
      case 'acap': return us ? L('Какая столица у этого штата?', 'What is the capital of this state?') : L('Какой административный центр у этого региона?', 'What is the administrative centre of this region?');
      case 'acapr': return us ? L('Столица какого штата?', 'This is the capital of which state?') : L('Центр какого региона?', 'This is the centre of which region?');
      case 'acity': return us ? L('В каком штате этот город?', 'Which state is this city in?') : L('В каком регионе этот город?', 'Which region is this city in?');
      case 'asight': return us ? L('В каком штате это находится?', 'Which state is this in?') : L('В каком регионе это находится?', 'Which region is this in?');
      case 'hilo': return q.metric === 'pop' ? L('Где больше жителей?', 'Which has more people?') : L('Какая страна больше по площади?', 'Which country is bigger in area?');
      case 'clues': return L('Что это за страна?', 'Which country is it?');
      case 'nb': return q.adm ? (q.adm === 'us' ? L('С какими штатами граничит?', 'Which states does it border?') : L('С какими регионами граничит?', 'Which regions does it border?')) :
        L('С какими странами граничит?', 'Which countries does it border?');
      default: return G.KIND_PROMPT[q.kind] || '';
    }
  }
  var NATURE_LABEL = EN ? { mountain: 'Mountain', volcano: 'Volcano', lake: 'Lake', river: 'River', desert: 'Desert', falls: 'Waterfall', nature: 'Nature' } :
    { mountain: 'Гора', volcano: 'Вулкан', lake: 'Озеро', river: 'Река', desert: 'Пустыня', falls: 'Водопад', nature: 'Природа' };
  function label(q) {
    var us = q.adm === 'us', x;
    switch (q.kind) {
      case 'city': case 'acity': return L('Город', 'City');
      case 'sight': return L('Достопримечательность', 'Sight');
      case 'nature': case 'river': return NATURE_LABEL[P.feature(q.id).type] || NATURE_LABEL.nature;
      case 'asight': x = P.get(q.id); return x.kind === 'nature' ? (NATURE_LABEL[x.type] || NATURE_LABEL.nature) : L('Достопримечательность', 'Sight');
      case 'terr': return L('Флаг', 'Flag');
      case 'cur': case 'curr': return L('Валюта', 'Currency');
      case 'lang': return L('Язык', 'Language');
      case 'ashape': return L('Силуэт', 'Outline');
      case 'amap': return L('Карта', 'Map');
      case 'acap': case 'acapr': return us ? L('Столица штата', 'State capital') : L('Центр региона', 'Regional centre');
      case 'hilo': return q.metric === 'pop' ? L('Население', 'Population') : L('Площадь', 'Area');
      case 'clues': return L('Подсказки', 'Clues');
      case 'nb': return L('Соседи', 'Neighbours');
      case 'pin': return MODE_NAME.pin;
      default: return G.KIND_LABEL[q.kind] || '';
    }
  }
  /* the word(s) a question shows on the TV (and on the phones for text questions) */
  function subjectText(q) {
    var x, s;
    switch (q.kind) {
      case 'city': case 'acity': return P.city(q.id).name;
      case 'sight': return P.sight(q.id).name;
      case 'nature': case 'river': return P.feature(q.id).name;
      case 'asight': return P.get(q.id).name;
      case 'curr': return P.curName(q.id);
      case 'cur': case 'lang': case 'cap': return country(q.iso).name;
      case 'capr': return country(q.iso).capital;
      case 'acap': case 'ashape': case 'amap': s = P.SETS[q.adm]; return s.byId[q.id].title;
      case 'acapr': s = P.SETS[q.adm]; return s.byId[q.id].cap;
      case 'nb': if (q.adm) { return P.SETS[q.adm].byId[q.id].title; } return country(q.iso).name;
      case 'hilo': return country(q.ids[0]).name + ' — ' + country(q.ids[1]).name;
      case 'pin': x = P.get(q.key); return x ? x.name : '';
      default: return '';
    }
  }
  /* can the phones show this question without the TV's picture? */
  function textOnly(kind) { return ['cap', 'capr', 'city', 'sight', 'nature', 'river', 'curr', 'cur', 'lang', 'acap', 'acapr', 'acity', 'asight'].indexOf(kind) >= 0; }

  /* ---------------------------------------------------------------- mode: Higher or lower */
  function hiloRound(opts) {
    var rng = opts.rng, region = opts.region || 'world', diff = opts.diff || 'medium', count = opts.count || 10, type = opts.type || 'mix';
    var maxTier = diff === 'easy' ? 0 : (diff === 'medium' ? 1 : 2), lim = diff === 'easy' ? [2.5, 50] : (diff === 'medium' ? [1.4, 6] : [1.12, 2.2]);
    var hist = opts.hist && typeof GeoHistory !== 'undefined' ? opts.hist : null, out = [], used = {}, pairs = {}, i, tries, a, b, fa, fb, va, vb, r, metric, hk, list, wider;
    function cands(t) { return G.all().filter(function (iso) { var f = P.facts(iso); return f && inRegion(iso, region) && tierOf(iso) <= t && f.pop >= 80000; }); }
    list = cands(maxTier);
    if (list.length < 8) { list = cands(2); }
    for (i = 0; i < count; i++) {
      metric = type === 'pop' || type === 'area' ? type : (rng() < 0.5 ? 'pop' : 'area');
      for (tries = 0; tries < 400; tries++) {
        a = list[Math.floor(rng() * list.length)]; b = list[Math.floor(rng() * list.length)];
        if (a === b || ((used[a] || used[b]) && tries < 200)) { continue; }
        fa = P.facts(a); fb = P.facts(b);
        if (metric === 'area' && (!fa.areaOk || !fb.areaOk)) { continue; }
        va = metric === 'pop' ? fa.pop : fa.area; vb = metric === 'pop' ? fb.pop : fb.area;
        r = Math.max(va, vb) / Math.max(1, Math.min(va, vb));
        wider = tries > 250 ? 1.6 : 1;
        if (r < Math.max(1.1, lim[0] / (tries > 250 ? 1.15 : 1)) || r > lim[1] * wider) { continue; }
        hk = 'hilo:' + metric + ':' + (a < b ? a + b : b + a);
        if (pairs[hk]) { continue; }
        if (hist && GeoHistory.seen(hist, hk) && tries < 300) { continue; }
        break;
      }
      if (tries >= 400) { break; }
      used[a] = used[b] = 1; pairs[hk] = 1;
      out.push({ kind: 'hilo', metric: metric, ids: [a, b], iso: va >= vb ? a : b, options: [country(a).name, country(b).name], correct: va >= vb ? 0 : 1,
        values: [va, vb], diff: diff, hk: hk, subject: hk });
    }
    return out;
  }

  /* ---------------------------------------------------------------- mode: Clue by clue */
  var CLUE_COUNT = 6;
  function cluesFor(iso, rng) {
    var f = P.facts(iso), c = country(iso), g = GEO.info[iso], out = [], names, i, nbs;
    /* a clue must not name the country: no "Samoan" for Samoa, no "Nigeria" among the neighbours of Niger */
    function names2(x) { var a = norm(x), b = norm(c.name).slice(0, Math.max(4, norm(c.name).length - 2)); return a.indexOf(b) >= 0; }
    out.push({ t: L('Часть света', 'Part of the world'), v: f.sub && !names2(f.sub) ? f.sub : G.REGION_NAME[c.region] });
    out.push({ t: L('Население', 'Population'), v: P.people(f.pop) + (f.areaOk ? ' · ' + P.area(f.area) : '') });
    names = f.lang.slice(0, 2).map(P.langName);
    if (names.some(names2)) { names = []; }
    out.push(names.length ? { t: f.lang.length > 1 ? L('Официальные языки', 'Official languages') : L('Официальный язык', 'Official language'), v: names.join(', ') } :
      { t: L('Площадь', 'Area'), v: f.areaOk ? P.area(f.area) : L('совсем маленькая', 'tiny') });
    out.push(f.cur.length && !names2(P.curName(f.cur[0])) ? { t: L('Валюта', 'Currency'), v: P.curName(f.cur[0]) } : { t: L('Столица', 'Capital'), v: L('начинается на «', 'starts with “') + (c.capital || '?').charAt(0) + L('»', '”') });
    nbs = g && g.nb ? g.nb.filter(function (x) { return !!country(x) && !names2(country(x).name); }) : [];
    if (nbs.length) {
      nbs = shuffle(nbs, rng).slice(0, 3).map(function (x) { return country(x).name; });
      out.push({ t: L('Граничит с', 'Borders'), v: nbs.join(', ') + (g.nb.length > 3 ? L(' и другими', ' and others') : '') });
    } else {
      out.push({ t: L('Соседи', 'Neighbours'), v: L('по суше — никого', 'none by land') + (c.capital && !c.unclear ? L('; столица на «', '; the capital starts with “') + c.capital.charAt(0) + L('»', '”') : '') });
    }
    out.push({ t: L('Флаг', 'Flag'), flag: iso });
    return out;
  }
  function cluesRound(opts) {
    var rng = opts.rng, region = opts.region || 'world', diff = opts.diff || 'medium', count = opts.count || 10;
    var maxTier = diff === 'easy' ? 0 : (diff === 'medium' ? 1 : 2), hist = opts.hist && typeof GeoHistory !== 'undefined' ? opts.hist : null;
    var pool = G.all().filter(function (iso) { var f = P.facts(iso); return f && inRegion(iso, region) && tierOf(iso) <= maxTier && f.lang.length + f.cur.length > 0; });
    if (pool.length < count) { pool = G.all().filter(function (iso) { return inRegion(iso, region) && P.facts(iso); }); }
    var keys = pool.map(function (x) { return 'clues:' + x; }), fr = hist ? GeoHistory.fresh(hist, keys, count) : keys, ok = {}, i, out = [], iso, list, others, ids, f;
    for (i = 0; i < fr.length; i++) { ok[fr[i]] = 1; }
    list = shuffle(pool.filter(function (x) { return ok['clues:' + x]; }), rng);
    for (i = 0; i < list.length && out.length < count; i++) {
      iso = list[i];
      /* five wrong answers from the same part of the world (harder: the same subregion) */
      f = P.facts(iso);
      others = G.pickOthers(iso, diff === 'easy' ? 'medium' : diff, rng, region, function (d) { return diff === 'hard' ? false : !P.facts(d); }, 5);
      if (diff === 'hard') {
        var same = shuffle(G.all().filter(function (d) { return d !== iso && P.facts(d) && P.facts(d).sub === f.sub; }), rng).slice(0, 3);
        others = same.concat(others.filter(function (d) { return same.indexOf(d) < 0; })).slice(0, 5);
      }
      if (others.length < 5) { continue; }
      ids = shuffle(others.concat([iso]), rng);
      out.push({ kind: 'clues', iso: iso, ids: ids, options: ids.map(function (d) { return country(d).name; }), correct: ids.indexOf(iso), diff: diff,
        clues: cluesFor(iso, rng), hk: 'clues:' + iso, subject: iso });
    }
    return out;
  }
  /* clues points: 50 with every clue shown, 300 with only the first; times the difficulty */
  function cluePoints(ok, shown, diff) {
    if (!ok) { return 0; }
    var hidden = Math.max(0, Math.min(CLUE_COUNT - 1, CLUE_COUNT - shown));
    return Math.round((50 + 50 * hidden) * (G.DIFF_MULT[diff] || 1));
  }

  /* ---------------------------------------------------------------- mode: Neighbours */
  var NB_OPTIONS = 7;
  /* Countries whose land borders the map cannot show right: the disputed areas are separate unlabelled shapes there
   * (Somaliland, Kosovo, Western Sahara, Palestine, Kashmir), so a neighbour would be missing. Never the subject. */
  var NB_SKIP = { SO: 1, DJ: 1, ET: 1, RS: 1, AL: 1, MK: 1, ME: 1, MA: 1, MR: 1, DZ: 1, IL: 1, JO: 1, EG: 1, IN: 1, PK: 1, CN: 1 };
  function nbRound(opts) {
    var rng = opts.rng, region = opts.region || 'world', diff = opts.diff || 'medium', count = opts.count || 10;
    var maxTier = diff === 'easy' ? 0 : (diff === 'medium' ? 1 : 2), maxNb = diff === 'easy' ? 4 : (diff === 'medium' ? 5 : 6);
    var hist = opts.hist && typeof GeoHistory !== 'undefined' ? opts.hist : null, s = admSet(region), pool, out = [], i, list, keys, fr, ok = {};
    function nbList(id) {
      if (s) { return s.info[id].nb.filter(function (x) { return !!s.byId[x]; }); }
      return (GEO.info[id] && GEO.info[id].nb ? GEO.info[id].nb : []).filter(function (x) { return !!country(x); });
    }
    function tierAt(id) { return s ? s.byId[id].tier : tierOf(id); }
    function build(t) {
      var ids = s ? s.order : G.all();
      return ids.filter(function (id) { var n = nbList(id).length; return n >= 2 && n <= maxNb && tierAt(id) <= t && (s || (inRegion(id, region) && !NB_SKIP[id])); });
    }
    pool = build(maxTier);
    if (pool.length < count) { pool = build(2); }
    keys = pool.map(function (x) { return 'nb:' + x; });
    fr = hist ? GeoHistory.fresh(hist, keys, count) : keys;
    for (i = 0; i < fr.length; i++) { ok[fr[i]] = 1; }
    list = shuffle(pool.filter(function (x) { return ok['nb:' + x]; }), rng);
    for (i = 0; i < list.length && out.length < count; i++) {
      var id = list[i], nb = nbList(id), near = s ? s.info[id].near : (GEO.info[id].near || []), others = [], k, cands;
      /* the wrong ones are near, but not neighbours; at Easy from a bit further away */
      cands = shuffle(near.filter(function (x) { return nb.indexOf(x) < 0 && x !== id && (s ? !!s.byId[x] : !!country(x)); }), rng);
      if (diff === 'easy' || cands.length < NB_OPTIONS - nb.length) {
        var more = s ? pickAdm(s, id, 'medium', rng, function (x) { return nb.indexOf(x) >= 0; }, 8) :
          G.pickOthers(id, 'medium', rng, region, function (x) { return nb.indexOf(x) >= 0; }, 8);
        cands = (diff === 'easy' ? more.concat(cands) : cands.concat(more));
      }
      for (k = 0; k < cands.length && others.length < NB_OPTIONS - nb.length; k++) { if (others.indexOf(cands[k]) < 0) { others.push(cands[k]); } }
      if (others.length < NB_OPTIONS - nb.length) { continue; }
      var ids = shuffle(nb.concat(others), rng), right = [];
      for (k = 0; k < ids.length; k++) { if (nb.indexOf(ids[k]) >= 0) { right.push(k); } }
      out.push({ kind: 'nb', adm: s ? s.key : null, id: id, iso: s ? null : id, ids: ids, right: right, diff: diff, hk: 'nb:' + id, subject: id,
        options: ids.map(function (x) { return s ? s.byId[x].title : country(x).name; }) });
    }
    return out;
  }
  /* points for a set of picked option indexes */
  function nbPoints(q, picked) {
    var good = 0, bad = 0, i;
    for (i = 0; i < picked.length; i++) { if (q.right.indexOf(picked[i]) >= 0) { good++; } else { bad++; } }
    var pts = 100 * good - 50 * bad + (good === q.right.length && !bad ? 100 : 0);
    return { good: good, bad: bad, missed: q.right.length - good, pts: Math.max(0, pts), perfect: good === q.right.length && !bad };
  }

  /* ---------------------------------------------------------------- mode: Where is it? (pins) */
  function pinPool(type, region, t) {
    var s = admSet(region), out = [], i, x, iso, w = P.WINDOWS[region] || P.WINDOWS.world, c;
    function inside(lat, lon) { var p = P.project(lon, lat); return P.inWindow(p, w, 4); }
    function okRegion(iso2) { if (s) { return iso2 === (s.key === 'ru' ? 'RU' : 'US'); } return known(iso2) && inRegion(iso2, region); }
    function tierCity(c2) {
      if (c2.cap) { return tierOf(c2.iso); }
      if (s) { return admCityTier(s, c2); }
      return c2.tier;
    }
    for (i = 0; i < P.cities.length; i++) {
      c = P.cities[i];
      if (!okRegion(c.iso) || !inside(c.lat, c.lon)) { continue; }
      if (type === 'capitals' && !c.cap) { continue; }
      if (type === 'cities' && c.cap && !s) { continue; }
      if (type !== 'all' && type !== 'capitals' && type !== 'cities') { continue; }
      if (c.cap && (country(c.iso).unclear || !country(c.iso).capital)) { continue; }
      if (tierCity(c) <= t) { out.push('c:' + c.id); }
    }
    if (type === 'all' || type === 'sights') {
      for (i = 0; i < P.sights.length; i++) { x = P.sights[i]; iso = x.iso === 'VA' ? 'IT' : x.iso; if (okRegion(iso) && inside(x.lat, x.lon) && x.tier <= t) { out.push('s:' + x.id); } }
    }
    if (type === 'all' || type === 'nature') {
      for (i = 0; i < P.nature.length; i++) { x = P.nature[i]; if (x.type !== 'river' && okRegion(x.isos[0]) && inside(x.lat, x.lon) && x.tier <= t) { out.push('n:' + x.id); } }
    }
    return out;
  }
  function pinRound(opts) {
    var rng = opts.rng, region = opts.region || 'world', diff = opts.diff || 'medium', count = opts.count || 10, type = opts.type || 'all';
    if (!typeOk('pin', type, region)) { type = 'all'; }
    var t = diff === 'easy' ? 0 : (diff === 'medium' ? 1 : 2), pool = pinPool(type, region, t), hist = opts.hist && typeof GeoHistory !== 'undefined' ? opts.hist : null, i, out = [], x, ok = {}, fr, list, used = {};
    if (pool.length < count) { pool = pinPool(type, region, 2); }
    fr = hist ? GeoHistory.fresh(hist, pool.map(function (k) { return 'pin:' + k; }), count) : pool.map(function (k) { return 'pin:' + k; });
    for (i = 0; i < fr.length; i++) { ok[fr[i]] = 1; }
    list = shuffle(pool.filter(function (k) { return ok['pin:' + k]; }), rng);
    for (i = 0; i < list.length && out.length < count; i++) {
      x = P.get(list[i]);
      var iso = x.iso || x.isos[0], near = false, j;
      /* two places a few km apart (the Kremlin and St Basil's) are not in one round */
      for (j = 0; j < out.length; j++) { if (P.dist(out[j].lat, out[j].lon, x.lat, x.lon) < 60) { near = true; } }
      if (near || used[list[i]]) { continue; }
      used[list[i]] = 1;
      out.push({ kind: 'pin', key: list[i], iso: known(iso) ? iso : null, lat: x.lat, lon: x.lon, region: region, diff: diff, hk: 'pin:' + list[i], subject: list[i],
        what: x.kind === 'city' ? (x.cap ? 'capital' : 'city') : (x.kind === 'sight' ? 'sight' : x.type) });
    }
    return out;
  }
  function pinWhat(q) {
    var x = P.get(q.key);
    if (!x) { return ''; }
    if (x.kind === 'city') { return x.cap ? L('Столица', 'Capital') : L('Город', 'City'); }
    if (x.kind === 'sight') { return L('Достопримечательность', 'Sight'); }
    return NATURE_LABEL[x.type] + (x.h ? ' · ' + x.h + L('\u00a0м', '\u00a0m') : '');
  }
  /* the answer text of a pin question, shown after the pins are in */
  function pinAnswer(q) {
    var x = P.get(q.key), where;
    if (!x) { return ''; }
    if (x.kind === 'city') { where = x.adm && P.adm(x.adm) && x.adm !== 'RU-MOW' ? P.adm(x.adm).title + ', ' + country(x.iso).name : country(x.iso).name; }
    else if (x.kind === 'sight') { where = x.iso === 'VA' ? L('Ватикан', 'Vatican City') : country(x.iso).name; }
    else { where = x.isos.map(function (i2) { return country(i2).name; }).slice(0, 3).join(', '); }
    return where;
  }

  /* ---------------------------------------------------------------- mode: Blitz (one question at a time) */
  var BLITZ_SECONDS = 60;
  function blitzKinds(type, region, textOnlyKinds) {
    var k = G.kindsFor(type, region) || G.kindsFor('mix', region) || [];
    if (type === 'mix' && !G.ADM_REGIONS[region]) { k = ['flag', 'cap', 'capr', 'city', 'sight', 'cur']; }
    if (textOnlyKinds) { k = k.filter(textOnly); if (!k.length) { k = G.ADM_REGIONS[region] ? ['acap', 'acapr', 'acity'] : ['cap', 'capr', 'city']; } }
    return k;
  }
  /* a batch of blitz questions (the round takes the next one when it needs it) */
  function blitzBatch(opts) {
    var kinds = blitzKinds(opts.type || 'mix', opts.region || 'world', opts.textOnly);
    return G.makeRound({ type: opts.type, region: opts.region, diff: opts.diff, count: opts.count || 40, rng: opts.rng, hist: opts.hist, kinds: kinds });
  }
  function blitzPoints(ok, streak) { return ok ? 100 + Math.min(50, 10 * Math.max(0, streak - 1)) : 0; }

  /* ---------------------------------------------------------------- one entry point */
  function round(opts) {
    var m = opts.mode || 'quiz';
    if (m === 'pin') { return pinRound(opts); }
    if (m === 'hilo') { return hiloRound(opts); }
    if (m === 'clues') { return cluesRound(opts); }
    if (m === 'nb') { return nbRound(opts); }
    if (m === 'blitz') { return blitzBatch(opts); }
    return G.makeRound(opts);
  }
  /* how many different questions a setup has (for the setup screen and the README) */
  function poolCount(mode, type, region, diff) {
    var t = diff === 'easy' ? 0 : (diff === 'medium' ? 1 : 2), s;
    if (mode === 'pin') { return pinPool(typeOk('pin', type, region) ? type : 'all', region, t).length; }
    if (mode === 'hilo') { return G.all().filter(function (iso) { return inRegion(iso, region) && tierOf(iso) <= t; }).length; }
    if (mode === 'clues') { return G.all().filter(function (iso) { return inRegion(iso, region) && tierOf(iso) <= t && P.facts(iso); }).length; }
    if (mode === 'nb') {
      s = admSet(region);
      var ids = s ? s.order : G.all().filter(function (iso) { return inRegion(iso, region); });
      return ids.filter(function (id) { var n = s ? s.info[id].nb.length : ((GEO.info[id] || {}).nb || []).length; return n >= 2 && n <= 6 && (s || !NB_SKIP[id]); }).length;
    }
    return G.questionCount(mode === 'blitz' ? type : type, region, diff);
  }

  return {
    MODES: MODES, MODE_NAME: MODE_NAME, MODE_SUB: MODE_SUB, RULES: RULES, typesOf: typesOf, typeName: typeName, regionsOf: regionsOf, typeOk: typeOk,
    prompt: prompt, label: label, subjectText: subjectText, textOnly: textOnly, NATURE_LABEL: NATURE_LABEL,
    round: round, poolCount: poolCount, hiloRound: hiloRound, cluesRound: cluesRound, cluePoints: cluePoints, CLUE_COUNT: CLUE_COUNT,
    nbRound: nbRound, nbPoints: nbPoints, NB_OPTIONS: NB_OPTIONS, pinRound: pinRound, pinPool: pinPool, pinWhat: pinWhat, pinAnswer: pinAnswer,
    blitzBatch: blitzBatch, blitzKinds: blitzKinds, blitzPoints: blitzPoints, BLITZ_SECONDS: BLITZ_SECONDS, uniqueCur: uniqueCur, pickAdm: pickAdm,
    admWord: admWord
  };
})();
