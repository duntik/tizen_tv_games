/* Content pack «kadr_films» for «Кадр» / Frame, built on the LG TV: a port of kadr/packs/kadr_films.py (the home hub's
 * pack) with the same output (pack version 1: {version, source: "tmdb", built, img_base, attribution, items, stats}),
 * lists, categories, Russian and English titles, fame (vote count), New Year picks, family filters, exclusions and
 * max_items. This product uses the TMDB API but is not endorsed or certified by TMDB.
 *
 * The lists, filters, thresholds and the curated films come from kadr_films.py itself: lg/build.py writes them into
 * kadr_films.data.json next to this file, so the two builders cannot drift apart.
 *
 * NEEDS THE OWNER'S OWN TMDB KEY, read at run time (first found; never logged, never in git or in lg/dist):
 *   env KADR_CONFIG=<file>            a kadr_config.json anywhere (tests)
 *   <service>/kadr_config.json        put there by `lg/build.py kadr --kadr-config FILE` (a private build only)
 *   <data dir>/kadr_config.json       the service's data folder on the TV
 *   lg-service.json {"tmdb": {"api_key": "..."}}
 *   env TMDB_API_KEY / TMDB_READ_TOKEN / TMDB_API_BASE override, as on the home hub.
 * No key -> the build fails with NO_TMDB_KEY, a refused key with BAD_TMDB_KEY (GET /packs last_error; the TV explains).
 *
 * On the TV (additions, same output): the frames found so far are kept in a scratch file, so a build cut short
 * (the TV turned off, the game closed) resumes where it stopped; a build that left films waiting for frames is
 * repeated after 2 h instead of 24 h. Plain ES5, Node core modules only. */
'use strict';
var fs = require('fs');
var path = require('path');

var DATA_FILE = path.join(__dirname, 'kadr_films.data.json');
var D = null;
function data() {
  if (!D) { D = JSON.parse(fs.readFileSync(process.env.KADR_FILMS_DATA || DATA_FILE, 'utf8')); }
  return D;
}

var NAME = 'kadr_films';
var TTL_HOURS = 24;
var MAX_PROBLEMS = 25;
var DESCRIPTION = 'Кадр / Frame: фильмы, сериалы и мультфильмы с кадрами из TMDB, по-русски и по-английски (нужен свой ключ TMDB)';
var DEFAULT_API = 'https://api.themoviedb.org/3';
var DEFAULT_IMG = 'https://image.tmdb.org/t/p/';
var FRAME_RE = /^\/[A-Za-z0-9_.\-]+\.(jpg|jpeg|png)$/;
var SAVE_EVERY = 20;

function KeyMissing(msg) { this.name = 'KeyMissing'; this.message = msg; }
KeyMissing.prototype = Object.create(Error.prototype);
KeyMissing.prototype.constructor = KeyMissing;

/* ------------------------------------------------------------------ text helpers (as in kadr_films.py) */
function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function len(s) { return String(s).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '_').length; }   /* code points, like Python */
function norm(s) {
  s = String(s || '').toLowerCase().replace(/ё/g, 'е');
  s = s.replace(/[«»"'`’“”„!?.,:;()\[\]{}\-–—\/\\#№*&]+/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}
function hasCyr(s) { return /[а-яё]/i.test(String(s || '')); }
function isEn(s) { return !!s && /[A-Za-z]/.test(s) && !hasCyr(s) && len(s) <= 90; }
function startsWith(s, p) { return s.substring(0, p.length) === p; }

/* re.split(r"(?<=[.!?])\s+(?=[A-Z])", text) without a lookbehind (older Node) */
function sentences(text) {
  var parts = [], re = /[.!?](\s+)(?=[A-Z])/g, m, start = 0;
  while ((m = re.exec(text)) !== null) {
    var end = m.index + 1;
    parts.push(text.substring(start, end));
    start = end + m[1].length;
  }
  parts.push(text.substring(start));
  return parts;
}

/* English plot line from a TMDB overview: first sentence(s) up to 170 characters, 40 at least, no word of the title */
function plotLine(overview, title) {
  var text = String(overview || '').replace(/\s+/g, ' ').trim();
  if (!text) { return ''; }
  var parts = sentences(text), line = '';
  for (var i = 0; i < parts.length; i++) {
    if (len(line) + len(parts[i]) + 1 > 170) { break; }
    line = (line + ' ' + parts[i]).trim();
  }
  if (!(len(line) >= 40 && len(line) <= 170)) { return ''; }
  var words = norm(title).split(' ').filter(function (w) { return len(w) >= 4 && w !== 'the' && w !== 'and'; });
  var low = norm(line).split(' ');
  for (var j = 0; j < words.length; j++) {
    var w = words[j], stem = w.substring(0, Math.max(4, w.length - 2));
    for (var k = 0; k < low.length; k++) { if (startsWith(low[k], stem)) { return ''; } }
  }
  return line;
}

function yearOf(r) {
  var d = String(r.release_date || r.first_air_date || '');
  return /^\d{4}/.test(d) ? parseInt(d.substring(0, 4), 10) : null;
}
function titleOf(r) { return String(r.title || r.name || '').trim(); }
function originalOf(r) { return String(r.original_title || r.original_name || '').trim(); }
function toInt(x) { var n = Number(x) || 0; return n < 0 ? Math.ceil(n) : Math.floor(n); }

/* ------------------------------------------------------------------ config */
function readJson(file) {
  var cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!cfg || typeof cfg !== 'object' || cfg instanceof Array) {
    throw new KeyMissing('NO_TMDB_KEY: kadr_config.json должен быть объектом {"api_key": "…"}');
  }
  return cfg;
}
function exists(f) { try { return fs.statSync(f).isFile(); } catch (e) { return false; } }

function loadConfig(ctx) {
  var env = ctx.env || process.env, cfg = {}, k;
  var tm = ctx.serviceConfig && ctx.serviceConfig.tmdb;
  if (tm && typeof tm === 'object') { for (k in tm) { if (own(tm, k)) { cfg[k] = tm[k]; } } }
  var files = [];
  if (env.KADR_CONFIG) { files.push(env.KADR_CONFIG); }
  else {
    if (ctx.serviceDir) { files.push(path.join(ctx.serviceDir, 'kadr_config.json')); }
    if (ctx.dataDir) { files.push(path.join(ctx.dataDir, 'kadr_config.json'), path.join(ctx.dataDir, '..', 'kadr_config.json')); }
  }
  for (var i = 0; i < files.length; i++) {
    if (exists(files[i])) {
      var f;
      try { f = readJson(files[i]); }
      catch (e) { if (e instanceof KeyMissing) { throw e; } throw new KeyMissing('NO_TMDB_KEY: kadr_config.json не читается: ' + (e.name || 'Error')); }
      for (k in f) { if (own(f, k)) { cfg[k] = f[k]; } }
      break;
    }
  }
  var key = String(env.TMDB_API_KEY || cfg.api_key || '').trim();
  var token = String(env.TMDB_READ_TOKEN || cfg.read_token || '').trim();
  if (startsWith(key, 'eyJ') && !token) { token = key; key = ''; }          /* the long v4 token pasted as api_key */
  if (!key && !token) {
    throw new KeyMissing('NO_TMDB_KEY: нет ключа TMDB — соберите «Кадр» для LG со своим ключом ' +
                         '(lg/tools/build_kadr_private.sh kadr_config.json) и установите этот .ipk');
  }
  var ex = {};
  (cfg.exclude_ids || []).forEach(function (x) { ex[String(x)] = true; });
  return {
    key: key, token: token,
    api: String(env.TMDB_API_BASE || cfg.api_base || DEFAULT_API).replace(/\/+$/, ''),
    budget: cfg.time_budget_s !== undefined ? Number(cfg.time_budget_s) : 720,
    maxItems: cfg.max_items !== undefined ? parseInt(cfg.max_items, 10) : 800,
    exclude: ex,
    refreshDays: cfg.refresh_days !== undefined ? parseInt(cfg.refresh_days, 10) : 60
  };
}

/* api(ctx, cfg)(path, params, cb(err, data)): a 401 becomes BAD_TMDB_KEY */
function makeApi(ctx, cfg) {
  return function (p, params, cb) {
    var q = {}, k;
    for (k in params) { if (own(params, k) && params[k] !== null && params[k] !== undefined) { q[k] = params[k]; } }
    var headers = {};
    if (cfg.token) { headers.Authorization = 'Bearer ' + cfg.token; } else { q.api_key = cfg.key; }
    ctx.getJson(cfg.api + p, q, headers, function (err, res) {
      if (err && /HTTP 401/.test(String(err.message))) {
        cb(new KeyMissing('BAD_TMDB_KEY: TMDB не принял ключ (HTTP 401) — проверьте api_key в kadr_config.json и пересоберите .ipk'));
        return;
      }
      cb(err || null, res);
    });
  };
}

/* sequential loop that stays flat when fn answers synchronously; next(err) stops it */
function each(list, fn, done) {
  var i = 0, sync = false, again = false, finished = false;
  function next(err) {
    if (finished) { return; }
    if (err) { finished = true; done(err); return; }
    if (sync) { again = true; return; }
    loop();
  }
  function loop() {
    for (;;) {
      if (i >= list.length) { finished = true; done(null); return; }
      var idx = i++;
      sync = true; again = false;
      fn(list[idx], idx, next);
      sync = false;
      if (!again) { return; }
    }
  }
  loop();
}

/* ------------------------------------------------------------------ candidates */
function Cands() { this.map = {}; this.order = []; }
Cands.prototype.get = function (k) { return own(this.map, k) ? this.map[k] : null; };
Cands.prototype.put = function (k, c) { this.map[k] = c; this.order.push(k); };
Cands.prototype.values = function () { var self = this; return this.order.map(function (k) { return self.map[k]; }); };

function addCandidate(cands, kind, r, cat, seed, lang) {
  lang = lang || 'ru';
  var key = (kind === 'movie' ? 'm' : 't') + String(r.id);
  var c = cands.get(key), i;
  if (c === null) {
    c = { id: key, k: kind, tmdb: r.id, t: lang === 'ru' ? titleOf(r) : '', o: originalOf(r), y: yearOf(r), v: toInt(r.vote_count),
          cats: [], backdrop: r.backdrop_path || null, adult: !!r.adult, seed: false, alt: [], d: '', te: '', ae: [], de: '', ov: '',
          seed_en: false };
    cands.put(key, c);
  }
  if (lang === 'ru' && !c.t) { c.t = titleOf(r); }
  if (lang === 'en') {
    if (!c.te && isEn(titleOf(r))) { c.te = titleOf(r); }
    if (!c.ov) { c.ov = String(r.overview || '').trim(); }
  }
  if (cat && c.cats.indexOf(cat) < 0) { c.cats.push(cat); }
  if (seed && lang === 'en') {
    c.seed_en = true;
    for (i = 0; i < seed.cats.length; i++) { if (c.cats.indexOf(seed.cats[i]) < 0) { c.cats.push(seed.cats[i]); } }
    c.de = seed.d || c.de;
    if (c.te && c.te !== seed.t && c.ae.indexOf(c.te) < 0) { c.ae.push(c.te); }
    c.te = seed.t;
    var ae = seed.alt || [];
    for (i = 0; i < ae.length; i++) { if (ae[i] && c.ae.indexOf(ae[i]) < 0) { c.ae.push(ae[i]); } }
  } else if (seed) {
    c.seed = true;
    for (i = 0; i < seed.cats.length; i++) { if (c.cats.indexOf(seed.cats[i]) < 0) { c.cats.push(seed.cats[i]); } }
    c.d = seed.d || c.d;
    var alt = [seed.t].concat(seed.alt || []).concat(seed.o ? [seed.o] : []);
    for (i = 0; i < alt.length; i++) { if (alt[i] && c.alt.indexOf(alt[i]) < 0) { c.alt.push(alt[i]); } }
  }
  return c;
}

/* text-free 16:9 backdrops, best rated first, at most 6 */
function pickFrames(doc, fallback) {
  var out = [], list = (doc && doc.backdrops) || [];
  for (var i = 0; i < list.length; i++) {
    var b = list[i], p = String(b.file_path || ''), lang = b.iso_639_1;
    if (!(lang === null || lang === undefined || lang === '' || lang === 'xx') || !FRAME_RE.test(p)) { continue; }
    var w = b.width || 0, h = b.height || 0;
    if (w < 780 || !h || !(w / h >= 1.6 && w / h <= 1.9)) { continue; }
    out.push([-(b.vote_average || 0), -(b.vote_count || 0), p]);
  }
  out.sort(function (a, b2) {
    for (var j = 0; j < 3; j++) { if (a[j] < b2[j]) { return -1; } if (a[j] > b2[j]) { return 1; } }
    return 0;
  });
  var paths = out.slice(0, 6).map(function (x) { return x[2]; });
  if (!paths.length && fallback) { paths = [fallback]; }
  return paths;
}

/* seed score (exact title, closest year, votes), compared like a Python tuple */
function better(a, b) {
  for (var i = 0; i < a.length; i++) { if (a[i] !== b[i]) { return a[i] > b[i]; } }
  return false;
}
function bestHit(res, t, y, k2, best) {
  var list = (res && res.results) || [];
  for (var i = 0; i < list.length; i++) {
    var r = list[i], ry = yearOf(r);
    if (ry === null || Math.abs(ry - y) > 1) { continue; }
    var score = [norm(titleOf(r)) === norm(t) ? 1 : 0, -Math.abs(ry - y), r.vote_count || 0];
    if (best === null || better(score, best.score)) { best = { score: score, r: r, k: k2 }; }
  }
  return best;
}

function pad2(n) { return (n < 10 ? '0' : '') + n; }
function localDate() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

/* ------------------------------------------------------------------ build */
function build(ctx, cb) {
  var cfg;
  try { cfg = loadConfig(ctx); data(); } catch (e) { cb(e); return; }
  var api = makeApi(ctx, cfg), DD = data();
  var started = Date.now() / 1000, today = Math.floor(Date.now() / 86400000);
  var imgBase = DEFAULT_IMG, kw = [], cands = new Cands();
  var found = 0, foundEn = 0, nSearch = DD.seeds.length + DD.seeds_en.length, doneSearch = 0;
  function fatal(err) { return err instanceof KeyMissing; }

  api('/configuration', {}, function (err, conf) {
    if (err) { cb(err); return; }
    imgBase = ((conf || {}).images || {}).secure_base_url || DEFAULT_IMG;
    each(DD.newyear_keywords, function (q, i, next) {
      api('/search/keyword', { query: q, page: 1 }, function (err2, res) {
        if (err2) { next(err2); return; }
        ((res || {}).results || []).forEach(function (r) { if (String(r.name || '').trim().toLowerCase() === q) { kw.push(String(r.id)); } });
        next();
      });
    }, function (err3) {
      if (err3) { cb(err3); return; }
      ctx.log('New Year keywords: ' + (kw.join(',') || 'none'));
      lists();
    });
  });

  function lists() {
    each(DD.lists, function (L, li, nextList) {
      ctx.progress({ step: 'lists', done: li, total: DD.lists.length });
      var cat = L[0], kind = L[1], params = L[2], pages = L[3], p = {}, k;
      for (k in params) { if (own(params, k)) { p[k] = params[k]; } }
      if (String(p.with_keywords || '').indexOf('{kw}') >= 0) {
        if (!kw.length) { nextList(); return; }
        p.with_keywords = kw.join('|');
      }
      var langs = p.with_original_language === 'ru' ? ['ru'] : ['ru', 'en'];
      var pageNos = [];
      for (var n = 1; n <= pages; n++) { pageNos.push(n); }
      var stop = { now: false };
      each(pageNos, function (page, pi, nextPage) {
        if (stop.now) { nextPage(); return; }
        var total = 1, failed = false;
        each(langs, function (lang, lgi, nextLang) {
          if (failed) { nextLang(); return; }
          var q = { language: lang === 'ru' ? 'ru-RU' : 'en-US', sort_by: 'vote_count.desc', include_adult: 'false', page: page };
          for (var k2 in p) { if (own(p, k2)) { q[k2] = p[k2]; } }
          api('/discover/' + kind, q, function (err, res) {
            if (err) {
              if (fatal(err)) { nextLang(err); return; }
              ctx.log('list ' + cat + '/' + kind + ' page ' + page + ' (' + lang + ') failed: ' + err.message);
              failed = true; nextLang(); return;
            }
            ((res || {}).results || []).forEach(function (r) { addCandidate(cands, kind, r, cat, null, lang); });
            total = Math.max(total, toInt((res || {}).total_pages || 1));
            nextLang();
          });
        }, function (err4) {
          if (err4) { nextPage(err4); return; }
          if (failed || page >= total) { stop.now = true; }
          nextPage();
        });
      }, nextList);
    }, function (err5) {
      if (err5) { cb(err5); return; }
      ctx.log(cands.order.length + ' candidates from ' + DD.lists.length + ' lists');
      seedsRu();
    });
  }

  function search(k2, q, lang, cb2) {
    api('/search/' + k2, { query: q, language: lang, page: 1, include_adult: 'false' }, function (err, res) {
      if (err && !fatal(err)) { ctx.log('search failed for ' + q + ': ' + err.message); cb2(null, null); return; }
      cb2(err, res);
    });
  }

  function seedsRu() {
    each(DD.seeds, function (s, si, next) {
      ctx.progress({ step: 'search', done: doneSearch++, total: nSearch });
      var seed = { t: s[0], y: s[1], k: s[2], cats: s[3], d: s[4], o: s[5], alt: s[6] }, best = null;
      var other = seed.k === 'movie' ? 'tv' : 'movie';
      /* the curated kind first, then the original title, then the other kind */
      each([[seed.k, seed.t], [seed.k, seed.o], [other, seed.t]], function (tr, ti, nextTry) {
        if (best !== null || !tr[1]) { nextTry(); return; }
        search(tr[0], tr[1], 'ru-RU', function (err, res) {
          if (err) { nextTry(err); return; }
          if (res) { best = bestHit(res, seed.t, seed.y, tr[0], best); }
          nextTry();
        });
      }, function (err2) {
        if (err2) { next(err2); return; }
        if (best === null) { ctx.log('seed not found on TMDB: ' + seed.t + ' (' + seed.y + ')'); next(); return; }
        found++;
        addCandidate(cands, best.k, best.r, null, seed);
        next();
      });
    }, function (err3) {
      if (err3) { cb(err3); return; }
      ctx.log(found + ' of ' + DD.seeds.length + ' curated films found');
      seedsEn();
    });
  }

  function seedsEn() {
    /* the curated English films: matched on the English lists first (no request), else searched in en-US */
    var byEn = {};
    cands.values().forEach(function (c) {
      if (c.te && c.y) {
        var k = c.k + '\u0000' + norm(c.te);
        (byEn[k] = byEn[k] || []).push(c);
      }
    });
    each(DD.seeds_en, function (s, si, next) {
      ctx.progress({ step: 'search', done: doneSearch++, total: nSearch });
      var seed = { t: s[0], y: s[1], k: s[2], cats: s[3], d: s[4], alt: s[5] }, hit = null, best = null;
      var same = byEn[seed.k + '\u0000' + norm(seed.t)] || [];
      for (var i = 0; i < same.length; i++) { if (Math.abs(same[i].y - seed.y) <= 1) { hit = same[i]; } }
      if (hit !== null) {
        foundEn++;
        addCandidate(cands, seed.k, { id: hit.tmdb, title: hit.te }, null, seed, 'en');
        next();
        return;
      }
      var other = seed.k === 'movie' ? 'tv' : 'movie';
      each([[seed.k, seed.t], [other, seed.t]], function (tr, ti, nextTry) {
        if (best !== null) { nextTry(); return; }
        search(tr[0], tr[1], 'en-US', function (err, res) {
          if (err) { nextTry(err); return; }
          if (res) { best = bestHit(res, seed.t, seed.y, tr[0], best); }
          nextTry();
        });
      }, function (err2) {
        if (err2) { next(err2); return; }
        if (best === null) { ctx.log('English seed not found on TMDB: ' + seed.t + ' (' + seed.y + ')'); next(); return; }
        foundEn++;
        addCandidate(cands, best.k, best.r, null, seed, 'en');
        next();
      });
    }, function (err3) {
      if (err3) { cb(err3); return; }
      ctx.log(foundEn + ' of ' + DD.seeds_en.length + ' curated English films found');
      frames(select());
    });
  }

  function select() {
    var items = [];
    cands.values().forEach(function (c) {
      if (!hasCyr(c.t)) { c.t = ''; }
      if (c.adult || !c.y || !(c.t || c.te) || own(cfg.exclude, String(c.tmdb)) || own(cfg.exclude, c.id)) { return; }
      if (!c.seed && !c.seed_en) {
        if (!c.backdrop) { return; }
        var need = 100;
        if (c.cats.length) {
          need = Infinity;
          c.cats.forEach(function (x) { need = Math.min(need, own(DD.min_votes, x) ? DD.min_votes[x] : 100); });
        }
        if (c.v < need) { return; }
      }
      items.push(c);
    });
    /* stable sort: curated first, then by fame */
    var idx = items.map(function (c, i) { return [c.seed || c.seed_en ? 0 : 1, -c.v, i, c]; });
    idx.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; });
    return idx.map(function (x) { return x[3]; }).slice(0, Math.max(0, cfg.maxItems));
  }

  function frames(items) {
    var prev = {}, pv = ctx.previous;
    if (pv && typeof pv === 'object' && !(pv instanceof Array)) {
      (pv.items || []).forEach(function (it) { if (it && typeof it === 'object' && it.id) { prev[it.id] = it; } });
    }
    /* TV addition: frames found by a build that did not finish */
    var scratch = ctx.loadScratch ? ctx.loadScratch() : null;
    if (!scratch || typeof scratch.frames !== 'object' || !scratch.frames) { scratch = { frames: {} }; }
    var unsaved = 0;
    function fresh(o) { return o && o.img && o.img.length && o.ix && today - toInt(o.ix) < cfg.refreshDays; }
    var deadline = started + cfg.budget, fetched = 0, reused = 0;
    each(items, function (c, i, next) {
      ctx.progress({ step: 'frames', done: i, total: items.length });
      var old = own(prev, c.id) ? prev[c.id] : null;
      if (!fresh(old) && fresh(scratch.frames[c.id])) { old = scratch.frames[c.id]; }
      if (fresh(old)) { c.img = old.img; c.ix = old.ix; reused++; next(); return; }
      if (Date.now() / 1000 < deadline) {
        api('/' + c.k + '/' + c.tmdb + '/images', { include_image_language: 'null' }, function (err, doc) {
          if (err) {
            if (fatal(err)) { next(err); return; }
            ctx.log('frames failed for ' + c.id + ': ' + err.message);
            doc = null;
          }
          c.img = pickFrames(doc, c.backdrop || ((old || {}).img || [null])[0]);
          if (doc !== null && doc !== undefined) {
            c.ix = today;
            scratch.frames[c.id] = { img: c.img, ix: today };
            if (++unsaved >= SAVE_EVERY && ctx.saveScratch) { unsaved = 0; ctx.saveScratch(scratch); }
          }
          fetched++;
          next();
        });
        return;
      }
      c.img = ((old || {}).img && old.img.length) ? old.img : (c.backdrop ? [c.backdrop] : []);
      next();
    }, function (err) {
      if (err) { if (unsaved && ctx.saveScratch) { ctx.saveScratch(scratch); } cb(err); return; }
      ctx.log('frames: ' + fetched + ' fetched, ' + reused + ' reused, ' + (items.length - fetched - reused) + ' waiting for the next build');
      if (ctx.dropScratch) { ctx.dropScratch(); }
      cb(null, output(items, fetched, reused));
    });
  }

  function output(items, fetched, reused) {
    var out = [];
    items.forEach(function (c) {
      var alt = [];
      [c.o].concat(c.alt).forEach(function (a) { if (a && a !== c.t && alt.indexOf(a) < 0 && len(a) <= 90) { alt.push(a); } });
      var it = { id: c.id, k: c.k, t: c.t, o: c.o !== c.t ? c.o : '', alt: c.t ? alt : [], y: c.y, v: c.v,
                 cats: DD.cats.filter(function (x) { return c.cats.indexOf(x) >= 0; }), img: c.img || [] };
      if (c.ix) { it.ix = c.ix; }
      if (c.d && c.t) { it.d = c.d; }
      if (c.te) {
        var ae = [];
        c.ae.concat(isEn(c.o) ? [c.o] : []).forEach(function (a) { if (a && a !== c.te && ae.indexOf(a) < 0 && len(a) <= 90) { ae.push(a); } });
        it.te = c.te;
        it.ae = ae;
        var de = c.de || plotLine(c.ov, c.te);
        if (de) { it.de = de; }
      }
      if (it.cats.length) { out.push(it); }
    });
    var counts = {}, nRu = 0, nEn = 0, nDe = 0;
    out.forEach(function (it) {
      it.cats.forEach(function (x) { counts[x] = (counts[x] || 0) + 1; });
      if (it.t) { nRu++; }
      if (it.te) { nEn++; }
      if (it.de) { nDe++; }
    });
    ctx.log(out.length + ' items (' + nRu + ' with a Russian title, ' + nEn + ' with an English title, ' + nDe + ' English plot lines): ' +
            DD.cats.map(function (k) { return k + ' ' + (counts[k] || 0); }).join(', '));
    return { version: 1, source: 'tmdb', built: localDate(), img_base: imgBase, attribution: DD.attribution, items: out,
             stats: { items: out.length, cats: counts, frames_fetched: fetched, frames_reused: reused, seeds_found: found,
                      seeds: DD.seeds.length, seeds_en_found: foundEn, seeds_en: DD.seeds_en.length, ru_items: nRu, en_items: nEn,
                      en_plots: nDe } };
  }
}

/* ------------------------------------------------------------------ validate (as in kadr_films.py) */
function validate(d) {
  var problems = [];
  if (!d || typeof d !== 'object' || d.version !== 1 || !(d.items instanceof Array)) { return ['wrong shape or version']; }
  var cats = data().cats, items = d.items;
  if (items.length < 50) { problems.push('too few items: ' + items.length); }
  if (!/^https?:\/\//.test(d.img_base || '')) { problems.push('img_base is not a URL'); }
  var ids = {}, names = {}, withFrames = 0;
  items.forEach(function (it) {
    var label = it.id + ' ' + it.t;
    if (own(ids, it.id)) { problems.push('duplicate id: ' + label); }
    ids[it.id] = true;
    var t = it.t || '', te = it.te || '';
    if (t && !hasCyr(t)) { problems.push('no Russian title: ' + label); }
    if (!t && !te) { problems.push('no title: ' + label); }
    if (te && !isEn(te)) { problems.push('bad English title: ' + label); }
    if (own(it, 'ae') && !(it.ae instanceof Array)) { problems.push('bad English answers: ' + label); }
    var y = it.y;
    if (typeof y !== 'number' || y % 1 !== 0 || y < 1895 || y > 2100) { problems.push('bad year: ' + label); }
    if (!it.cats || !it.cats.length || it.cats.some(function (x) { return cats.indexOf(x) < 0; })) { problems.push('bad categories: ' + label); }
    var img = it.img;
    if (!(img instanceof Array) || img.some(function (p) { return !FRAME_RE.test(p || ''); })) { problems.push('bad frame paths: ' + label); }
    else if (img.length) { withFrames++; }
    var key = (t ? norm(t) : 'en:' + norm(te)) + '\u0000' + y;
    if (own(names, key)) { problems.push('same title and year twice: ' + names[key] + ' / ' + label); }
    names[key] = label;
  });
  if (items.length && withFrames < items.length * 0.8) { problems.push('only ' + withFrames + ' of ' + items.length + ' items have frames'); }
  return problems;
}

/* runner hooks: films still waiting for frames -> build again after 2 h */
function meta(d) {
  var waiting = 0;
  ((d && d.items) || []).forEach(function (it) { if (!it.ix) { waiting++; } });
  return { waiting: waiting };
}
function ttlHours(m) { return m && m.waiting > 0 ? 2 : TTL_HOURS; }

module.exports = { NAME: NAME, TTL_HOURS: TTL_HOURS, MAX_PROBLEMS: MAX_PROBLEMS, DESCRIPTION: DESCRIPTION, build: build,
                   validate: validate, meta: meta, ttlHours: ttlHours, KeyMissing: KeyMissing,
                   _t: { norm: norm, isEn: isEn, hasCyr: hasCyr, plotLine: plotLine, pickFrames: pickFrames } };
