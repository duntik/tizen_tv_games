/* «Гео» 1.2.0 — no-repeat memory. Every question has a history key (hk: 'flag:FR', 'city:paris', 'pin:eiffel'…).
 * A bucket (language / mode / region) remembers which keys were asked and in which order. A round takes its questions
 * from the keys of the current pool that have not been asked yet; when fewer are left than the round needs, the pool
 * starts a new cycle: the asked keys are forgotten except the most recent quarter of the pool, so a question never
 * comes back right after it was asked. Kept in TV.store('seen') (localStorage); no DOM. ES5. */
var GeoHistory = (function () {
  'use strict';
  var KEY = 'seen', MAX_KEYS = 3000;
  var store = null, data = null;

  function load() {
    if (data) { return data; }
    try { data = store ? store.get(KEY, null) : null; } catch (e) { data = null; }
    if (!data || typeof data !== 'object') { data = {}; }
    return data;
  }
  function save() { if (store) { try { store.set(KEY, data); } catch (e) { /* full storage: the memory is best effort */ } } }
  function bucket(name) {
    var d = load(), b = d[name];
    if (!b || typeof b !== 'object' || !b.s) { b = d[name] = { n: 0, s: {} }; }
    return b;
  }

  /* The keys of `pool` (an array of hk) that may be asked now, at least `need` of them if the pool is big enough. */
  function fresh(name, pool, need) {
    var b = bucket(name), out = [], seen = [], i, keep, forget;
    for (i = 0; i < pool.length; i++) { (b.s[pool[i]] ? seen : out).push(pool[i]); }
    if (out.length >= need || !seen.length) { return out; }
    /* a new cycle: forget what was asked, except the most recent quarter of the pool */
    seen.sort(function (x, y) { return b.s[y] - b.s[x]; });
    keep = Math.min(Math.floor(pool.length / 4), Math.max(0, seen.length - (need - out.length)));
    forget = seen.slice(keep);
    for (i = 0; i < forget.length; i++) { delete b.s[forget[i]]; }
    save();
    return out.concat(forget);
  }
  /* the question with key hk was just asked */
  function mark(name, hk) {
    if (!hk) { return; }
    var b = bucket(name), k, list = [], i;
    b.n++;
    b.s[hk] = b.n;
    if (b.n % 50 === 0) {
      for (k in b.s) { if (Object.prototype.hasOwnProperty.call(b.s, k)) { list.push(k); } }
      if (list.length > MAX_KEYS) {
        list.sort(function (x, y) { return b.s[x] - b.s[y]; });
        for (i = 0; i < list.length - MAX_KEYS; i++) { delete b.s[list[i]]; }
      }
    }
    save();
  }
  function seen(name, hk) { return !!bucket(name).s[hk]; }
  function count(name) { var b = bucket(name), n = 0, k; for (k in b.s) { if (Object.prototype.hasOwnProperty.call(b.s, k)) { n++; } } return n; }
  function clear() { data = {}; save(); }

  return {
    /* store: {get(key, fallback), set(key, value)} — TV.store on the TV, a plain object in tests */
    use: function (s) { store = s; data = null; },
    fresh: fresh, mark: mark, seen: seen, count: count, clear: clear,
    name: function (lang, mode, region) { return (lang || 'en') + '/' + (mode || 'quiz') + '/' + (region || 'world'); }
  };
})();
