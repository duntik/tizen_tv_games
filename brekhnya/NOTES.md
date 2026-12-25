# «Брехня» — notes

Bluffing quiz for the TV (id `BrekhnyaG1`, v1.0.0; English name «Baloney»). Phones required for the main game (3–8 players,
party hub); «Газета дня» is a one-remote mode that works with no hub and no network.

## Release layout (BRIEF4, December 2026)
Version 1.0.0, the first standalone release; the game moves to `duntik/tizen_game_baloney` (copied there by
`tools/export_game.py brekhnya`). Layout: `game.json` (id, names, version, one-line descriptions, repo), `src/` (what
ships), `tests/` (`run_all.sh` runs everything in both languages and exits non-zero on a failure; `screenshots.py`
remakes `docs/`), `tools/` (`build_facts.py` + `facts_*.txt`, the question sources), `packs/` (the hub pack `brekhnya_facts`), `docs/` (README pictures and the catalog preview), `catalog/` (Apps2Samsung manifest + PR
text), `README.md` (English, then Russian), `CHANGELOG.md`, this file. `shots/` (test screenshots) and `dist/` are
build output and are not exported. `tests/test_es5.js` checks every `src/*.js` and finds acorn in `tests/node_modules`
(`npm install` in `tests/`), NODE_PATH or `/opt/node-tools`.

## Languages (BRIEF3, December 2026)
English (first-launch default) and Russian via the kit (`TV.lang`); `src/lang.js` is a thin shim (`LANG`, `L`,
`setLang`, `langButton`) that forwards to kit 1.3. All TV/phone/how-to/settings/toast/result strings are `L('…','…')`.
English name **Baloney** (stamps TRUE! / BALONEY!, «Daily Paper», «Chief Fibber», «The Editors» for house lies).
English ordinals for places (`Brek.place`: 1st, 2nd, 3rd, 11th…). Switch: `TV.langButton` in the home header and a
«Language / Язык» row at the top of Settings. Room created with `lang: LANG`.
- **English questions: 294** (animals 43, food 35, history 34, words 33, science 33, strange laws 23, sport 25,
  film & TV 28, festive 40) in `tools/facts_en_*.txt`, same line format, each with a source (mostly en.wikipedia
  article names; a few news/statute sources for laws). Not a translation: universal facts (octopus hearts, wombat
  cubes) plus UK-flavoured ones (knocker-uppers, swan upping, the Salmon Act 1986, Wensleydale, dreich, Hogmanay,
  first-footing). `tools/build_facts.py` writes them as `items_en` into the **same** pack/bundle
  (`packs/brekhnya_facts.json`, `src/facts.js`); rubrics carry `name_en` / `short_en`. Older TV apps ignore
  `items_en`; an English TV refuses a hub pack without `items_en` (`Brek.okData`) and falls back to the bundle — so
  **copy the new `brekhnya_facts.json` + `.py` to the home server** to serve English from the hub.
  `validate()` checks both lists (English: Latin, no Cyrillic; ≥ 5 per rubric in each language).
- Matching in English (`core.js`): articles and possessive 's dropped in English mode, accents folded, a tiny English
  stemmer (-s/-es/-ies/-ing/-ed), «no/not» meaningful. New for both languages: a typo is tolerated only if the first
  letter matches (so «Northern» ≠ «Southern», «a million» ≠ «a billion»; Russian tests unchanged).
- Less sure (English): «knocker-upper» pea-shooters; Lincoln «said to have lost only one match»; Singapore
  toilet-flushing fines; Barcelona swimwear fines (2011); the 2019 «dreich» poll; «Silent Night» guitar (phrased «the
  story goes»); Boxing Day name («probably»); candy-cane crook legend; a cumulus cloud ≈ 100 elephants (USGS figure).
- Tests in both languages (`TEST_LANG`), hub ports 8974 (en) / 8975 (ru), shots in `shots/en|ru/`; the scripted
  party game uses the English octopus question in English. `test_engine.js` runs every English question through the
  matcher (truth and variants match, house lies don't, lies differ).

## How the rules are implemented
- Research: the well-known bluffing party-game format — a fact with a blank; everyone types a lie; typing the truth is rejected and must be
  retyped; all lies + truth shown anonymously; points for finding the truth and for every player fooled by your lie;
  later rounds worth more, a single final question; likes ("thumbs") for funny answers. Sources:
  a mechanicsofmagic.com competitive analysis, jackboxgames.com product pages. Exact point values of the original were
  not confirmed by a source; ours: truth 1000, each victim 500, like 100 (not multiplied); round 2 ×2, final ×3.
- Plan: short 2+2+1, normal 3+3+1, long 4+4+1 questions. Before each question a rotating player picks one of three
  rubrics on the phone (15 s; offline chooser → automatic after 4 s). Festive game: New Year questions only, no pick.
- Writing (45/60/90 s, default 60): `text` view, max 30 chars. Rejected privately with a new view: the truth
  (core.js `isTruth`: normalised exact, per-word typo tolerance, Russian stem match, "all stems of a variant contained"
  — e.g. «трёх сердец», «20 лет», «каалы»), a lie that duplicates another player's (`same`), an empty/1-letter lie.
- Timeout: every player without a lie gets a "slot" — one of the question's house lies, attributed to «Редакция»
  (no points for anyone) and hidden from that player's own list. With ≤3 lies an extra house lie is added (min 4 lies).
- Vote (35 s): each phone gets every answer except its own lie/slot (≤ 8 buttons with 8 players). After voting, a like
  screen (answers except own and the one voted for, + «Без лайка»). Phase ends when all voted+liked, 8 s after all
  voted, at the timer, or 10 s grace if everyone still pending is offline.
- Truth indistinguishable: every answer is printed by `display()` (quotes/final punctuation stripped, UPPER CASE),
  answers carry random 4-char ids, colours/numbers come from the shuffled position, TV clippings are identical DOM.
  The truth flag lives only in `G.Q.options` (memory + localStorage), never in DOM or phone views before the reveal.
- Reveal: picked lies, fewest victims first (pickers → stamp БРЕХНЯ + author + points + likes), the truth last
  (ПРАВДА + finders + «а вот почему» + source), then a summary of who wrote what. Auto-paced; OK skips.
  Points are applied after the reveal (phones' score pill does not leak results).
- Resume: game state in `TV.store('party')`; TV reload → home «Продолжить игру» → same room; every phone gets its view
  again (answers already received are kept; answers sent while the TV page was gone are asked again: «Телевизор
  перезапускался — пришли ещё раз»). «Пауза и меню» pauses timers (phones show «Пауза»), resume adds ≥15 s.
- Late joiners wait for the next question; a 9th+ player is a spectator («Мест нет»).

## Content
- 316 hand-written questions: 269 normal (животные 37, еда 31, история 34, язык и слова 35, наука 33, странные
  законы 31, спорт 32, кино и мультфильмы 36) + 47 New Year. Each: text with `____`, truth, 2–5 accepted variants,
  3 house lies, «а вот почему», source hint. Source: `tools/facts_*.txt` → `python3 tools/build_facts.py` →
  `src/facts.js` (bundled) + `packs/brekhnya_facts.json`.
- Hub pack `brekhnya_facts` (`packs/brekhnya_facts.py`) just serves that JSON with `validate()` (shape, lengths ≤ 30,
  one blank, house lies ≠ truth, duplicates, ≥5 per rubric) so questions can be fixed on the home server without
  reinstalling the TV app. No Wikidata query (not needed for this game). Tested with `server.py --build-pack`.
- `tests/test_engine.js` checks every question: truth and variants match themselves, no house lie matches the truth,
  house lies differ from each other, truth fits 30 chars.
- Festive tile/set descriptions contain no examples («… праздничных вопросов — сюрприз»).

### Verification
Written from knowledge, preferring facts documented on Wikipedia. Checked with WebFetch/WebSearch during writing:
«В лесу родилась ёлочка» (1903, журнал «Малютка» — ru.wikipedia), Jingle Bells in space (Gemini 6, 1965 — en.wiki;
rephrased to «одна из первых», the "written for Thanksgiving" claim was dropped), Rudolph / Montgomery Ward 1939,
NORAD Tracks Santa (Sears ad 1955), sea otter rock pouch + kelp, mantis shrimp breaking aquarium glass (rare, en.wiki),
red kangaroo newborn (few cm), DeLorean (refrigerator in the first draft), Matrix code "sushi recipes" (phrased as what
the designer *says*; en.wiki calls it a joke), Swiss guinea-pig law, Turin dog walks ×3 and Rome goldfish bowls (2005,
NBC News), Monaco citizens barred from the casino, Torquigener sand circles (~2 m), «Ёжик в тумане» best animation poll
2003 (Новая газета 2003-05-29). Rejected after checking: ketchup sold as medicine (not on en.wiki), Gainesville
fried-chicken ordinance (not on en.wiki), pineapples *rented* in 18th-c. England (rephrased to "shown to guests").

### Less sure (keep an eye on; fix in tools/facts_*.txt if a player objects)
- Самый часто воруемый продукт — сыр (retail-crime surveys, not a stable statistic).
- На немецком автобане штраф за пустой бак (StVO §18 — widely cited, interpretation).
- В Германии у рабочего места должно быть окно (ArbStättV / ASR A3.4 «Sichtverbindung nach außen»).
- Сборная Индии 1950 «хотела играть босиком» — phrased as a legend.
- Пицца «Маргарита» в честь королевы — phrased «по известной легенде».
- Печенье/эскимо/кешью/ананас-on-the-ground wording; Наполеон «около 169 см»; «Ёжик» poll held in Tokyo.
- «Маленькой ёлочке холодно зимой»: music М. Красев, words З. Александрова (search did not show a primary source).
- Пингвин от валлийского «белая голова», «ерунда»/«кавардак»/«шпаргалка» etymologies — phrased «по одной из версий»
  where scholars disagree.
- Акулы старше деревьев: "дерево" dated by Archaeopteris (~385 Mya); some lies («динозавры») would also be true
  statements, which is fine for a lie but a pedant may object.

## Visual identity
Tabloid / «жёлтая пресса»: newsprint clippings (cream #ebe2c8) on a dark press-room background with a faint yellow
halftone, red masthead strip, a huge «БРЕХНЯ» wordmark, a yellow «100% правда*» starburst, rubber stamps
БРЕХНЯ!/ПРАВДА!, serif headlines (Georgia fallback → TV sans). Festive: garland, 40 CSS snowflakes, red-green strips.

## Known issues / limits
- Nothing run on a real TV. Serif headline font: Georgia is not on Tizen; it falls back to the system font.
- Phone `choice.prompt` loses line breaks (hub limit); notes on phones are kept to one line.
- The hub page's own `text` view counter and keyboard are the hub's; lie length is capped at 30 by the view.
- Truth matching is heuristic: a very creative paraphrase of the truth («восьмилапый с тремя моторами») passes as a lie;
  a lie sharing all stems with a short truth variant is refused. Edge cases are covered by tests, not exhaustively.
- If the TV page is closed while players answer, those answers are lost (hub limitation) and are asked again.

## Licences
All code and content written for this game. `party.js` (copied from party/) embeds qrcode-generator 2.0.4, MIT.
