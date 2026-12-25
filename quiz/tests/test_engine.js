// «Квиз» 0.3 — the game logic without a browser: data checks (sane), plans, scoring of every round type,
// fuzzy matching, stakes, picture URLs. Run: node tests/test_engine.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = path.join(__dirname, '..', 'src');
let n = 0, bad = 0;
function check(c, label, extra) { n++; if (!c) { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } else { console.log('  ok    ' + label); } }

// a tiny TV stub: what core.js needs
const store = {};
let seed = 1;
const ctx = {
  console,
  TV: {
    store: { get: (k, d) => (k in store ? JSON.parse(store[k]) : d), set: (k, v) => { store[k] = JSON.stringify(v); return true; }, remove: (k) => { delete store[k]; } },
    shuffle: (a, r) => { const o = a.slice(); r = r || Math.random; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; },
    rng: (s) => { let t = typeof s === 'number' ? s : String(s).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7); return () => { t |= 0; t = t + 0x6D2B79F5 | 0; let x = Math.imul(t ^ t >>> 15, 1 | t); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
  },
  Party: { pack: (name, fb, cb) => cb(fb, 'bundled') },
  Date
};
vm.createContext(ctx);
for (const f of ['questions.js', 'extra.js', 'images.js', 'core.js']) {
  vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8').replace(/^var (QUIZ_\w+|Quiz) =/m, 'this.$1 ='), ctx, { filename: f });
}
const Q = ctx.Quiz;
Q.loadCfg();
let loaded = false;
Q.loadData(() => { loaded = true; });

console.log('[1] data');
check(loaded, 'loadData calls back once both packs (bundled) are in');
check(Q.pool.choice.length >= 900 && Q.pool.number.length >= 40, 'choice ' + Q.pool.choice.length + ', number ' + Q.pool.number.length);
const sizes = {}; for (const t of Q.TYPES) sizes[t] = Q.pool[t].length;
check(sizes.image >= 130 && sizes.tf >= 120 && sizes.order >= 60 && sizes.odd >= 40 && sizes.clues >= 40 && sizes.multi >= 40 && sizes.letters >= 40, 'every round type has content', sizes);
const tech = Q.pool.choice.filter(q => q.category === 'tech').length;
check(tech >= 170, 'technology: ' + tech + ' choice questions');
const ids = {}; let dupId = 0; for (const t of Q.TYPES) for (const q of Q.pool[t]) { if (ids[q.id]) dupId++; ids[q.id] = 1; }
check(dupId === 0, 'no duplicate ids across all pools');
const texts = {}; let dupText = 0; for (const q of Q.pool.choice) { if (texts[q.text + '|' + q.options[q.correct]]) dupText++; texts[q.text + '|' + q.options[q.correct]] = 1; }
check(dupText === 0, 'no duplicate question + answer pairs');
check(Q.sane({ id: 'x', type: 'image', text: 'Что?', options: ['a', 'b', 'c', 'd'], correct: 0, image: { kind: 'svg', svg: '<svg onload="x()"></svg>' } }) === null, 'sane(): an SVG with an event handler is refused');
check(Q.sane({ id: 'x', type: 'image', text: 'Что?', options: ['a', 'b', 'c', 'd'], correct: 0, image: { kind: 'photo', file: '../a.jpg', licence: 'CC0' } }) === null, 'sane(): a photo with a path is refused');
check(Q.sane({ id: 'x', type: 'image', text: 'Что?', options: ['a', 'b', 'c', 'd'], correct: 0, image: { kind: 'flag', src: 'http://evil/x.svg' } }) === null, 'sane(): a flag outside img/ is refused');
check(Q.saneExtra('multi', { id: 'm', text: 't', options: ['1', '2', '3', '4', '5', '6'], correct: [0] }) === null, 'saneExtra(): multi needs 2..4 right answers');
check(Q.saneExtra('letters', { id: 'l', text: 't', answer: 'два слова' }) === null, 'saneExtra(): letters needs one word');
check(Q.saneExtra('tf', { id: 't', text: 't', truth: 'yes' }) === null, 'saneExtra(): truth must be boolean');

console.log('[2] plans');
const cls = Q.plan(8, 'classic');
check(cls.join(',') === 'choice,choice,number,choice,choice,buzzer,choice,stake', 'classic plan of 8 (0.2)', cls);
check(Q.plan(8, 'off').every(k => k === 'choice'), '«только вопросы»: no special rounds');
check(Q.plan(8, true).join() === cls.join() && Q.plan(8, false).every(k => k === 'choice'), 'old boolean setting still understood');
let allKinds = {}, repeats = 0;
for (let s = 0; s < 200; s++) {
  const p = Q.plan(12, 'mix', ctx.TV.rng(s));
  if (p[0] !== 'choice' || p[11] !== 'stake') repeats += 100;
  for (let i = 1; i < p.length; i++) { if (p[i] === p[i - 1] && p[i] !== 'choice') repeats++; allKinds[p[i]] = 1; }
}
check(repeats === 0, 'mix: starts with a question, ends with «Ставка», never the same special twice in a row');
check(Q.MIX_KINDS.every(k => allKinds[k]), 'mix: every kind appears', Object.keys(allKinds));
const p18 = Q.plan(18, 'mix', ctx.TV.rng(3));
check(p18.filter(k => k !== 'choice').length === 12, 'mix of 18: 11 specials + «Ставка»', p18);
check(Q.plan(12, 'mix', ctx.TV.rng(1), k => k !== 'duel' && k !== 'image').every(k => k !== 'duel' && k !== 'image'), 'mix: unavailable kinds are left out');

console.log('[3] scoring');
check(Q.stakeCap(0) === 300 && Q.stakeCap(120) === 300 && Q.stakeCap(1240) === 1240, 'stake cap = max(score, 300)');
check(Q.tfPoints(0, 10) === 80 && Q.tfPoints(10000, 10) === 50 && Q.tfPoints(5000, 10) === 65, 'tf: 50 + up to 30 for speed');
check(Q.orderPoints(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd']).points === 200, 'order: all four = 200');
check(Q.orderPoints(['a', 'c', 'b', 'd'], ['a', 'b', 'c', 'd']).points === 80, 'order: two in place = 80');
check(Q.orderPoints(null, ['a', 'b', 'c', 'd']).points === 0, 'order: no answer = 0');
check(Q.clueStage(0) === 0 && Q.clueStage(9500) === 1 && Q.clueStage(19000) === 2 && Q.clueStage(60000) === 2, 'clues: stage by time (9 s each)');
let m = Q.multiPoints([0, 2], [0, 2]); check(m.points === 140 && m.exact, 'multi: exact 2 of 2 = 2 × 40 + 60');
m = Q.multiPoints([0, 1], [0, 2]); check(m.points === 10 && !m.exact, 'multi: one right, one wrong = 10');
m = Q.multiPoints([1, 3, 4], [0, 2]); check(m.points === 0, 'multi: never below zero');
m = Q.multiPoints([0, 2, 5], [0, 2, 5, 3]); check(m.points === 120, 'multi: 3 of 4 right, no wrong = 120 (no bonus)');
check(Q.letterSteps('Байкал') === 3 && Q.letterSteps('Кай') === 1, 'letters: about 60% of the letters may open, never all');
check(Q.letterPoints(0, 3) === 200 && Q.letterPoints(3, 3) === 50 && Q.letterPoints(1, 3) === 150, 'letters: 200 … 50 by letters opened');
const pts = Q.points(0, 20, 1); check(pts.total === 150, 'question: 100 + 50 speed at once');

console.log('[4] fuzzy matching («Буквы»)');
const F = (g, a, alts) => Q.fuzzy(g, a, alts);
check(F('байкал', 'Байкал') && F('  БАЙКАЛ ', 'Байкал'), 'case and spaces');
check(F('Пётр', 'Пётр') && F('петр', 'Пётр'), 'ё = е');
check(F('Байкол', 'Байкал'), 'one typo in a 6-letter word');
check(!F('Бойкол', 'Байкал'), 'two typos in a 6-letter word are too many');
check(F('Квадракоптр', 'Квадрокоптер'), 'two typos in a 12-letter word');
check(!F('Кот', 'Кай') && F('Кай', 'Кай'), 'short words: exact only');
check(F('Джомолунгма', 'Эверест', ['Джомолунгма']), 'alternatives are accepted');
check(F('шерлок холмс', 'Холмс', ['Шерлок Холмс']) && F('Шерлок-Холмс', 'Холмс', ['Шерлок Холмс']), 'punctuation and spaces in alternatives');
check(!F('', 'Байкал'), 'an empty answer is wrong');

console.log('[5] prepare');
const r = ctx.TV.rng(5);
const ord = Q.prepare(Q.pool.order[0], r);
check(ord.items.length === 4 && ord.order.join('') === 'abcd' && ord.shown.join('') !== '0123', 'order: ids a–d in the right order, never shown already sorted');
const mu = Q.prepare(Q.pool.multi[0], r);
check(mu.opts.length === 6 && mu.right.length === Q.pool.multi[0].correct.length && mu.right.every(i => Q.pool.multi[0].correct.indexOf(Q.pool.multi[0].options.indexOf(mu.opts[i])) >= 0), 'multi: shuffled, right indexes follow');
const im = Q.prepare(Q.pool.image.find(q => q.image.kind === 'flag'), r);
check(['pixel', 'zoom', 'none'].indexOf(im.fx) >= 0 && im.fxAt[0] >= 30 && im.fxAt[0] <= 70, 'image: an effect and a zoom point near the middle');
const cl = Q.prepare(Q.pool.clues[0], r);
check(cl.clues.length === 3 && cl.opts[cl.right] === Q.pool.clues[0].options[Q.pool.clues[0].correct], 'clues: three clues, right option kept');
check(JSON.parse(JSON.stringify(ord)).items[0].id === 'a', 'prepared questions are plain JSON (stored with the game)');

console.log('[6] pictures');
Q.cfg.imgq = 'hi';
const ph = { kind: 'photo', file: 'Tour Eiffel (Paris) 1.jpg', licence: 'CC BY-SA 4.0', author: 'Иван' };
check(Q.imgUrl(ph) === 'https://commons.wikimedia.org/wiki/Special:FilePath/Tour_Eiffel_(Paris)_1.jpg?width=1280', 'photo URL: Special:FilePath, width 1280', Q.imgUrl(ph));
Q.cfg.imgq = 'eco';
check(/width=640$/.test(Q.imgUrl(ph)), '«экономное качество»: width 640');
check(Q.credit(ph) === 'Фото: Иван, CC BY-SA 4.0, Wikimedia Commons', 'attribution line', Q.credit(ph));
check(Q.credit({ kind: 'photo', file: 'a.jpg', licence: 'общественное достояние', author: '' }) === 'Фото: общественное достояние, Wikimedia Commons', 'attribution without an author (public domain)');
check(Q.imgUrl({ kind: 'flag', src: 'img/flags/fr.svg' }) === 'img/flags/fr.svg' && Q.credit({ kind: 'flag' }) === '', 'flags: local file, no photo credit');

console.log('[7] settings migration');
store['tv.quiz.cfg'] = undefined; delete store['tv.quiz.cfg'];
ctx.TV.store.set('cfg', { specials: false }); Q.loadCfg(); check(Q.cfg.rounds === 'off', '0.2 «Особые раунды: выключены» -> «только вопросы»');
ctx.TV.store.set('cfg', { specials: true }); Q.loadCfg(); check(Q.cfg.rounds === 'classic', '0.2 «включены» -> «классика»');
ctx.TV.store.set('cfg', {}); Q.loadCfg(); check(Q.cfg.rounds === 'mix' && Q.cfg.buzzSecs === 20 && Q.cfg.imgq === 'hi', 'new defaults: микс раундов, 20 s, high quality');
ctx.TV.store.set('cfg', { buzzSecs: 7 }); Q.loadCfg(); check(Q.cfg.buzzSecs === 20, 'an invalid buzzer time falls back to 20');

// ------------------------------------------------------------------ English (TV.lang = 'en')
{
  const PACK = { version: 1, items: [{ id: 'cap:Q142', type: 'choice', text: 'Столица Франции?', options: ['Париж', 'Лион', 'Ницца', 'Лилль'], correct: 0, category: 'geo', difficulty: 1 }],
    items_en: [{ id: 'cap:Q142', type: 'choice', text: 'What is the capital of France?', options: ['Paris', 'Lyon', 'Nice', 'Lille'], correct: 0, category: 'geo', difficulty: 1 }] };
  const c2 = { console, Date, TV: Object.assign({}, ctx.TV, { lang: 'en', store: { get: (k, d) => d, set: () => true, remove: () => {} } }),
    Party: { pack: (name, fb, cb) => cb(name === 'quiz_questions' ? PACK : { version: 1, items: [] }, 'hub') } };
  vm.createContext(c2);
  for (const f of ['questions.js', 'questions-en.js', 'extra.js', 'extra-en.js', 'images.js', 'core.js']) {
    vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8').replace(/^var (QUIZ_\w+|Quiz) =/m, 'this.$1 ='), c2, { filename: f });
  }
  const E = c2.Quiz;
  E.loadCfg();
  E.loadData(() => {});
  const cyr = /[А-Яа-яЁё]/;
  const all = [].concat(E.pool.choice, E.pool.number, E.pool.image);
  check(E.EN && E.TITLE === 'Quiz' && E.CATS[0].name === 'History', 'English: title and category names');
  check(E.pool.choice.length >= 280 && E.pool.number.length >= 20, 'English pool from the English bundled set: ' + E.pool.choice.length + ' + ' + E.pool.number.length);
  check(all.every(q => !cyr.test(q.text + ' ' + (q.options || []).join(' ') + ' ' + (q.explanation || ''))), 'English pool: no Cyrillic in texts, options, explanations');
  check(E.pool.image.length >= 120 && E.pool.image.every(q => q.image), 'English pictures from the bundled «en» parts: ' + E.pool.image.length);
  const fr = E.pool.image.filter(q => q.id === 'if-fr')[0];
  check(fr && fr.text === "Which country's flag is this?" && fr.options[fr.correct] === 'France', 'English flag question keeps the answer', fr && fr.options);
  check(E.pool.choice.some(q => q.id === 'cap:Q142' && q.text === 'What is the capital of France?'), 'English: the pack\'s items_en are used, not its Russian items');
  check(E.info.pack === 1, 'English: one pack question added');
  const types = E.TYPES.map(t => t + ':' + E.pool[t].length);
  check(E.TYPES.every(t => E.pool[t].length >= 15), 'English round content in every special type: ' + types.join(', '));
  check(E.pool.letters.every(q => /^[A-Za-z]+$/.test(q.answer)), 'English letters answers are Latin words');
  check(E.place(1) === '1st place' && E.place(2) === '2nd place' && E.place(11) === '11th place' && E.pts(1) === '1 point' && E.pts(5) === '5 points', 'English places and points');
  check(E.DAILY_KEY === 'daily_en' && Q.DAILY_KEY === 'daily', 'the daily ten keep a result per language');
  check(Q.pool.choice.every(q => !/^e[a-z]\d/.test(q.id)), 'the Russian game does not load the English bundled set');
}

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
