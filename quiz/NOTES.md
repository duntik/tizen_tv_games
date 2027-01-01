# «Квиз» (PartyQuiz) — notes

Party quiz for a Samsung TV: the TV is the stage, phones are the buttons (party hub), plus remote-only modes.
Nothing here has been run on a real TV; everything below was verified in desktop Chromium via Playwright.

## Files

```
game.json                  PartyQuizT / Квиз / Quiz / 1.2.0 (+ descriptions, repo)
README.md, CHANGELOG.md     for the standalone repository duntik/tizen_game_quiz (English, then Russian)
docs/                      screenshots/ (README) + preview.png (catalog card), made by tests/docs_shots.py
catalog/                   Apps2Samsung manifest + the pull-request text
src/index.html             entry
src/core.js                settings, question pool, picking without repeats, scoring, round plan
src/ui.js                  home, how to play, settings, hub address, categories, final (podium / result)
src/phones.js              phone mode: room, lobby, the show (classic round types, «Ставка»), scoreboard
src/show2.js               0.3: the new round types (Картинка, Правда или ложь, По порядку, По подсказкам,
                           Несколько верных, Дуэль, Буквы), added to the 'show' screen
src/hotseat.js             remote-only: hot-seat for 1–4 players/teams and the daily ten
src/main.js                start-up
src/questions.js           GENERATED bundled set (do not edit) — tools/build_questions.py
src/cats.js                GENERATED (1.2.0): the categories of questions/*.txt
questions/*.txt            1.2.0: one file per category, both languages (format: questions/README.md)
tools/build_cats.py        1.2.0: reads and checks questions/*.txt
src/extra.js               GENERATED content of the new round types (tools/rounds_src.py)
src/images.js              GENERATED bundled picture questions (tools/images_src.py)
src/img/flags/             64 flag-icons SVGs copied from geo/src/flags + LICENSE-flag-icons.txt (MIT)
src/party.js               copy of party/party.js (hub library, embeds qrcode-generator, MIT)
src/tvkit.css, tvkit.js    copies made by kit/build.py --dev
tools/questions_src.py     the hand-written questions (edit here); tools/questions_more.py the 0.3 batches;
                           tools/rounds_src.py, tools/images_src.py; tools/build_questions.py checks + writes the .js
packs/quiz_questions.py    hub content pack: questions from Wikidata by templates
packs/quiz_images.py       0.3: hub picture pack: Wikidata P18 + Wikimedia Commons licences/authors
tests/                     test_timer.py (1.2.0), test_remote.py, test_party.py, test_rounds.py, test_many.py, test_pack.py, test_newyear.py,
                           test_engine.js, fake_wikidata.py, fake_commons.py, common.py
shots/                     test output (not in git): every screen and state (TV: NN-*.png, phones: pNN-*.png)
dist/PartyQuizT.wgt        build
```

## 1.2.0 — timer and pause, the studio look, 17 new categories (January 2027)

Owner's requests: «улучши дизайн квиза и вопросы; вроде таймер не работает — проверь; паузы и т. д.; всё глянь»;
themed categories to switch on and off (e.g. «Супергерои»), many of them, easy to add.

### Timer and pause: what was broken (reproduced by `tests/test_timer.py`, which fails on 1.1.0 and passes now)
1. **The pause did not stop the clock.** `TV.countdown` of the question kept running behind the «Пауза» dialog:
   `countdown()`'s done → `reveal()` was not guarded (only `wait()` looked at `TV.dialogOpen()`), so the answer
   time ran out, the answers were revealed and scored while «paused». In «Кто быстрее» the answering player's
   `jcd` ran out → −50. The stake timer ran out → the stake question started behind the dialog.
2. **The phones kept counting down.** Their timer is `view.timer.seconds` counted by the phone from the hub's
   `view.sent`; nothing told them about the pause, so they locked with «Время вышло» and the hub refused the
   answers (409 `late`).
3. A pause during the reading time (or the intro) swallowed it: `wait()`'s timer ran on, and after the dialog the
   next phase started at once.
4. «По подсказкам»: the next clues (`TV.after`) opened during the pause; «Буквы»: letters (`TV.every`) opened;
   «Картинка»: the pixel steps and the zoom-out went on.
5. The speed bonus (hub's `ms`) counted the pause.
6. «Кто быстрее»: the buzzer views had no `timer`, so the phones showed no countdown; the buzzer window was a fixed
   15 s instead of the «Время на ответ» setting.
7. One remote: the reveal's auto-advance (`TV.after`) did nothing if «Прервать игру?» was open at that moment, and
   the game then waited for OK; the speed bonus used `Date.now() - t0`, pause included (known issue 6 of 0.2).
Timer behaviour that was fine and is now covered by the test: the countdown reaches zero and reveals by itself
(≈ 15 s + the 0.7 s grace), a silent player gets 0 and loses the streak, answers from all phones reveal at once, a
reloaded phone keeps its countdown (the hub's `sent`), the timer on the phone matches the TV.

### How the pause works now (quiz only; no change in party/ or the hubs)
- Every timer that moves the show on is a **pausable clock** of the show screen (`this.after / every / cdown`, all
  on `TV.countdown`, which already had pause/resume). `pause()` pauses them all, freezes the zoom transition where it
  is (`fxPause` / `fxResume`) and CSS animations (`.qz-paused`); `resume()` resumes them with the time they had left.
- **Phones**: `sendView` / `patchView` (phones.js, used by show2.js too) remember per player the current view and,
  if it has a timer and the player has not answered, when it was sent and for how long. The pause sends those
  players `room.update({locked: true, timer: null, lock_text: «Пауза — ждём…»})` — the phone shows the status and
  hides the bar, the hub refuses events (`locked`). The resume sends `{locked: null, timer: {seconds: secs + pause}}`:
  the hub keeps `sent` on a patch, so the phone shows exactly the time that was left (the bar is drawn against the
  longer total, so it is shorter than full — cosmetic). The speed bonus subtracts the paused time from `ev.ms`.
- The TV app hidden (`visibilitychange`, Home / another app) opens the pause by itself.
- «Закончить и показать итоги» from the pause ends the game as before; «Продолжить» or Back resumes.
- Checked on the Python hub; `QUIZ_HUB=cs` / `lg` run the same test on the C# hub of the .tpk shell and on the LG
  service hub (all three keep `sent` on a patch and delete keys patched with null).

### The studio look (CSS transforms/opacity only)
`Q.studio(root)` puts a set behind home, lobby, categories, the show, hot-seat and the final: a violet radial glow,
a dotted LED wall (one static background with a mask), a lit floor, two spotlights swaying with one transform
animation each (11 s / 13 s, `--motion` respected). The screens got `isolation: isolate` so the set paints behind
the content. Question: a card with the category chip (`Q.catChip`: coloured mark + name, round name in front), the
timer is a **ring** (`Q.ring` / `Q.ringSet`: SVG stroke-dashoffset with a 1 s linear transition per tick — the ring
element only; red and beating in the last 5 s; gold for the «Кто быстрее» answer). Answer tiles: solid red / blue /
yellow / green gradients with a white letter badge; at the reveal the right tile gets a white + gold ring, ✓ over
the letter and a light sweep (`Q.shine`: one transform animation, removed after 1.4 s), the others fade to 30 %;
bubbles with the players' initials (team colours in a team game, `Q.playerColor` otherwise) show who picked what.
Strip chips pop in one after another, with «серия N» for streaks (only for rounds that count a streak). Scoreboard
rows got a bar (`scaleX`) that grows from the old score to the new one while the rows slide. TF panels are solid
green/red, «Буквы» glossy, the podium has a star over the winner. Phones: the option texts carry the TV letters
(«A · …»); the phone page itself (party/phone) was not changed.

### Categories (questions/*.txt)
- One file per category, both languages (`questions/README.md`). `tools/build_cats.py` parses them (difficulty,
  4 options with the right one first, number questions `nD | … | answer | min | max | unit`, explanations, `-` for a
  removed line), checks lengths, duplicates (in the file set and against tools/), Cyrillic in English, and gives
  ids `prefix + position` (English `e` + prefix). `build_questions.py` / `build_en.py` add them to the bundled sets
  and write `src/cats.js` (`QUIZ_CATS`: id, names, marks, colour, order, counts per language). `core.js` appends
  those categories to the built-in ones (with `order`, colour and mark); a category with no questions in the current
  language is not listed. The packs' `validate()` knows the new ids (`EXTRA_CATEGORIES`, checked by test_pack).
- The categories screen: a scrolling 4-column grid of coloured tiles with question counts, «Все темы» first,
  a gold tick on what is on; the count of questions on the choice at the top.
- With topics chosen, a special round with content of its own is planned only if that content has at least two
  items (six for «Правда или ложь») on those topics; otherwise the plan takes another kind.
- 17 categories, ≥ 30 choice questions each in both languages (plus 1–2 «Ближе всех» numbers in most):
  capitals, space, body, heroes, cartoons, series, anime, fantasy, words, myth, art, football, games, cars, logic,
  kids, retro («СССР и 90-е» / «Retro: 80s & 90s» — different content per language, no politics). The Russian
  «Слова и языки» is about Russian, the English one about English.
- Counts after 1.2.0: Russian **1 450 choice + 74 number** (1.1: 918 + 50, +58 %), English **815 choice + 50
  number** (1.1: 287 + 26, +176 %); difficulty 1/2/3 in Russian 413/859/178. The new categories have 30–39 choice
  questions each per language.

### Question audit
- Written to avoid facts that change: no current champions or record holders; «most World Cups» stays Brazil
  (5) — checked after the 2026 World Cup (Spain won, its 2nd title); «Pelé the only player with three World Cups»
  is still true after 2026. Messi and Ronaldo are asked by country, not by team they «play for».
- While writing, near-duplicates of the existing sets were replaced (the build catches the same text; these were the
  same fact in other words): heart chambers, 206 bones, universal donor, Sirius, Leonov, the Milky Way, JWST,
  Pluto 2006, David, Dalí's clocks, Benz 1886, Tesla, Tetris in the USSR, Switch 2017, the TARDIS, Springfield,
  Peppa, the tallest animal, the largest organ, Toy Story's year, Aardman; then a pass that compared every new
  question's right answer with the old sets replaced 39 more that asked an old fact again (the Ring, Woody, Yashin,
  Mario, Minecraft, PlayStation, the snowman, the snail, the calf, Game of Thrones, Cumberbatch, Belka and Strelka,
  the event horizon, Lunokhod, Baikonur, Buran, «собака» for @, the wardrobe to Narnia, Paddington…). Ambiguous riddles were reworded (a boxing «груша»
  also hangs and cannot be eaten; a shirt also has a neck; «half of two plus two»).
- Least sure (believed right): Kuindzhi showed «Лунная ночь на Днепре» alone in a dark hall (1880); the ЗИЛ/КАМАЗ
  Dakar line says only «many times»; «Зенит» as the most popular Soviet SLR; Cheburashka as the Russian team's
  mascot at Athens 2004; «Я люблю тебя до слёз» sung by Александр Серов; Taggart named after its first detective;
  the Roslin Institute near Edinburgh; the number of Naruto episodes (220).

### What was verified in 1.2.0 (desktop Chromium, Playwright)
- `sh tests/run_all.sh` (Python hub), English and Russian: engine 67, pack 122; remote 200, newyear 244, rounds 214,
  many 36, party 297, **timer 95** (new); lang 19 — all passing (under heavy machine load single checks failed once
  and passed when run again: «home: can walk back…» — the kit's focus memory, the walk-back in `explore()` now
  re-plans; «Q1: question text first» and the lobby text of test_lang — timing).
- `QUIZ_HUB=cs` and `QUIZ_HUB=lg` (the C# hub of the .tpk shell, the LG service hub): test_party and test_timer in
  English and Russian (the pack checks are skipped there: those hubs serve no packs in the tests).
- `tests/test_timer.py` run against the 1.1.0 page (`QUIZ_SRC=<old src/index.html>`) fails exactly where the bugs
  were: the show not paused, phones not locked, the clock running (11.9 → 15.0 s over the pause, then revealed),
  the reading time lost, no countdown on the buzzer.
- Layout checks on every screenshot (nothing outside the stage, no text under 28 px, nothing under the strip or the
  key hints); the light sweep and the studio set are exempt, elements inside a scrolling box are checked by the box.
- All screens looked at: home, lobby, categories (and scrolled), every round type on the TV (question, answers, the
  reveal), the judge in «Кто быстрее», the stake, scoreboards, the podium, the phone in a question, at the reveal and
  in the pause. README pictures: `python3 tests/docs_shots.py` (docs/screenshots 01–11, docs/preview.png).
- Not measured on a TV: the cost of the two swaying spotlights and the ring's transition on webOS 26 / Tizen (both are
  single transform / stroke animations; the set is otherwise static).

## 1.0.0 — standalone repository (25 Dec 2026)

- Moves to its own repository `duntik/tizen_game_quiz`: game.json has `name_en`, `description(_en)`, `repo`;
  README.md (English, then Russian), CHANGELOG.md, `docs/screenshots/` + `docs/preview.png` (made by
  `python3 tests/docs_shots.py`, hub port 8945, English player names, bundled questions only), `catalog/`
  (Apps2Samsung manifest + pull-request text).
- Clean-up, no behaviour change: removed the old `dist/com.duntik.quiz.ipk` (built before the English version),
  stale screenshots, `__pycache__`; added `.gitignore`; `tests/run_all.sh` reports every failure and exits non-zero;
  test docstrings name the real port (8944) and test_newyear's «no hub» address is 127.0.0.1:8949 (was 8809).
- Tests after the clean-up (25 Dec 2026): engine 67, pack 121; English: remote 200, newyear 244, rounds 214, many 36,
  party 288; Russian: remote 200, newyear 244, rounds 214, many 36, party 288; lang 19 — all passing. (In the first
  full run under heavy machine load test_remote/en failed once at «Q7: pass-the-remote screen hides the question» —
  the hot-seat reveal auto-advanced, the known slow-machine case — and the run was cut off; the remaining tests were
  run again one by one and passed.)

## Languages (0.4.0, December 2026)

English and Russian (kit 1.3 `TV.lang`: English on a fresh TV, stored for all games in `localStorage['tv.lang']`,
`?lang=ru` for tests). English name **Quiz** (wordmark «QUIZ»). Switch: the kit's `TV.langButton()` in the header of
the home screen (right of the hub chip; ▲ from the tiles) and the «Language» row in Settings (second row).
- Every TV text (home, how to play, settings, hub address, categories, lobby, show, scoreboards, podium, hot-seat,
  dialogs, toasts, key hints) and every phone view the game sends is in both languages (`L(ru, en)`; `Quiz.L`).
  English ordinals for places («You are 2nd»), English plurals, «Christmas mode» instead of «Новогодний режим».
- **English content, written for an English-speaking (UK-friendly) family — not translated**:
  - `tools/questions_en.py` → `src/questions-en.js` (`QUIZ_BUNDLED_EN`, ids `eh01`…): **287 choice + 26 number**
    questions — history 27, geography 28, science 26, film & TV 24, music 23, books 22, sport 24, tech 25, food 22,
    animals 23, anything goes 25, Christmas 44 (+6 number). Russia-specific trivia replaced by UK/international
    (Hadrian's Wall, Ben Nevis, Wimbledon, the Ashes, Hogmanay, Boxing Day, Bonfire Night, Paddington, Doctor Who,
    Wallace & Gromit…). Examples: «Which battle in 1066 brought William the Conqueror to the English throne?» →
    Battle of Hastings; «In Bluey, what is the name of Bluey's little sister?» → Bingo; «Which country gives London the
    big Christmas tree in Trafalgar Square every year?» → Norway.
  - `tools/rounds_en.py` → `src/extra-en.js` (`QUIZ_EXTRA_EN`): True or false 48, In order 21, Odd one out 22, Clue by
    clue 19, Several right 20, Letters 28 (e.g. «Vikings wore horned helmets in battle.» → false; «From north to south:
    Inverness, Edinburgh, Manchester, London»; Letters «Scottish name for New Year's Eve» → HOGMANAY).
  - Pictures (`src/images.js`): every bundled picture carries `en: {text, options}` — flags and outlines with the
    English country names of geo's country list (`name_en`), clocks, counting, shapes, dice, battery, device icons and
    the road signs used in the UK (the two «priority road» signs, unknown in the UK, are Russian only): 133 of 135.
  - Built by `tools/build_questions.py` → `tools/build_en.py` with the same checks + «no Cyrillic»; Russian files are
    byte-identical to 0.3.0.
- Hub packs, same packs and versions: `quiz_questions` and `quiz_images` ask Wikidata for Russian and English labels
  (`OPTIONAL` label blocks) and build the same templates twice: `items` (Russian, as before) and **`items_en`** (English
  texts: «What is the capital of {item}?», «Who directed the film “{item}” ({year})?», «What is this landmark?»…, from
  facts with English labels only, wrong options = English labels of the same template, units «year»; licence «public
  domain»). `validate()` checks both lists (English: Latin, no Cyrillic). The English family filter adds English stems
  (execution, battle, nude, beer…). **Still not executed against the real Wikidata / Commons.**
- In English the TV reads `QUIZ_BUNDLED_EN`, `QUIZ_EXTRA_EN`, `items_en` of the packs and the `en` part of the bundled
  pictures; items without English are not used. «Daily ten» uses the English bundled set and keeps its own result
  (`daily_en`); the «seen» memory is shared (ids never collide).
- Tests (0.4.0): `sh tests/run_all.sh` runs every browser test in English (default) and Russian (`GAME_LANG=ru` →
  `&lang=ru` in the address) plus `tests/test_lang.py` (default English, switch from the home header and from
  Settings, persistence over a restart, `?lang=` override, English phone view, an English hot-seat question, no
  Cyrillic on the English menus). Hub port now **8944**. Last results (25 Dec 2026): engine 67, pack 121; English:
  remote 200, newyear 244, rounds 213 (the «one typo» check only runs for answers of 5+ letters), many 36, party 288;
  Russian: remote 200, newyear 244, rounds 214, many 36, party 288; lang 19 — all passing (party EN once failed on
  the number round before the test chose guesses inside the question's min/max; one RU run showed a long stake note
  running into the points strip — fixed with a smaller `.qz-expl.is-long`). English screenshots end in `-en.png`.
  Test note: `reload_keep()` in tests/common.py carries localStorage over a reload, because headless Chromium on
  file:// sometimes shows the reloaded page an older committed copy right after large writes (the cached packs).
- Least sure in the English set (believed right): Roger Moore as the Bond with most official films (7), Norway's
  Trafalgar Square tree «every year» (since 1947), the Christmas-tree tradition «said to» come from Germany, «Silent
  Night» first sung in Oberndorf, Austria in 1818, Rovaniemi as «Santa's hometown», the first text message «Merry
  Christmas» (1992), a goldfish's memory (months), «Steamboat Willie» as Mickey's first appearance (first released).

## Data

One JSON shape for both sources, **version 1**:

```
{"version": 1, "items": [
  {"id", "type": "choice", "text", "options": [4 strings], "correct": 0..3, "category", "difficulty": 1..3, "explanation"?},
  {"id", "type": "number", "text", "answer", "min", "max", "unit", "category", "difficulty", "explanation"?}
]}
```
Categories: `history geo science film music lit sport tech food animals misc` + the seasonal `newyear` (see
«Новогодний квиз» below; the pack's `validate()` accepts it, no Wikidata template produces it). The game re-checks every item it
loads (`sane()` in core.js) and silently drops malformed ones, so a broken pack cannot break a round.

1. **Bundled set** — 404 original questions written for this game: 278 general (244 choice + 34 number, 21–23
   choice questions in each of the 11 categories; difficulty 1/2/3 = 99/121/24) and 126 seasonal (110 choice
   `y01…y110` + 16 number `yn01…yn16`, category `newyear`, difficulty 1/2/3 = 55/46/9). Not copied from any quiz
   database. No licence attached: it is the project's own text.
2. **Pack `quiz_questions`** (`packs/quiz_questions.py`, TTL 14 days) — 7 SPARQL queries → 8 templates:
   capital of a state, author of a literary work, director of a film, year of a film (number question),
   chemical symbol, composer of an opera, painter of a painting, country of a UNESCO World Heritage site.
   Wrong options are answers of the same template, preferring the same continent (capitals) or the closest
   years of birth (authors, composers, painters). Source: Wikidata (CC0). Options are seeded by the item id, so a
   rebuild gives the same question.
   - `build()` rejects: an item with more than one value (two capitals, two authors, two directors, two
     countries), a missing / non-Cyrillic Russian label, a bare Q-id, titles longer than 60 characters, a title
     that contains the answer («Автопортрет Ван Гога»), two items with the same title (films: same title AND
     year). One failing query only removes its template (previous questions of that template are kept if a
     previous build exists); fewer than 150 questions in total fails the build.
   - `validate()` rejects: wrong version, duplicate ids, not exactly 4 distinct non-empty options, a bad correct
     index, options without a Russian label or longer than 40 characters, Q-ids in the text, an unknown
     category/difficulty, a number outside its range, and **the same question text with different answers**.
     `MAX_PROBLEMS = 0`.
   - **The real SPARQL has NOT been executed.** `query.wikidata.org` is blocked on the development machine
     (HTTP 403 from the proxy). The builder, `validate()` and the hub's own `--build-pack` CLI were exercised
     against a local fake endpoint with canned rows (`tests/fake_wikidata.py`, `tests/test_pack.py`). Things most
     likely to need attention on the first real run: query time-outs for films (`wdt:P31 wd:Q11424` joined with
     `wikibase:sitelinks`), the sitelink thresholds (45/60/25/30/55) giving too few or too many rows, and the
     class ids (Q7725634 literary work, Q8261 novel, Q25379 play, Q1344 opera, Q3305213 painting, Q9259 World
     Heritage Site, Q11344 chemical element). Run once on the server and read the summary:
     `python3 server.py --packs-dir <folder with quiz_questions.py> --build-pack quiz_questions --out /tmp/q.json`
   - `QUIZ_PACK_MIN_ITEMS` (environment variable) lowers the 150 minimum — a test hook only.

How the game mixes them: bundled questions are always in the pool; pack questions (fresh from the hub or the
TV's cached copy) are added. While both kinds have unseen questions, at most ~40% of a game comes from the pack,
so hand-written questions set the tone. «Вопросы дня» uses the bundled set only (so every TV gets the same ten).

**No repeats**: every asked question id is stored in `TV.store` (`seen`). Unseen questions are always taken first;
only when a filter is exhausted are its marks cleared and the circle starts again. A filter that is too narrow is
widened (difficulty first, then categories) instead of repeating inside a game.

### Questions I was least sure of (all believed correct; listed for a second pair of eyes)

- n04 height of Everest = 8849 m (2020 survey: 8848.86; many sources still say 8848 — "closest wins" tolerates it).
- t16 Gagarin's ship «Восток-1» (officially just «Восток»; the wrong options are other programmes, so no ambiguity).
- f09 «Я вернусь» first said in «Терминатор» (1984) — the wrong options are later Schwarzenegger films.
- f06 «Москва слезам не верит», Oscar "in 1981" = the ceremony year (the award is for 1980).
- m08 saxophone = woodwind (by sound production; the body is brass — explained after the reveal).
- g22 Sargasso Sea "has no shores" — standard school fact, wording is figurative.
- a15 largest cat = tiger (true for species; hybrids such as ligers are not species).
- e02 Italy as the homeland of pizza, e19 Greece as the homeland of feta, m20 Jamaica/reggae — conventional answers.
- p12 Yashin's Ballon d'Or in 1963 — asked by year on purpose (not "the only goalkeeper", which could change).
- n26 Hundred Years' War = 116 years (1337–1453).
- x01 seven colours of the rainbow — "принято различать" (a convention, phrased as such).
- h07 Magellan: phrased as "the expedition of" because he died on the way.
- f20 Pandora is a moon, so the question says "спутник планеты-гиганта".
Deliberately avoided: capitals that were renamed recently, "the first/only/largest" claims that are disputed or
change (tallest building, best-selling album, origin of tango/croissant), anything political.

## «Новогодний квиз» (0.2.0, seasonal)

- **When**: visible from 1 December to 15 January by the TV clock (`Q.inSeason`), or always / never:
  Settings → «Новогодний режим: авто: 1 дек – 15 янв / всегда / выключен» (`cfg.fest = auto|on|off`).
- **Home**: while visible, a festive panel «Новогодний квиз» replaces the lead text under the wordmark, with two
  buttons: «С телефонами» (the normal phone lobby) and «С одним пультом» (hot-seat). The eyebrow congratulates
  («С наступающим Новым годом!» in December, «С Новым годом!» in January). Focus still starts on «С одним пультом»
  (moves to «Игра с телефонами» when the hub answers), as before.
- **Preset**: entering through the panel switches `Q.mode` to `fest`: topics = «Новый год» only, difficulty
  «полегче» (levels 1+2), game length 12. This is a temporary profile: `Q.saveCfg()` always stores the normal
  topics/difficulty/length, and the home screen switches back to the normal mode. Changing topics in the festive
  lobby works as usual for that session. A phone game remembers `G.fest`, so «Продолжить игру…» after a TV restart
  comes back festive. The header reads «Квиз | Новогодний квиз»; phones get «Новогодний квиз» as the header (lobby
  views and the room title).
- **Category**: while visible, «Новый год и Рождество» is the 12th tile in the categories list (full-width last
  row) and «Все темы» includes it. When hidden it is not listed, not usable by `Q.pick` (even «все темы»), and a
  stored choice of it is dropped. **«Вопросы дня» never use it** (`noFest`), so the daily ten are exactly the same
  as before 0.2.0 (checked in test_newyear).
- **Look** (`Q.decor(kind)`, body class `qz-fest`): one layer `.qz-decor` is the first child of `.tv-stage`, so it
  paints behind every screen: a garland of red/green/gold bulbs along the top edge (opacity steps, like the
  marquee bulbs) and 42 snowflakes (plain dots, CSS `transform` keyframes, random duration/delay, no canvas, no
  blur, `pointer-events: none`). Snow is shown on menus, lobby, setup, intros, scoreboards and the final podium,
  and **hidden whenever a question or its answers are on screen** (read/answer/reveal, hot-seat ask/reveal); the
  garland and colours stay. «Снег на экране: идёт / выключен» in Settings. Accents: red/green brand block, gold
  wordmark frame, red/green/gold marquee bulbs, red/green podium blocks; the violet show identity is unchanged.
  Out of the festive mode (or with «выключен») the layer is `display: none`, so its animations cost nothing.
- Settings got two rows (8 in total), so the rows are a little lower (84 px) to fit without scrolling.

### Festive questions I was least sure of (all believed correct)

- y11 Дед Мороз's birthday 18 November — the Великий Устюг tradition (not a historical date).
- y38 Mama reaches Простоквашино **on skis** in «Зима в Простоквашино» (from memory of the film).
- y25 Ипполит gets into the shower «в пальто и шапке» (the wrong options are absurd, so no ambiguity).
- y15 «В лесу родилась ёлочка» — Раиса Кудашева, printed 1903 (music by Леонид Бекман).
- y39 «Падал прошлогодний снег»: the man goes to the forest for a New Year tree.
- y41 «Снеговик-почтовик» (1955) is the one who carries the letter to Дед Мороз.
- y84 Kiribati (Line Islands, UTC+14) meets the New Year first; NZ is the first *large* country.
- y04 Оливье: Lucien Olivier is described only as the chef of the Moscow «Эрмитаж» (his origin is told differently).
- yn02 «Ирония судьбы» first shown on TV on 1 January **1976** (the film itself is dated 1975 — the question asks
  about the TV premiere on purpose).
- yn08 first Winter Olympics 1924 in Chamonix (officially designated as such afterwards).
- yn09 −89.2 °C at Vostok station (21 July 1983) asked as «89 градусов мороза».
- yn07 Russia has 11 time zones; Kamchatka and Chukotka (both UTC+12) meet the New Year first.
- yn06 108 bell strikes in Japanese temples (joya no kane) — a tradition, counts can vary by temple.
- «Полюс холода» (Оймякон): phrased «называют полюсом холода» because Верхоянск disputes the title.
- Snow "crunch" and "why snow is white" explanations are simplified for children.
- Deliberately not asked: the length of the New Year address (varies every year, and political), «who invented the
  Christmas tree», «Jingle Bells was written for Thanksgiving» (disputed), the first Russian region to meet the New
  Year (Kamchatka and Chukotka share UTC+12).

## 0.3.0 (December 2026) — what changed

Owner's requests: keep the screen awake during phone play; «Ва-банк» with any amount; questions with pictures; many
more questions; more kinds of rounds; 20 seconds for the one who buzzed first; «больше про технику».

### Keeping the TV awake (family-wide, kit 1.2)
`TV.init` now keeps the screen on while the app is in the foreground (Samsung: `tizen.power.request('SCREEN',
'SCREEN_NORMAL')` + `webapis.appcommon.setScreenSaver(SCREEN_SAVER_OFF)`, released on hide/exit; LG: appinfo
`screenSaverProperties.preferredType 2`). Details in kit/README.md. The quiz does nothing itself.

### «Ставка» (final) — any amount
Phones get «Ва-банк · N», «Половина · N» and «Своя ставка…» (a keypad, 0…N). N = everything the player has, but
**at least 300** (`Q.STAKE_FLOOR`): the 0.2 comeback rule (a low or zero score can still stake 300 for free) is
kept. A loss never goes below 0. No stake in time = 50 (or less if N is smaller). The TV shows WHO has staked
(«Ставки 2 из 4», ticks on the chips), the amounts only at the reveal («Ставки: Аня 1 240 · Борис 300 …»).
**Teams**: every member stakes from his/her own points and the team gets the average of its members' results — the
same rule as every other round (chosen over a «captain» so that nobody's phone is idle in the final).

### «Кто быстрее» — answer time
The first to press has `Q.cfg.buzzSecs` (Settings «Ответ в «Кто быстрее»»: 10 / 20 / 30, default 20): a big gold
countdown on the TV («на ответ») and a timer bar on that phone («У тебя 20 секунд»). Time over = wrong (−50, never
below 0), toast «Время на ответ вышло», and the buttons reopen for the others with **the question time that was
left when he pressed** (at least 5 s). The host can still pick the answer (or «Нет ответа») earlier.

### New round types (phone game, Settings / lobby «Раунды»: микс раундов (default) / классика / только вопросы)
| round | phone view | TV | scoring |
|---|---|---|---|
| Картинка | choice (4) | big picture left, answers right; effects: zoom-out from a detail, pixels → sharp (tiny canvas + `image-rendering: pixelated`, 6 steps), or none; attribution line for photos | 100 + up to 50 speed + streak; with an effect up to 50 more for speed |
| Правда или ложь | choice Правда / Ложь, 10 s, three statements in a row | big statement, two panels, votes | 50 + up to 30 for speed per statement |
| По порядку | `order` (4 items, shuffled, never already sorted) | four cards; at the reveal they slide to their places and show the values | 40 per item in place, +40 for all four (max 200) |
| Найди лишнее | choice (4) | as a question, explanation always | as a question |
| По подсказкам | choice (4) from the start; the prompt is updated with each clue | clues appear every 9 s with their prize | 150 / 100 / 60 by the clue on screen when answering (from the hub's `ms`), wrong 0 |
| Несколько верных | a fresh `choice` view per toggle: 6 options (✓ green = chosen) + «Готово (k)» | six tiles, counts per option | +40 per right, −30 per wrong, never below 0; exact set +60. Time-up takes the current choice |
| Дуэль | two random online players (from different teams if any) answer; the others bet on one of the two names | banner «Дуэль: A против B», no strip | right and faster 200, right but second 50, right bet 50. Team: points go to the team whole (like «Кто быстрее») |
| Буквы | `text` with `repeat` + `clear`, up to 5 tries | letter boxes; ~60% of the letters open one by one (never all) | 200 → 50 by letters opened; fuzzy match (case, ё/е, spaces and punctuation ignored; 1 typo in 5+ letters, 2 in 9+; alternatives) |

«Микс раундов» plan: question 1 is ordinary, then two of every three questions are special rounds drawn from a
shuffled deck of all ten kinds (no kind twice in a row), the last is «Ставка». Kinds without content are left out;
«Дуэль» needs two players (with fewer online at its turn it is played as a question). In the festive mode a kind is
used only if it has festive content (no pictures, no widening to other topics — checked in test_newyear).
Pictures are preloaded during the intro; a picture that fails or takes > 9 s is replaced by an ordinary question
(toast «Картинка не загрузилась…»). Hot-seat and «Вопросы дня» are unchanged (plain questions).

### Content (all original; counts after 0.3.0)
- Choice questions: **918** (0.2: 354) = 244 + 403 new general (≈ 37 per category) + **123 new technology**
  (category «Техника и технологии», now 180 + 2 number questions) + 150 festive (110 + **40 new**). 50 number questions unchanged.
- New round types (`src/extra.js`): Правда или ложь 141, По порядку 69, Найди лишнее 52, По подсказкам 52,
  Несколько верных 52, Буквы 57 (technology in each: 14 / 7 / 5 / 6 / 5 / 6).
- Pictures bundled (`src/images.js`): 135 = 64 flags (flag-icons, MIT; heavy SVGs of Spain, Mexico, Croatia, Serbia
  left out) + 34 country silhouettes (Natural Earth via geo's pre-projected paths; disputed outlines — Russia/Ukraine,
  China, India/Pakistan, Israel — deliberately not used) + 37 own drawings (clocks, counting, polygons, dice,
  road-sign pictograms, battery level, standard device icons). Wrong flag options prefer look-alike flags.
- Replaced one festive question that quoted a song line (y14, now asks for the song's title).

### Hub picture pack `quiz_images` (version 1, TTL 21 days)
Templates: landmarks («Что это?» + every second also «В какой стране?»), animals (species in Animalia, not birds,
not humans), birds, paintings by painters who died before 1900 («Кто автор?» + every second «Как называется?»),
dog breeds, cat breeds, mountains/volcanoes, musical instruments, technology (aircraft model Q15056995, automobile
model Q3231690, spacecraft Q40218, launch vehicle Q697175; Latin model names allowed here), dishes.
For every P18 file the Commons API is asked (`prop=imageinfo&iiprop=extmetadata|size|mime`, 50 titles per request):
kept only public domain / CC0 / CC BY / CC BY-SA (any version); skipped NonFree, any `Restrictions`, NC/ND, GFDL-only,
FAL, unknown, smaller than 360 px, CC BY without an author. The pack stores the file name, size, licence and the
author (HTML stripped, ≤ 60 characters). The TV loads `Special:FilePath/<file>?width=1280` (640 with «Фото с хаба:
экономное качество») and shows «Фото: <author>, <licence>, Wikimedia Commons» on the question and the reveal.
Family filter: Wikidata P180/P136 (nude, nudity, battle, death, war, murder) + a list of Russian word stems in labels
(«венер», «казн», «битв»…). Difficulty = sitelinks rank in thirds. One failing template keeps its previous items; fewer
than 60 items fails the build (`QUIZ_IMAGES_MIN_ITEMS` is a test hook). **The SPARQL and the Commons API calls have NOT
been executed** (blocked here); tested against `tests/fake_commons.py`. Most likely to need tuning on the first real run:
the transitive `wdt:P171+` paths for animals/birds (time-outs), `wdt:P279+ wd:Q34379` for instruments, the class ids of
the technology template, and the sitelink thresholds. Run: `python3 server.py --packs-dir <quiz/packs> --build-pack quiz_images`.

### 0.3 facts I was least sure of (checked where noted)
- «Бриллиантовая рука» is dated 1969 in «По порядку» (released 28 April 1969; checked on Wikipedia).
- МЭСМ first ran in 1950 near Kyiv under Sergei Lebedev (checked on Wikipedia).
- Ada Lovelace «first programmer» — the usual convention, phrased «кого считают».
- Japan «более 6000 островов» (official recount 2023: 14 125 — still true); Finland «больше 100 тысяч озёр» (≈ 188 000).
- Olympus Mons «самая высокая гора Солнечной системы» (Rheasilvia on Vesta is comparable; the usual answer).
- Hyenas: «из отдельного семейства» (no claim about closest relatives).
- «Москва слезам не верит» dated 1979 (released in 1980), «Пингвинёнок Лоло» 1986–1987.
- «Красная стрела» noted in the explanation of the «Сапсан» question, both are Moscow–Petersburg trains.
- Montgolfier 1783: the brothers' balloon carried the first people (Pilâtre de Rozier and d'Arlandes) — the question
  says «поднял людей в небо на воздушном шаре», answer «Братья Монгольфье».
- Statements of «Правда или ложь» about myths (vikings' horns, the Great Wall from the Moon, goldfish memory, 10% of the
  brain, bulls and red) follow the mainstream sources; the first computer mouse was wooden (Engelbart's 1960s prototype).
- Avoided: anything about the 2026 football World Cup result (unknown here), recently renamed capitals (Astana removed),
  record claims that change.

## Design decisions worth knowing

- **Team score = average of the members' points for each question** (a member who does not answer counts as 0),
  not the sum: teams are rarely equal (5 people → 3 vs 2, late joiners), and a sum would simply reward the bigger
  team. Exception: in «Кто быстрее» only one person can answer, so those points go to the team as they are.
  Individual scores are still tracked ("лучший игрок").
- Scoring: correct 100 + up to 50 for speed (hub's `ms`, in steps of 5) + streak bonus 10 per answer in a row
  beyond the first, max 50. «Ближе всех»: 150/100/50 by distance (equal distance = equal prize), +50 exact.
  «Кто быстрее»: +150, wrong / silent / time over −50 (never below 0) and the others may buzz again. «Ставка»: any
  amount up to max(own points, 300), a loss never goes below 0 (see 0.3.0 above). New round types: see the table above.
- Round plan «классика» (0.2): every third question from the 3rd is special, alternating «Ближе всех» / «Кто быстрее»;
  the last question is «Ставка» (8: c c N c c B c S). «Микс раундов» (default since 0.3) and «только вопросы» — above.
- In «Кто быстрее» nobody judges right/wrong: the player says the answer aloud and taps it on their own phone (1.1.0;
  the remaining options, as a `choice` view), or the remote picks the option the player said (or «Нет ответа»), and
  the game decides. No host role is needed, so phones alone never stall here.
- With more than 10 players the answer strip shows one light per player instead of names; name chips are never
  squeezed (extra chips fold into «+N»).
- Late joiners get «Игра уже идёт» and play from the next question. A player who taps «Выйти» stays in the table
  (greyed) during a game and disappears in the lobby. Kicking is available in the lobby only.
- Resume: the whole game state (plan with the prepared questions, index, scores, teams) is in `TV.store` `party`
  and is saved when a question starts and when it is scored. After a TV restart the home tile says «Продолжить
  игру…», the lobby re-attaches to the same room and continues **from the question that was interrupted**
  (that question is asked again from the start).

## What was verified in 0.3.0 (desktop Chromium, Playwright, TV page driven by keyboard only)

- `tests/test_engine.js` (node, 55 checks): data sanity incl. hostile SVG / paths, plans (classic, mix over 200 seeds,
  availability), every scoring rule, fuzzy matching, prepare(), photo URLs and attribution, settings migration.
- `tests/test_rounds.py` (214 checks, hub on 127.0.0.1:8805, TV + 4 iPhones, TV clock fixed to 1 July): a fixed plan
  with every new kind — hub photo with the pixel effect (Commons URLs routed to local PNGs), attribution on question
  and reveal, a broken photo replaced, a flag with the zoom effect; three «Правда или ложь» (one by time-up); «По
  порядку» arranged with the phone's arrows (200) and the shown order (partial); «Найди лишнее»; «По подсказкам»
  150/100/60; «Несколько верных» (exact, toggle off, partial, time-up); «Дуэль» with bets; «Буквы» (exact, a typo,
  wrong tries, out of tries); «Кто быстрее» with 10 s answer time running out and the rest of the question time;
  «Ставка» with ва-банк, a typed stake, a refused stake over the cap; layout checks on every screenshot.
- test_remote 200, test_party 288 (classic plan, new stake flow), test_many 36, test_newyear 244 (+ festive mix
  plans), test_pack 101 (+ the picture pack with fake SPARQL + fake Commons: licences, family filter, ambiguity,
  attribution, batching, failures, bundled pictures and round content). All pass; no console errors.
- Screenshots 50–62 (TV) and p51–p60 (phones) were looked at.

## What was verified in 0.2 (desktop Chromium, Playwright, TV page driven by keyboard only)

- `tests/test_remote.py` — 200 checks, no hub: every screen, focus-graph walk on every screen with focusables,
  hub-unavailable state, hub address editor, hot-seat for two teams (8 questions), solo win/record/reload, solo
  loss with a real time-out, Back/abandon flows, daily determinism across two browser contexts, daily record,
  no-repeat picking over the whole (usable) pool, long texts, only-hub network traffic, `.wgt` contents, ES5 check.
- `tests/test_party.py` — 286 checks, local hub on 127.0.0.1:8805, TV + 4 emulated iPhones: QR decodes (jsQR) to
  the join URL, join, kick with the remote, a full 8-question game through all four round types, phone reload
  mid-question, late joiner, time-out, scoring, podium, «Ещё игра», teams (phone picker + host move), TV reload
  and resume, pause menu, leaving, closing the room, hub killed and restarted with a room open, pack loaded from
  the hub.
- `tests/test_many.py` — 36 checks, 14 simulated phones with long names, 4 teams, scoreboard movement, final.
- `tests/test_pack.py` — 45 checks (see above; the bundled set incl. `newyear` passes the pack's validator).
- `tests/test_newyear.py` — 241 checks, the TV clock faked per browser context (19 Dec, 3 Jan, 1 Jul): tile and
  category visible in season, hidden in July with «авто», shown with «всегда», hidden with «выключен»; festive
  questions never picked when hidden; «Вопросы дня» identical with and without the mode; festive hot-seat preset
  (topics, «полегче», 12, stored profile untouched) and a full 8-question hot-seat game with festive easy/medium
  questions only; the category in the normal list; snow off/on (persisted over a reload); snow hidden on every
  question screen and shown on intros, scoreboards and the podium; snow layer behind the screens, no text, no
  blur, no canvas; a phone game through the hub (3 iPhones) with all four round types including a festive
  «Ближе всех», phone header «Новогодний квиз», «Ещё игра» keeps the mode, closing the room restores the normal
  settings; no console errors. Screenshots 70–79, p70–p73.
- Test fixes in 0.2.0: test_remote looked for `dist/PartyQuiz.wgt` (the id is `PartyQuizT`; now read from
  game.json), «2 из 11» is now «2 из N», the no-repeat check counts usable questions, and the hot-seat loop
  tolerates the reveal auto-advancing on a slow machine (it failed once in the unchanged 0.1.0 under load).
- Layout assertions on every screenshot: nothing outside the stage, no text under 28px, content not running into
  the key hints. All screenshots in `shots/` were looked at.

## Not verified / known issues (most important first)

0. 0.3: never run on a TV with many images: photo download time on the TV's network, the pixel canvas and the
   zoom transition (one transform transition per question) are assumptions; «Несколько верных» sends a new phone view
   per tap (fine on a LAN, ~100 ms per toggle).
1. Never run on the TV: remote key codes, WebAudio, CSS (`clip-path` beams, `background-clip: text` on the
   wordmark, CSS grid) and performance are assumptions about Tizen 10's Chromium. If `background-clip: text` is
   missing the wordmark falls back to plain white text.
2. The Wikidata queries are unexecuted (above).
3. (Fixed in 1.2.0: the pause freezes the answer countdown on the TV and on the phones.) After a resume the phone's
   timer bar is drawn against the longer total, so it starts shorter than full; the seconds are right.
4. After a TV restart the interrupted question is asked again (players have seen it; no points were given).
5. Ties are ordered by join order; the podium shows 1-2-3 even for equal scores.
6. (Fixed in 1.2.0: the hot-seat speed bonus counts the question clock, which is paused in the dialog.)
7. The hub address editor accepts only `IPv4[:port]` (no host names) — enough for a home LAN.
8. In «Кто быстрее» hint «1–4» maps to tiles labelled A–D.
9. `tests/` needs `npm install` in `tests/` once (jsqr + pngjs, MIT/MIT, dev-only, not shipped) for the QR check.
10. When the hub is absent Chromium logs the refused probe (`/health`, `/packs/quiz_questions.json`) as console
    errors; these two requests are the only network traffic and are unavoidable with `Party.available`/`Party.pack`.
11. Festive mode: the snow (42 transform-animated dots + 34 blinking bulbs) is cheap on desktop Chromium, but its
    cost on the TV is unmeasured; if it stutters, «Снег на экране: выключен» removes the flakes (the garland keeps
    blinking), «Новогодний режим: выключен» removes all of it.
12. The season is taken from the TV clock; a TV with a wrong date shows or hides the tile accordingly («всегда»
    / «выключен» override it).
13. Hot-seat in the festive mode uses the shared «Вопросов каждому» setting (default 6 × 2 players = 12).

## Licences

- Flags (src/img/flags/*.svg): flag-icons 7.9.0, MIT © Panayiotis Lipiridis (LICENSE-flag-icons.txt next to them).
- Country silhouettes (inline SVG in src/images.js): Natural Earth (public domain) via world-atlas 2.0.2, ISC
  © Mike Bostock — the projected paths come from geo/src/data-geo.js.
- Photos of the hub pack: loaded at run time from Wikimedia Commons, never bundled; licence and author shown.

- Own code and questions: the project's.
- `src/party.js`: copied unmodified from `party/party.js`; embeds qrcode-generator 2.0.4 © Kazuhiko Arase, MIT
  (header kept in the file).
- Wikidata content served by the pack: CC0.
- Dev-only test dependencies (not in the `.wgt`): jsqr (Apache-2.0), pngjs (MIT).
