# «Шляпа» — notes

Version **1.0.0** — first standalone release (repo `duntik/tizen_game_hat`, English name Hat Game, id `HatPartyTV`).
User docs: `README.md` (EN + RU), `CHANGELOG.md`; Apps2Samsung manifest and PR text in `catalog/`.

Samsung TV party game: explain words to your team against the clock. Variants: «Шляпа» (three rounds with the same
words: словами → жестами → одно слово), «Крокодил» (gestures, fixed number of laps), «Алиас» (words, play to a target).
The secret word goes to the explainer's phone through the party hub; without the hub (or for a team without phones)
the word is shown on the TV after an explicit «Отвернитесь!» screen and the remote judges (OK / ▶ / ◀).

```
game.json  src/  packs/hat_words.py  tools/  tests/  docs/  catalog/  README.md  CHANGELOG.md  (shots/, dist/ are build output)
src/engine.js   rules, no DOM (global Hat; also loads in Node)
src/game.js     screens, remote, phones (party hub), storage
src/words.js    GENERATED word sets — edit tools/wordsrc/*.txt and run tools/build_words.py
src/party.js    copy of ../party/party.js (unmodified)
tests/run_all.sh      every suite (both languages), exits non-zero if one fails; hub on 127.0.0.1:8931
tests/screenshots.py  docs/screenshots/*.png + docs/preview.png (hub on 127.0.0.1:8933, English phone names)
```

Build: `python3 ../kit/build.py .` → `dist/HatPartyTV.wgt`. Dev: `python3 ../kit/build.py --dev .`, open `src/index.html`.

## English (BRIEF3, December 2026)

- kit 1.3 `TV.lang`: English on first launch, choice kept in `localStorage['tv.lang']`, `?lang=ru` for tests. Switch:
  «Language: English» in the home header (next to the phone status, `TV.langButton`) and the last Settings row.
- English names: «Шляпа» = **Hat Game**, «Крокодил» = **Charades**, «Алиас» = **Alias**; English team names (Cats,
  Hedgehogs, Couch Experts…), festive ones (Snowmen, Reindeer…). Engine: `Hat.useLang('en')` swaps the round/variant
  tables and `Hat.plural` (word/words); Node tests stay Russian.
- English words: `src/words-en.js` (`HAT_WORDS_EN`, same shape and set ids as `HAT_WORDS`), built by
  `tools/build_words_en.py` from hand-written `tools/wordsrc_en/*.txt` — 2290 entries / ~1930 distinct: easy 691,
  medium 387, hard 304, movies 94, food 158, animals 126, jobs 111, travel 103, kids 124, Christmas 192 (British
  flavour: Boxing Day, pantomime, Hogmanay). Written by me, not checked against a dictionary; no second reader.
- Hub pack `hat_words` (same pack, still version 1): new `sets_en` with English labels — world-famous films
  (sitelinks ≥ 70), animated films/series (≥ 35), countries. `validate()` checks both halves; `clean_en()` drops Cyrillic,
  Q-ids, digit-only, blocked stems. The English queries have NOT been run against the real Wikidata either.
  The English game appends only `sets_en`; an old cached pack without it simply adds nothing.
- State per language: `setup`, `game`, `recent`, `stats` get `-en` in English (Russian keys unchanged); New Year mode,
  snow, sound and the phone roster are shared. Phones: the room is opened in the TV language (party 1.3), all view texts
  the game sends are English.
- Test hub port is now 8931 (was 8806). `tests/test_english.py`: 153 checks (English default, layout/no Cyrillic/no
  clipping on every screen, a full Alias and a full three-round Hat Game, Christmas mode, switching and persistence,
  three phones in English).

## Data sources and licences

| What | Source | Licence |
|---|---|---|
| Word sets, `src/words.js` (2062 distinct words: лёгкие 539, средние 450, сложные 400, кино 104, еда 141, животные 128, профессии 118, путешествия 117, детский 145, сезонный «Новогодний» 300) | Hand-written lists in `tools/wordsrc/*.txt`; every word looked up in the openrussian.org noun list — `nouns.csv` from github.com/Badestrand/russian-dictionary, branch `master`, downloaded 2026-12-19, sha256 `c388f9e6dde51932832be8d7e9afdbe9f0acee72fcf70677f0fe25ea61293c84` (26 982 rows, ordered by frequency; row number = rank). `tools/ranks.json` keeps the ranks of the words used. | Dictionary: CC BY-SA 4.0 (© openrussian.org and contributors; Wiktionary-derived). `words.js` and `ranks.json` are therefore distributed under **CC BY-SA 4.0** too; attribution is in the header of `words.js`. The CSV itself is not bundled. |
| QR code generator inside `party.js` | qrcode-generator 2.0.4, © Kazuhiko Arase | MIT (header kept in party.js) |
| Hub pack `hat_words` (optional extra sets) | Wikidata Query Service | Wikidata data is CC0 |
| Icons, hat artwork | drawn for this game (inline SVG) | — |

How the lists were made (honest version): I read ~3 600 nouns of the frequency list in rank order (ranks 300–4 600 of the
concrete ones, plus the abstract ones up to rank 5 000) to see what the common vocabulary looks like, then wrote the
lists by hand from that reading and from knowledge of what plays well in «Шляпа», and let `build_words.py` check each
word against the dictionary and report its rank. Median rank: лёгкие ≈1 230, средние ≈1 900, сложные ≈1 870 —
i.e. the levels differ by concreteness, not by rarity: лёгкие are things you can point at, сложные are
abstractions («совпадение», «репутация»). A word listed in two levels stays in the easier one. Words the dictionary
does not have are kept only where I am sure of them — they are plurals («пельмени», «варежки»), recent loanwords
(«спойлер», «селфи», «блогер», «хостел») and a few terms («метаболизм», «дежавю», «харизма»): 51 single words in total, plus 16 two-word or hyphenated entries that are not looked up, printed by
the build script. Removed on purpose: death/violence vocabulary, alcohol, politically loaded words, anything crude.
No proper names in the bundled sets.

Not done: a second reader. The lists were curated by one author in one pass; expect a handful of words a family will
want to drop — edit `tools/wordsrc/<set>.txt` and rebuild.

## Content pack `hat_words` (packs/hat_words.py)

Shape, version 1 — identical to `HAT_WORDS` in `src/words.js`:
`{"version": 1, "sets": [{"id", "kind", "title", "note", "words": [...]}]}`.
The pack adds proper-name sets that suit «Крокодил»: `films` (Soviet/Russian films), `cartoons`, `countries`.
The game calls `Party.pack('hat_words', HAT_WORDS, cb, {version: 1})`, keeps its 9 bundled sets and appends pack sets
with unknown ids (a set needs ≥ 20 words). `validate()` rejects wrong version/shape, sets that came back too small,
non-Russian or junk labels, duplicates; `build()` drops Q-ids, Latin titles, digits-only, titles over 30 characters,
titles with stems unsuitable for a family evening, and cuts «(фильм, 1967)» suffixes.

**The real SPARQL queries have NOT been executed** — query.wikidata.org is blocked from the build machine (403 from
the proxy). They were written from knowledge of the Wikidata model (P31/P495/wikibase:sitelinks). Things most likely
to need tuning on the first real run: the sitelink thresholds (18 for films, 6 for cartoons), a possible timeout of the
films query, and how family-friendly the top film titles really are. Run once on the home server:
`python3 server.py --packs-dir <hat/packs> --build-pack hat_words --out /tmp/hat_words.json` and read the output.
To serve it, copy `packs/hat_words.py` into the hub's `packs/` folder.

## What is verified (Chromium via Playwright, 1920x1080, page from file://, keyboard events only for the TV)

- `node tests/test_engine.js` — 51 checks: data sanity; hat rounds; penalties; crocodile laps; alias target, equal turns
  and overtime on a tie; recent-word avoidance; daily determinism; state survives JSON.
- `python3 tests/test_offline.py` — 194 checks, hub address pointing at a dead port: every screen walked with the
  focus-graph explorer (all focusables reachable); no text under 28px; nothing outside the stage; hints everywhere;
  full «Алиас» game with 4 teams on the remote (OK/▶/◀, held OK counted once, pause/resume, end turn, a real 30 s
  timeout with the urgent state, review list of 27 words scrolling, corrections), exit-and-resume across a reload,
  «Крокодил» ending in a draw, abandon flows, records/statistics across reloads, recent words avoided in the next
  game, daily words identical in two fresh browser contexts, the only network attempts are `/health` and the pack.
- `python3 tests/test_party.py` — 114 checks, real hub on 127.0.0.1:8806, TV + 3 emulated iPhones (touch): QR and code,
  team choice and switching, complete classic game through all three rounds, secrecy (the word is on the explainer's
  phone only — not in the TV DOM, not on other phones; skipped words stay secret), phone reload mid-turn, late joiner
  mid-turn, pause, time-out, review corrections, TV reload with host resume (same room code), hat emptied, fair
  rotation inside a team, «Другой игрок», final places on phones, «Ещё раз», explainer's phone leaving, hub killed
  mid-game → automatic fallback to the word on the TV.
- `python3 tests/test_pack.py` (13) and `python3 tests/test_pack_ui.py` (15) — pack builder/validator on canned rows,
  through the hub's own `--build-pack` CLI and through a running hub fed by a fake SPARQL endpoint; TV loads it from
  the hub, then from cache; a cached pack of another version is ignored.
- Screenshots of every screen and state are in `shots/` and were looked at.

## What is NOT verified

- Nothing ran on the TV. Tizen specifics (remote key codes, WebAudio autoplay, localStorage, performance of the red
  "last 10 seconds" veil, which is a full-stage radial gradient whose opacity changes once) are untested.
- Sound was never heard: the tick/buzzer code runs without errors in headless Chromium, that is all.
- Real phones, real Wi-Fi, a real QR scan from the sofa (the hub's own tests decode the QR; mine only check it is drawn 372px wide).
- The Wikidata queries (see above).
- Colour keys (green/yellow/red as OK/▶/◀ shortcuts during a TV-mode turn) are implemented but not exercised by tests.

## Rules as implemented (and where they differ from house rules)

- Угадано +1. Пропуск: 0 or −1 (setting; default 0). Ошибка: 0 or −1 (default −1).
- «Шляпа»: a skipped or unfinished word stays in the hat (not shown again in the same turn); an error word is out
  until the next round. A round ends when the hat is empty; the turn ends there too — the leftover seconds are NOT
  carried into the next round (many groups do carry them).
- «Крокодил»/«Алиас»: a skipped word is gone for the rest of the game; only the word cut off by the timer returns
  to the pile. «Алиас» ends only at the end of a lap, with a single leader at or above the target; a tie adds a lap.
- The word in play when time runs out is listed as «Не в счёт»; the host can grant it (or change any other row) on
  the review screen before «Записать счёт».
- Scores may go below zero.

## Known issues / weak spots

1. If the TV app is killed in the middle of a turn, the turn restarts on resume and, in «Шляпа», the explainer may get
   the same first words again (state is saved at turn boundaries and on every review edit, not per word). Leaving
   through «Пауза → Выйти в меню» does reshuffle.
2. A short hub hiccup while the «ready» screen is open flips it to "word on the TV" and back when the link returns;
   during a running turn nothing changes, but the explainer's taps wait for the hub.
3. If the explainer's phone dies mid-turn the timer keeps running; the host must press Back → «Показать слово на ТВ»
   or «Закончить ход». There is no automatic detection.
4. Team membership can be changed from the phone only in the lobby; mid-game there is no way to move or remove a
   player from the TV (no kick UI). A player who pressed «Выйти» on the phone is dropped from the rotation.
5. No hub address entry on the TV (no keyboard): the address is `Party.url()` — the default from party.js or
   `localStorage.PARTY_URL`. Settings only show it and re-check.
6. Daily mode is "Слова дня" as a word source (same hat/pile for everyone that day, seeded by `TV.dayNumber()`,
   variant and hat size); there is no daily score to compare, because the result depends on the company.
7. Phones of non-explainers show a countdown that ends with the hub page's own «Время вышло» line; harmless.
8. Pack sets that arrive after the setup screen is already open appear only when it is opened again; if the saved
   word-set choice is a pack set and the pack is not loaded yet, the choice falls back to «Микс».
9. Result statistic «дольше всего» measures the time the word was on screen, pauses included.

## «Новогодняя шляпа» — the seasonal mode (v0.2.0)

- **When**: by the TV clock, 1 December – 15 January (`Hat.inSeason`). Settings → «Новогодний режим»: «авто» (default),
  «всегда», «выключен». Settings → «Снег»: «идёт» / «выключен». Both stored in `TV.store` (`nymode`, `snow`).
  Test hook: `window.HAT_TODAY = 'YYYY-MM-DD'` fakes the date (the older tests pin 1 July, `test_newyear.py` covers the season).
- **Home**: a fourth tile «Новогодняя шляпа» (red-to-pine card, gold SVG snowflake, 14 tiny flakes clipped to the card);
  with it the ordinary tiles get one-line descriptions. It opens the normal setup in festive mode: the «Новогодний» set
  is preselected, team names come from a festive list (Снеговики, Олени, Эльфы, Снегурочки, Мандарины, Пингвины,
  Снежинки, Варежки, Сосульки, Пряники, Хлопушки, Валенки — then 8 ordinary ones), and the side card picks the game
  (Шляпа / Крокодил / Алиас → «Новогодняя шляпа / Новогодний крокодил / Новогодний алиас»). The festive mode keeps its
  own game, names and word set (`variantNY`, `namesNY`, `setIdNY` in the `setup` prefs), so ordinary games are untouched.
  While the mode is visible, «Новогодний» is also an ordinary chip in every setup; out of season it is hidden
  (a stored choice falls back to «Микс»). A festive game remembers `cfg.festive`, so it stays festive when resumed.
- **Look** (setup, names, lobby, play, result of a festive game): `.tv-stage.is-ny` switches the accent to gold; one
  `.ny-layer` is inserted as the FIRST child of the stage (behind every screen, `pointer-events: none`) with an SVG garland
  along the top edge and 34 snow dots animated with `transform` only (no canvas, no blur, no JS per frame). Cards have
  opaque backgrounds, so snow never crosses the word card, buttons or chips (checked with `elementFromPoint`).
  SVG snowflakes by «Ход команды», the team line of a turn, and «С наступающим!» / «С Новым годом!» on the result.
- **Phones**: header «❄ «Команда» · Новогодняя шляпа» (team first, because the hub page cuts the line with «…»);
  the idle phone view says «❄ Шляпа» in season. The TV itself uses no emoji.
- **Words** (`tools/wordsrc/newyear.txt`, one entry per line, kind `season`): 300 entries written by hand —
  Russian New Year (Дед Мороз, Снегурочка, бой курантов, оливье, утренник, «Ирония судьбы»…), Christmas (Сочельник,
  вертеп, колядки, ангел, рождественский венок), Santa (Санта-Клаус, Рудольф, эльф, Тайный Санта, пряничный домик…),
  winter and cold, winter sports, winter animals, fairy tales, cartoons, films and songs everybody knows. Proper names
  keep their capitals; 140 entries are short phrases. No alcohol (no шампанское, глинтвейн, тосты), no corporate
  parties, no fortune-telling. These entries are NOT looked up in the dictionary (`build_words.py` prints the count
  and fails on duplicates, ignoring case and ё/е, or on entries outside the allowed pattern). Unsure/may want dropping:
  «Пять минут» (the song from «Карнавальная ночь» — older players only), «Падал прошлогодний снег»,
  «Кабы не было зимы», «поцелуй под омелой», «Ёлки» (film series, close to «ёлка»).
- **Tests**: `tests/test_newyear.py` — 145 checks (season boundaries 30 Nov / 1 Dec / 15 Jan / 16 Jan, «авто» /
  «всегда» / «выключен», home repaint after the settings, tile and setup walked with the focus explorer, preselected set,
  festive names kept apart, game switch in the side card, a full 3-round offline «Шляпа» with 20 New Year words,
  the three longest entries fit the word card, nothing painted over the word card / legend / timer / chips,
  snow toggle, the ordinary tile with the New Year set (not festive), resume line, January greeting, a real hub + an
  emulated iPhone: festive header, team names, the word on the phone and not on the TV). Engine: +6 checks.
  Screenshots: `shots/70-…80-*.png`.
- **Not verified**: the cost of the snow on the real TV (34 composited layers + 14 on the home tile — cheap in Chromium,
  unmeasured on Tizen); if it stutters, turn «Снег» off (the garland stays).
