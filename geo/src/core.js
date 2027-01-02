/* «Гео» — data and question logic. No DOM here, so it can be tested on its own (tests/test_core.js).
 * ES5 only. Depends on the globals GEO (data-geo.js) and GEO_COUNTRIES (data-countries.js). */
var GeoCore = (function () {
  'use strict';

  var PACK_VERSION = 1;
  /* the TV language (kit 1.3 TV.lang); fixed for the life of the page */
  var EN = typeof TV !== 'undefined' && TV.lang === 'en';
  var REGIONS = ['world', 'europe', 'asia', 'africa', 'america', 'oceania', 'russia', 'usa'];
  var REGION_NAME = EN ? { world: 'Whole world', europe: 'Europe', asia: 'Asia', africa: 'Africa', america: 'Americas', oceania: 'Oceania', russia: 'Russia', usa: 'USA' } :
    { world: 'Весь мир', europe: 'Европа', asia: 'Азия', africa: 'Африка', america: 'Америка', oceania: 'Океания', russia: 'Россия', usa: 'США' };
  /* Russia and USA are not parts of the world: their questions are about the regions / states (GeoPlaces.SETS) */
  var ADM_REGIONS = { russia: 'ru', usa: 'us' };
  var DIFFS = ['easy', 'medium', 'hard'];
  var DIFF_NAME = EN ? { easy: 'Easy', medium: 'Medium', hard: 'Hard' } : { easy: 'Легко', medium: 'Средне', hard: 'Сложно' };
  var DIFF_MULT = { easy: 1, medium: 1.5, hard: 2 };
  /* a "type" (topic) is what the player picks; a "kind" is one concrete question form */
  var TYPES = ['mix', 'flag', 'shape', 'capital', 'map', 'places', 'money'];
  var TYPE_NAME = EN ? { mix: 'Mix', flag: 'Flags', shape: 'Outlines', capital: 'Capitals', map: 'On the map', places: 'Cities and sights', money: 'Money and languages' } :
    { mix: 'Микс', flag: 'Флаги', shape: 'Силуэты', capital: 'Столицы', map: 'На карте', places: 'Города и места', money: 'Валюты и языки' };
  var TYPE_KINDS = { mix: ['flag', 'shape', 'cap', 'capr', 'map', 'city', 'sight'], flag: ['flag', 'terr'], shape: ['shape'], capital: ['cap', 'capr'], map: ['map'],
    places: ['city', 'sight', 'nature', 'river'], money: ['cur', 'curr', 'lang'] };
  /* the same topics for Russia and the USA (no flags, no money there) */
  var ADM_KINDS = { mix: ['ashape', 'acap', 'acapr', 'amap', 'acity'], shape: ['ashape'], capital: ['acap', 'acapr'], map: ['amap'], places: ['acity', 'asight'] };
  function kindsFor(type, region) {
    if (ADM_REGIONS[region]) { return ADM_KINDS[type] || null; }
    return TYPE_KINDS[type] || null;
  }
  var KIND_LABEL = EN ? { flag: 'Flag', shape: 'Outline', cap: 'Capital', capr: 'Capital', map: 'Map' } :
    { flag: 'Флаг', shape: 'Силуэт', cap: 'Столица', capr: 'Столица', map: 'Карта' };
  var KIND_PROMPT = EN ? {
    flag: 'Whose flag is this?', shape: 'Which country is this?', map: 'Which country is marked on the map?',
    cap: 'What is the capital of this country?', capr: 'This is the capital of…?'
  } : {
    flag: 'Чей это флаг?', shape: 'Что это за страна?', map: 'Какая страна отмечена на карте?',
    cap: 'Какая столица у этой страны?', capr: 'Столица какой страны?'
  };

  /* Flags that are the same picture at 4:3 (they differ only in proportions or shade):
   * the two are never offered together in a flag question. */
  var SAME_FLAG = [['ID', 'MC'], ['RO', 'TD']];
  /* Look-alike flags: wrong answers for "hard" flag questions. */
  var FLAG_GROUPS = [
    ['ID', 'PL', 'SG', 'MC', 'AT', 'LV', 'PE'], ['RO', 'AD', 'MD', 'BE', 'TD'], ['NL', 'LU', 'HR', 'PY', 'FR'],
    ['RU', 'SI', 'SK', 'RS', 'NL'], ['IE', 'CI', 'IT', 'IN', 'NE'], ['IT', 'MX', 'HU', 'BG', 'IR', 'TJ'],
    ['ML', 'GN', 'SN', 'CM', 'GH', 'BF', 'BJ', 'TG', 'ET', 'BO', 'LT'], ['AU', 'NZ', 'FJ', 'TV', 'GB'],
    ['CO', 'EC', 'VE', 'AM'], ['NO', 'IS', 'DK', 'SE', 'FI'], ['DE', 'BE', 'UG', 'LT'],
    ['YE', 'EG', 'SY', 'IQ', 'SD'], ['JO', 'KW', 'AE', 'SD', 'SS'], ['HN', 'SV', 'NI', 'AR', 'GT', 'UY'],
    ['BH', 'QA', 'MT'], ['BD', 'JP', 'PW', 'LA'], ['US', 'LR', 'MY', 'CU', 'CL'], ['TR', 'TN', 'MA', 'VN', 'CN'],
    ['PK', 'MR', 'DZ', 'TM', 'UZ', 'AZ', 'MV'], ['EE', 'BW', 'SL', 'GA', 'UA'], ['TH', 'CR', 'KP', 'LA'],
    ['CH', 'DK', 'TO', 'GE', 'CA'], ['SO', 'FM', 'KZ', 'PW'], ['GR', 'UY', 'IL', 'FI'], ['KE', 'MW', 'SS', 'LY', 'AF'],
    ['CD', 'CG', 'NA', 'TZ', 'SB'], ['ZA', 'VU', 'GY', 'JM'], ['PH', 'CZ', 'CU'], ['MC', 'ID', 'PL', 'SG'],
    ['SM', 'AR', 'GT', 'HN'], ['LI', 'HT'], ['KH', 'TH', 'CR'], ['BT', 'LK'], ['GM', 'CR', 'TH'], ['EG', 'SY', 'YE', 'IQ'],
    ['GW', 'GN', 'ML', 'CM'], ['ST', 'TG', 'BJ', 'GW'], ['MZ', 'ZW', 'ZM', 'AO'], ['PT', 'BF', 'ES'], ['ES', 'ME', 'AL', 'MK']
  ];
  /* Scattered island groups: there is an outline in the data, but it is a handful of dots nobody could recognise. */
  var NO_SHAPE = { VU: 1, SB: 1, BS: 1, FJ: 1, WS: 1, KM: 1, CV: 1, MU: 1 };
  /* The countries everybody knows ("easy"). Chosen by hand for a Russian-speaking family in
   * Europe; population alone ranks Turkey below Madagascar. */
  var TOP = ('RU US CN IN JP DE FR GB IT ES BR CA AU MX AR TR EG UA PL SE NO FI GR PT NL BE CH AT CZ IE DK KZ BY IL SA KR KP TH VN ID ' +
    'IR CU ZA NG GE AM LV LT EE HU RO BG RS HR AE NZ UZ AZ PK CL CO PE MA IS').split(' ');
  /* Smaller countries that are better known than their population suggests: they rank as "medium". */
  var FAMOUS = ('JM SG QA CY MT MC LU MN MV FJ PA UY VE BO LB JO KE MG SI SK BA AL ME MK MD KG TJ TM PH MY BD IQ SY AF NP ' +
    'TN DZ ET LY SN GH CM TZ DO CR EC PY HT SM AD LI BS').split(' ');

  var base = {};     /* iso -> bundled record (never changes) */
  var live = {};     /* iso -> record in use (pack data merged over the bundled one) */
  var order = [];    /* iso list, fixed order */
  var source = 'bundled', packCount = 0;
  var flagMates = {}, sameFlag = {};

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isRu(s, max) {
    return typeof s === 'string' && s.length > 0 && s.length <= (max || 40) &&
      /^[А-ЯЁа-яё0-9 .,'’()«»—–-]+$/.test(s) && /[А-ЯЁа-яё]/.test(s);
  }
  /* English text: Latin letters (with the accents of names like São Tomé), digits, a little punctuation */
  function isEn(s, max) {
    return typeof s === 'string' && s.length > 0 && s.length <= (max || 40) &&
      /^[A-Za-z\u00c0-\u024f0-9 .,'’()—–-]+$/.test(s) && /[A-Za-z]/.test(s) && !/^Q\d+$/.test(s);
  }
  /* a name in the language of this TV */
  function isText(s, max) { return EN ? isEn(s, max) : isRu(s, max); }
  var ACCENTS = { 'à': 'a', 'á': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'å': 'a', 'ç': 'c', 'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e',
    'ì': 'i', 'í': 'i', 'î': 'i', 'ï': 'i', 'ñ': 'n', 'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', 'ø': 'o', 'ù': 'u', 'ú': 'u',
    'û': 'u', 'ü': 'u', 'ý': 'y', 'ș': 's', 'ş': 's', 'ț': 't', 'ţ': 't', 'ă': 'a' };
  function norm(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[\u00c0-\u024f]/g, function (ch) { return ACCENTS[ch] || ''; })
      .replace(/[^a-zа-я0-9]/g, '');
  }

  /* the language-specific fields of an item: name / capital / capitals, or their _en twins */
  function langFields(it) {
    if (!EN) { return { name: it.name, capital: it.capital, capitals: it.capitals }; }
    return { name: it.name_en, capital: it.capital_en, capitals: it.capitals_en };
  }
  function record(it) {
    var caps = [], i, f = langFields(it);
    if (f.capital) { caps.push(f.capital); }
    if (f.capitals) { for (i = 0; i < f.capitals.length; i++) { if (caps.indexOf(f.capitals[i]) < 0) { caps.push(f.capitals[i]); } } }
    return { iso: it.iso, name: f.name || it.name, capital: f.capital || null, capitals: caps, unclear: !!it.capitalUnclear,
      region: it.region, pop: it.population || 0 };
  }

  function rank(set) {
    /* tier 0 = everybody knows it (TOP), then by fame = log10(population) + bonuses:
     * tier 1 = the better known half of the rest, tier 2 = the rest */
    var list = [], i, iso, s, rest;
    for (i = 0; i < order.length; i++) {
      iso = order[i];
      s = Math.log(Math.max(set[iso].pop, 1000)) / Math.LN10;
      if (set[iso].region === 'europe') { s += 0.6; }
      if (FAMOUS.indexOf(iso) >= 0) { s += 0.9; }
      if (TOP.indexOf(iso) >= 0) { s += 100; }
      list.push([iso, s]);
    }
    list.sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
    rest = list.length - TOP.length;
    for (i = 0; i < list.length; i++) {
      set[list[i][0]].tier = i < TOP.length ? 0 : (i < TOP.length + Math.ceil(rest * 0.5) ? 1 : 2);
      set[list[i][0]].fame = i;
    }
  }

  function init() {
    var items = GEO_COUNTRIES.items, i, g, a, b;
    base = {}; live = {}; order = [];
    for (i = 0; i < items.length; i++) { base[items[i].iso] = record(items[i]); order.push(items[i].iso); }
    order.sort();
    rank(base);
    for (i = 0; i < order.length; i++) { live[order[i]] = copy(base[order[i]]); }
    flagMates = {}; sameFlag = {};
    for (g = 0; g < FLAG_GROUPS.length; g++) {
      for (a = 0; a < FLAG_GROUPS[g].length; a++) {
        for (b = 0; b < FLAG_GROUPS[g].length; b++) {
          if (a !== b && base[FLAG_GROUPS[g][a]] && base[FLAG_GROUPS[g][b]]) {
            if (!flagMates[FLAG_GROUPS[g][a]]) { flagMates[FLAG_GROUPS[g][a]] = []; }
            if (flagMates[FLAG_GROUPS[g][a]].indexOf(FLAG_GROUPS[g][b]) < 0) { flagMates[FLAG_GROUPS[g][a]].push(FLAG_GROUPS[g][b]); }
          }
        }
      }
    }
    for (g = 0; g < SAME_FLAG.length; g++) { sameFlag[SAME_FLAG[g][0]] = SAME_FLAG[g][1]; sameFlag[SAME_FLAG[g][1]] = SAME_FLAG[g][0]; }
    source = 'bundled'; packCount = 0;
  }
  function copy(r) {
    return { iso: r.iso, name: r.name, capital: r.capital, capitals: r.capitals.slice(), unclear: r.unclear, region: r.region,
      pop: r.pop, tier: r.tier, fame: r.fame };
  }

  /* Merge a content pack over the bundled data, country by country. Anything that does not
   * look right (not in the TV's language, duplicate, unknown code) is ignored and the bundled value stays.
   * English: name_en / capital_en / capitals_en; a pack without them changes only the population. */
  function applyPack(data, src) {
    var i, it, r, used = 0, names = {}, k, c, f;
    for (i = 0; i < order.length; i++) { live[order[i]] = copy(base[order[i]]); }
    source = 'bundled'; packCount = 0;
    if (!data || data.version !== PACK_VERSION || !data.items || !data.items.length || src === 'bundled') { rank(live); return 0; }
    for (i = 0; i < data.items.length; i++) {
      it = data.items[i];
      if (!it || !has(base, it.iso)) { continue; }
      r = live[it.iso];
      f = langFields(it);
      if (isText(f.name) && !names[norm(f.name)]) { r.name = f.name; }
      names[norm(r.name)] = 1;
      if (typeof it.population === 'number' && it.population >= 5000 && it.population < 2e9) { r.pop = it.population; }
      if (isText(f.capital, 44)) {
        if (r.capitals.indexOf(f.capital) < 0) { r.capitals.unshift(f.capital); }
        r.capital = f.capital;
      }
      if (f.capitals && f.capitals.length) {
        for (k = 0; k < f.capitals.length; k++) { c = f.capitals[k]; if (isText(c, 44) && r.capitals.indexOf(c) < 0) { r.capitals.push(c); } }
      }
      if (it.capitalUnclear) { r.unclear = true; }
      used++;
    }
    rank(live);
    if (used) { source = src || 'hub'; packCount = used; }
    return used;
  }

  /* ---------------------------------------------------------------- eligibility */
  function capTrivial(r) {
    var n = norm(r.name), c = norm(r.capital);
    return !c || n.indexOf(c) >= 0 || c.indexOf(n) >= 0;
  }
  function capOk(r) { return !!r.capital && !r.unclear && !capTrivial(r); }
  function geoInfo(iso) { return GEO.info[iso] || null; }
  function eligible(kind, iso, set) {
    var r = (set || live)[iso];
    if (!r) { return false; }
    if (kind === 'flag') { return true; }
    if (kind === 'shape') { return !!GEO.shapes[iso] && !NO_SHAPE[iso]; }
    if (kind === 'map') { return !!GEO.info[iso] && !GEO.info[iso].nomap; }
    if (kind === 'cap' || kind === 'capr') { return capOk(r); }
    return false;
  }

  /* ---------------------------------------------------------------- map helpers */
  /* The smallest panel the map is ever drawn in (the party screen). Wrong answers are chosen
   * for this size, so they are also fair on the bigger panel of the one-TV game. */
  var MAP_PANEL = [1034, 560];
  var WINDOW_LABEL = EN ? { world: 'World', europe: 'Europe', asia: 'Asia', africa: 'Africa', namerica: 'North America', samerica: 'South America',
    oceania: 'Oceania', camerica: 'Central America and the Caribbean', mideast: 'Middle East' } :
    { world: 'Мир', europe: 'Европа', asia: 'Азия', africa: 'Африка', namerica: 'Северная Америка', samerica: 'Южная Америка',
    oceania: 'Океания', camerica: 'Центральная Америка и Карибы', mideast: 'Ближний Восток' };
  var REGION_WINDOWS = { europe: ['europe'], asia: ['mideast', 'asia', 'europe'], africa: ['africa'], america: ['camerica', 'samerica', 'namerica'], oceania: ['oceania', 'asia'] };
  /* The view for a map question: the window of the country's own part of the world if the
   * country fits in it, else the whole world. pw/ph = size of the panel in pixels. Returns
   * {key, box:[x0,y0,x1,y1], marker:bool, r, unit}; marker = too small to see, draw a ring. */
  function mapView(iso, pw, ph) {
    var g = GEO.info[iso], keys = REGION_WINDOWS[base[iso].region] || [], best = null, i, w, m;
    for (i = 0; i < keys.length && !best; i++) {
      w = GEO.windows[keys[i]];
      m = (w[2] - w[0]) * 0.012;
      if (g.bb[0] >= w[0] + m && g.bb[2] <= w[2] - m && g.bb[1] >= w[1] + m && g.bb[3] <= w[3] - m) { best = { key: keys[i], box: w.slice() }; }
    }
    if (!best) { best = { key: 'world', box: GEO.windows.world.slice() }; }
    /* map units per pixel when the window is fitted into the panel (preserveAspectRatio = meet) */
    var unit = Math.max((best.box[2] - best.box[0]) / (pw || MAP_PANEL[0]), (best.box[3] - best.box[1]) / (ph || MAP_PANEL[1]));
    var size = Math.max(g.bb[2] - g.bb[0], g.bb[3] - g.bb[1]) / unit;
    /* too small to see - by its extent, or by its area (a scatter of islands has a big box
     * and almost no surface): draw a ring around it */
    best.marker = size < 26 || Math.sqrt(g.a || 0) / unit < 13;
    best.r = 24 * unit;
    best.unit = unit;
    return best;
  }
  function dist(a, b) {
    var A = GEO.info[a], B = GEO.info[b];
    if (!A || !B) { return 1e9; }
    var dx = A.c[0] - B.c[0], dy = A.c[1] - B.c[1];
    return Math.sqrt(dx * dx + dy * dy);
  }

  /* ---------------------------------------------------------------- wrong answers */
  function shuffle(a, rng) {
    var out = a.slice(), i, j, t;
    for (i = out.length - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); t = out[i]; out[i] = out[j]; out[j] = t; }
    return out;
  }

  /* Can `d` stand next to the right answer `iso` without being right itself or unfair? */
  function allowed(kind, iso, d, set, view) {
    var r = set[iso], o = set[d], i, g;
    if (!o || d === iso || norm(o.name) === norm(r.name)) { return false; }
    if (kind === 'flag') { return sameFlag[iso] !== d; }
    if (kind === 'cap') {
      /* the options are capitals: d's capital must be a real, different city, and not any
       * city that also counts as a capital of the country asked about */
      if (!o.capital || o.unclear) { return false; }
      for (i = 0; i < r.capitals.length; i++) { if (norm(r.capitals[i]) === norm(o.capital)) { return false; } }
      for (i = 0; i < o.capitals.length; i++) { if (norm(o.capitals[i]) === norm(r.capital)) { return false; } }
      return norm(o.capital) !== norm(r.name);
    }
    if (kind === 'capr') {
      /* the options are countries: the city shown must not be a capital of d in any sense */
      for (i = 0; i < o.capitals.length; i++) { if (norm(o.capitals[i]) === norm(r.capital)) { return false; } }
      return true;
    }
    if (kind === 'map') {
      g = GEO.info[iso];
      if (view && view.marker) {
        /* only a ring marks the spot: nothing that touches the country or lies near the ring */
        if (g.nb.indexOf(d) >= 0) { return false; }
        if (GEO.info[d] && dist(iso, d) < view.r * 4.5) { return false; }
        if (GEO.info[d] && inBox(g.c, GEO.info[d].bb, view.r * 1.5) && !GEO.info[d].nomap) { return false; }
      }
      return true;
    }
    return true;
  }
  function inBox(p, bb, pad) { return p[0] >= bb[0] - pad && p[0] <= bb[2] + pad && p[1] >= bb[1] - pad && p[1] <= bb[3] + pad; }

  function distractors(kind, iso, diff, rng, set, regionFilter) {
    var r = set[iso], g = GEO.info[iso], view = kind === 'map' ? mapView(iso) : null;
    var all = [], i, d, picked = [], pools = [], near, mates, p, k;
    for (i = 0; i < order.length; i++) { d = order[i]; if (allowed(kind, iso, d, set, view)) { all.push(d); } }
    near = g ? g.nb.concat(g.near) : [];
    mates = flagMates[iso] || [];
    function isNear(x) { return near.indexOf(x) >= 0; }
    function isMate(x) { return mates.indexOf(x) >= 0; }
    function inAll(x) { return all.indexOf(x) >= 0; }

    if (diff === 'hard') {
      /* closest in every sense first */
      if (kind === 'flag') { pools.push(shuffle(mates.filter(inAll), rng)); }
      pools.push(shuffle(near.filter(inAll).slice(0, 6), rng));
      pools.push(shuffle(all.filter(function (x) { return set[x].region === r.region; }), rng));
    } else if (diff === 'medium') {
      /* same part of the world */
      pools.push(shuffle(all.filter(function (x) { return set[x].region === r.region && set[x].tier <= Math.max(1, r.tier); }), rng));
      pools.push(shuffle(all.filter(function (x) { return set[x].region === r.region; }), rng));
    } else {
      /* clearly different: well-known countries, not neighbours, not look-alike flags,
       * from other parts of the world unless the player limited the game to one region */
      p = all.filter(function (x) { return set[x].tier === 0 && !isNear(x) && !isMate(x) && (regionFilter && regionFilter !== 'world' ? set[x].region === r.region : set[x].region !== r.region); });
      pools.push(shuffle(p, rng));
      pools.push(shuffle(all.filter(function (x) { return set[x].tier <= 1 && !isNear(x) && !isMate(x); }), rng));
    }
    pools.push(shuffle(all, rng));
    for (p = 0; p < pools.length && picked.length < 3; p++) {
      for (k = 0; k < pools[p].length && picked.length < 3; k++) {
        d = pools[p][k];
        if (picked.indexOf(d) >= 0) { continue; }
        if (!compatible(kind, d, picked, set)) { continue; }
        picked.push(d);
      }
    }
    return picked;
  }
  /* wrong answers must also be distinct from each other as shown on screen */
  function compatible(kind, d, picked, set) {
    var i, a = kind === 'cap' ? norm(set[d].capital) : norm(set[d].name), b;
    for (i = 0; i < picked.length; i++) {
      b = kind === 'cap' ? norm(set[picked[i]].capital) : norm(set[picked[i]].name);
      if (a === b) { return false; }
    }
    return true;
  }

  function makeQuestion(kind, iso, diff, rng, set, regionFilter) {
    set = set || live;
    var r = set[iso], wrong = distractors(kind, iso, diff, rng, set, regionFilter), ids = shuffle(wrong.concat([iso]), rng), opts = [], i;
    for (i = 0; i < ids.length; i++) { opts.push(kind === 'cap' ? set[ids[i]].capital : set[ids[i]].name); }
    return { kind: kind, iso: iso, ids: ids, options: opts, correct: ids.indexOf(iso), diff: diff };
  }

  /* ---------------------------------------------------------------- kinds (1.2.0)
   * The five country kinds are built in; modes.js adds the others (cities, sights, regions…) with addKind(kind, spec):
   *   spec.pool(region, set, tierLimit) -> subject ids      spec.make(subject, diff, rng, set, region) -> question
   *   spec.hk(subject) -> history key (what must not repeat)  spec.country(subject) -> ISO shown / used once per round */
  var EXTRA = {};
  function addKind(kind, spec) { EXTRA[kind] = spec; }
  var FAMILY = { flag: 'flag', shape: 'shape', cap: 'cap', capr: 'cap', map: 'map' };
  function countryPool(kind, region, set, tierLimit) {
    var res = [], j, c;
    for (j = 0; j < order.length; j++) {
      c = order[j];
      if (!eligible(kind, c, set)) { continue; }
      if (region !== 'world' && set[c].region !== region) { continue; }
      if (set[c].tier > tierLimit) { continue; }
      res.push(c);
    }
    return res;
  }
  function spec(kind) {
    if (EXTRA[kind]) { return EXTRA[kind]; }
    if (!FAMILY[kind]) { return null; }
    return {
      pool: function (region, set, tierLimit) { return ADM_REGIONS[region] ? [] : countryPool(kind, region, set || live, tierLimit); },
      make: function (iso, diff, rng, set, region) { return makeQuestion(kind, iso, diff, rng, set || live, region); },
      hk: function (iso) { return FAMILY[kind] + ':' + iso; },
      country: function (iso) { return iso; }
    };
  }
  function hkOf(q) { var sp = spec(q.kind); return q.hk || (sp ? sp.hk(q.subject || q.iso) : q.kind + ':' + q.iso); }

  /* ---------------------------------------------------------------- a round */
  /* opts: {type, region, diff, count, rng, weak:{iso:n}, daily:bool, hist: bucket name or null, kinds: override} -> array of questions.
   * Daily rounds use only the bundled ranking, so everybody gets the same ten, and never look at the history.
   * With a history bucket, a round takes subjects nobody has been asked yet (GeoHistory). */
  function makeRound(opts) {
    var rng = opts.rng, set = opts.daily ? base : live, region = opts.region || 'world';
    var kinds = opts.kinds || kindsFor(opts.type, region) || TYPE_KINDS.mix;
    var count = opts.count || 10, diff = opts.diff || 'medium', weak = opts.weak || {};
    var maxTier = diff === 'easy' ? 0 : (diff === 'medium' ? 1 : 2), used = {}, usedIso = {}, out = [], q, kindSeq = [], i, k, kind, pool, subj, tries, sp;
    var hist = !opts.daily && opts.hist && typeof GeoHistory !== 'undefined' ? opts.hist : null, freshOf = {}, planned = {};

    var relaxed = false;          /* a small region ran out of countries: the same country may come twice */
    function poolFor(kd, tierLimit) {
      var s = spec(kd), res = [], j, c, all, fr, iso;
      if (!s) { return res; }
      all = s.pool(region, set, tierLimit, diff) || [];
      if (hist) {
        if (!freshOf[kd + tierLimit]) {
          var keys = [], map = {};
          for (j = 0; j < all.length; j++) { keys.push(s.hk(all[j])); }
          fr = GeoHistory.fresh(hist, keys, planned[kd] || 1);
          for (j = 0; j < fr.length; j++) { map[fr[j]] = 1; }
          freshOf[kd + tierLimit] = map;
        }
      }
      for (j = 0; j < all.length; j++) {
        c = all[j];
        iso = s.country(c);
        if (used[kd + ':' + c] || (iso && usedIso[iso] && !relaxed)) { continue; }
        if (hist && !freshOf[kd + tierLimit][s.hk(c)] && !(iso && weak[iso])) { continue; }
        res.push(c);
      }
      return res;
    }
    function weighted(kd, list) {
      var total = 0, j, w = [], x, s = spec(kd), iso;
      for (j = 0; j < list.length; j++) { iso = s.country(list[j]); w[j] = 1 + 2 * Math.min((iso && weak[iso]) || 0, 3); total += w[j]; }
      x = rng() * total;
      for (j = 0; j < list.length; j++) { x -= w[j]; if (x < 0) { return list[j]; } }
      return list[list.length - 1];
    }
    /* an even spread of question kinds, in random order */
    while (kindSeq.length < count) { kindSeq = kindSeq.concat(shuffle(kinds, rng)); }
    kindSeq = kindSeq.slice(0, count);
    for (i = 0; i < kindSeq.length; i++) { planned[kindSeq[i]] = (planned[kindSeq[i]] || 0) + 1; }

    for (i = 0; i < count; i++) {
      kind = null; pool = [];
      /* try the planned kind, widening the difficulty tier if the region is small; then the other kinds */
      for (k = 0; k < kinds.length && !pool.length; k++) {
        kind = k === 0 ? kindSeq[i] : kinds[(kinds.indexOf(kindSeq[i]) + k) % kinds.length];
        for (tries = maxTier; tries <= 2 && !pool.length; tries++) { pool = poolFor(kind, tries); }
      }
      if (!pool.length && !relaxed && !opts.daily) {
        relaxed = true;
        for (k = 0; k < kinds.length && !pool.length; k++) {
          kind = k === 0 ? kindSeq[i] : kinds[(kinds.indexOf(kindSeq[i]) + k) % kinds.length];
          for (tries = maxTier; tries <= 2 && !pool.length; tries++) { pool = poolFor(kind, tries); }
        }
      }
      if (!pool.length) { break; }
      subj = opts.daily ? pool[Math.floor(rng() * pool.length)] : weighted(kind, pool);
      sp = spec(kind);
      used[kind + ':' + subj] = 1;
      if (sp.country(subj)) { usedIso[sp.country(subj)] = 1; }
      q = sp.make(subj, diff, rng, set, region);
      if (!q) { continue; }
      q.subject = subj;
      q.hk = sp.hk(subj);
      if (opts.daily && FAMILY[kind]) {
        /* same countries for everybody, but show the texts that are current on this TV */
        q.options = [];
        for (k = 0; k < q.ids.length; k++) { q.options.push(kind === 'cap' ? (live[q.ids[k]].capital || base[q.ids[k]].capital) : live[q.ids[k]].name); }
      }
      out.push(q);
    }
    return out;
  }

  /* how many different subjects a setup can ask about (for the setup screen) */
  function poolSize(type, region, diff) {
    var kinds = kindsFor(type, region) || [], seen = {}, n = 0, i, k, s, list, t = 2;
    if (diff === 'easy') { t = 2; }
    for (k = 0; k < kinds.length; k++) {
      s = spec(kinds[k]);
      if (!s) { continue; }
      list = s.pool(region, live, t, diff || 'hard') || [];
      for (i = 0; i < list.length; i++) {
        var key = s.country(list[i]) && FAMILY[kinds[k]] ? s.country(list[i]) : kinds[k] + ':' + list[i];
        if (!seen[key]) { seen[key] = 1; n++; }
      }
    }
    return n;
  }
  /* number of questions (subject × kind) a setup can ask before anything repeats */
  function questionCount(type, region, diff) {
    var kinds = kindsFor(type, region) || [], n = 0, k, s, t = diff === 'easy' ? 0 : (diff === 'medium' ? 1 : 2);
    for (k = 0; k < kinds.length; k++) { s = spec(kinds[k]); if (s) { n += (s.pool(region, live, t, diff || 'hard') || []).length; } }
    return n;
  }

  /* Wrong answers among the countries, for the kinds of modes.js: `forbid(iso)` = may not be offered (it would be right,
   * or unfair). Same rules as the country kinds: hard = neighbours first, medium = same part of the world, easy = well
   * known and far away. */
  function pickOthers(iso, diff, rng, regionFilter, forbid, n) {
    var r = live[iso], g = GEO.info[iso], all = [], i, d, pools = [], picked = [], near = g ? g.nb.concat(g.near) : [], p, k;
    for (i = 0; i < order.length; i++) { d = order[i]; if (d !== iso && !(forbid && forbid(d)) && (!r || norm(live[d].name) !== norm(r.name))) { all.push(d); } }
    function isNear(x) { return near.indexOf(x) >= 0; }
    var reg = r ? r.region : null;
    if (diff === 'hard') {
      pools.push(shuffle(all.filter(function (x) { return near.indexOf(x) >= 0; }).slice(0, 8), rng));
      pools.push(shuffle(all.filter(function (x) { return live[x].region === reg; }), rng));
    } else if (diff === 'medium') {
      pools.push(shuffle(all.filter(function (x) { return live[x].region === reg && live[x].tier <= Math.max(1, r ? r.tier : 1); }), rng));
      pools.push(shuffle(all.filter(function (x) { return live[x].region === reg; }), rng));
    } else {
      pools.push(shuffle(all.filter(function (x) { return live[x].tier === 0 && !isNear(x) && (regionFilter && regionFilter !== 'world' ? live[x].region === reg : live[x].region !== reg); }), rng));
      pools.push(shuffle(all.filter(function (x) { return live[x].tier <= 1 && !isNear(x); }), rng));
    }
    pools.push(shuffle(all, rng));
    for (p = 0; p < pools.length && picked.length < n; p++) {
      for (k = 0; k < pools[p].length && picked.length < n; k++) {
        d = pools[p][k];
        if (picked.indexOf(d) < 0) { picked.push(d); }
      }
    }
    return picked;
  }

  function points(correct, fraction, diff) {
    /* fraction = share of the time still left (0..1); no timer -> 0.5 */
    if (!correct) { return 0; }
    var m = DIFF_MULT[diff] || 1;
    return Math.round((100 + 50 * Math.max(0, Math.min(1, fraction))) * m);
  }

  init();

  return {
    PACK_VERSION: PACK_VERSION, REGIONS: REGIONS, REGION_NAME: REGION_NAME, DIFFS: DIFFS, DIFF_NAME: DIFF_NAME, DIFF_MULT: DIFF_MULT,
    TYPES: TYPES, TYPE_NAME: TYPE_NAME, TYPE_KINDS: TYPE_KINDS, KIND_LABEL: KIND_LABEL, KIND_PROMPT: KIND_PROMPT,
    WINDOW_LABEL: WINDOW_LABEL, MAP_PANEL: MAP_PANEL, SAME_FLAG: SAME_FLAG, NO_SHAPE: NO_SHAPE,
    ADM_REGIONS: ADM_REGIONS, ADM_KINDS: ADM_KINDS, kindsFor: kindsFor, addKind: addKind, spec: spec, hkOf: hkOf, pickOthers: pickOthers,
    questionCount: questionCount, FAMILY: FAMILY,
    init: init, applyPack: applyPack, country: function (iso) { return live[iso] || null; }, baseCountry: function (iso) { return base[iso] || null; },
    all: function () { return order.slice(); }, source: function () { return source; }, packCount: function () { return packCount; },
    eligible: eligible, mapView: mapView, makeQuestion: makeQuestion, makeRound: makeRound, poolSize: poolSize, points: points,
    allowed: allowed, isRu: isRu, isEn: isEn, isText: isText, EN: EN, norm: norm, shuffle: shuffle, flagMates: function (iso) { return (flagMates[iso] || []).slice(); }
  };
})();
