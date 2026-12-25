# «Своя игра» — notes

Jeopardy-style quiz for the Samsung TV in the classic Russian format: a blue board, themes on the left and prices to
the right, phones as buzzers, a host who judges answers said aloud, «Кот в мешке», «Аукцион» and a final with stakes.
id `SvoyaIgra1`, version 1.0.0 (English + Russian), repository duntik/tizen_game_quizboard.

```
game.json  src/  packs/  tools/  tests/  docs/  catalog/  README.md  CHANGELOG.md  (+ shots/, dist/: build and test output)
src/engine.js    rules and state, no DOM (global Svoya; also loads in Node)
src/app.js       shared state: data sets, prefs, stats, New Year look, party hub, phone sync
src/play.js      game controller (timers, buzz, verdicts, cat, auction, final), phone views, the game screen
src/screens.js   home, how to play, settings, lobby, setup (no phones), rules, question sets, result
src/data.js      GENERATED bundled questions — edit tools/themes/*.txt and run tools/build_data.py
src/party.js     copy of ../party/party.js (unmodified)
packs/svoya_wikidata.py   hub pack: themes from Wikidata
packs/svoya_chgk.py       hub pack: «Своя игра» themes from db.chgk.info (home use only)
packs/svoya_siq.py        hub pack: the owner's own SIGame .siq packages from packs/svoya_siq/
```

Build: `python3 ../kit/build.py .` → `dist/SvoyaIgra1.wgt`. Dev: `python3 ../kit/build.py --dev .`, open `src/index.html`.
Tests: `sh tests/run_all.sh` (needs `npm install` in `tests/` once: acorn for ES5, jsqr + pngjs for the QR check).

## 1.0.0 — standalone repository (25 Dec 2026)

- Moves to its own repository `duntik/tizen_game_quizboard` (copied by `tools/export_game.py svoya …`): game.json has
  `name_en`, `description(_en)`, `repo`; README.md (English, then Russian), CHANGELOG.md, `docs/screenshots/` +
  `docs/preview.png` (made by `python3 tests/docs_shots.py`, hub port 8943, English player names, bundled themes only),
  `catalog/` (Apps2Samsung manifest, validated against packages.schema.json, and the pull-request text).
- Clean-up, no behaviour change: removed the old `dist/com.duntik.svoya.ipk` (built before the English version), the
  test screenshots of older runs, `__pycache__`; removed two unused engine functions (`auctionSet`, `roundOver`);
  `tests/run_all.sh` now prints every test's result and exits non-zero when one fails (before, `| tail -1` hid it).
  `test_party.py`: the false-start check accepts a lockout that already ran out on a slow machine (the 1 s window
  was missed under load; the button must then be live again).
- **Home use only, never in git or a release:** SIGame `.siq` files and anything built by `svoya_chgk`/`svoya_siq`.
  The cloud build skips both packs (cloud/packs.json). `tools/export_game.py --packs DIR` copies every pack JSON of
  this game found in DIR into `packs-data/` (shipped in the .tpk) — never point it at a folder that holds
  `svoya_chgk.json` or `svoya_siq.json`.
- Tests after the clean-up (25 Dec 2026): ES5 9, engine 90, pack 55; English: remote 97, newyear 31, sources 13,
  many 32, party 183; Russian: remote 97, newyear 31, sources 27, many 32, party 184; lang 24 — all passing.
  (test_party failed in both languages in the first run at «the early presser is still locked» while the machine
  was under heavy load — also before any change — and passed after the fix above, run alone.)

## Languages (0.2.0, December 2026)

English and Russian (kit 1.3 `TV.lang`: English on a fresh TV, the choice stored for all games in
`localStorage['tv.lang']`, `?lang=ru` for tests). English name: **Quiz Board** (wordmark «Quiz Board»; the show
format stays, the word «Jeopardy» is not used). Switch: the kit's `TV.langButton()` on the home screen (under «How to
play / Settings») and the «Language» row in Settings.
- All TV texts, dialogs, hints, how-to, settings, toasts, results and every phone view the game sends are in both
  languages (`A.L(ru, en)` in app/play/screens; engine texts — team names Red/Blue/…, round names, auction buttons,
  number format `1,500` — through `Svoya.setLang`). English ordinals for places («You are 2nd»).
- **English content was written for English-speaking players, not translated** (`tools/themes_en/*.txt` →
  `src/data-en.js`, built by `tools/build_data.py` with the same checks plus «no Cyrillic»): 34 regular themes + 12
  Christmas themes × 5 = 230 clues + 9 regular and 3 Christmas finals = **242 questions**. UK-friendly themes: World
  Capitals, Around the UK, Flags in Words, Wonders of the World, Islands, Planet Records, Ancient World, Inventors,
  Space, Chemistry Around Us, The Human Body, Numbers, Pixar and Disney, Fairy Tales, Children's Books, Harry Potter,
  Famous Writers, Film Quotes, Classical Music, Pop and Rock, Musical Instruments, Painters, Animals, Birds, Under the
  Sea, Cats and Dogs, Dinosaurs, Food Around the World, Sweet Things, Sport, Olympics, Board Games, One Word, Colours;
  Christmas: films, traditions, winter tales, the festive table, New Year around the world, snow and ice, winter
  animals, songs, Christmas around the world, presents, winter sports, festive numbers. Examples: «The capital of
  Wales.» → Cardiff; «The famous Scottish loch said to be home to a monster.» → Loch Ness; «In Scotland, New Year's
  Eve is called this.» → Hogmanay. Least sure (worth a glance): the tallest dog breed (Great Dane or Irish Wolfhound,
  both accepted), «A snowflake almost always has six sides», «The Snowman (1982) flies the boy to Father Christmas».
- Sources in English: «Our themes» and **Encyclopedia** (Wikidata, English); **the ЧГК base is not offered in English**
  (not requested at all); **SIGame packages are offered only if they contain no Cyrillic** (a package whose every theme is
  English); the source choice is stored per language (`prefs.sources` / `prefs.sources_en`).
- Pack `svoya_wikidata` (same pack, version 1): the queries return Russian and English labels (`OPTIONAL` blocks); the
  same 12 templates have English question texts and titles («World Capitals», «Who Wrote It?», «Films: Release Year»…);
  the English themes/finals are built from facts with English labels by the same rules and go to `themes_en`,
  `finals_en`, `title_en` in the same JSON. English answers: «French language» → also «French», currencies the last
  word, people the surname. `validate()` checks both languages. **Still not executed against the real Wikidata.**
- Tests: every browser test runs in both languages (`GAME_LANG=en|ru`), `test_sources` has an English branch (an English
  .siq package from `tests/fakes.py` is offered, the Russian ones and ЧГК are not, an English Wikidata game);
  `test_lang.py` covers default, switching from home and from Settings, persistence over a restart, `?lang=`
  override, English phone views and team names. Hub test port: 8942. Last results (25 Dec 2026): ES5 9, engine 90,
  pack 55; English: remote 97, newyear 31, sources 13, many 32, party 183; Russian: remote 97, newyear 31, sources 27,
  many 32, party 184; lang 24 — all passing (English party failed once, «cannot reach cell c-4-4», while two test
  suites ran in parallel; it passed when run again alone). English screenshots end in `-en.png`.

## How the game plays

- **Board**: 6 themes × 5 prices per round (100…500, round 2 ×2, round 3 ×3); «Короткая» 1 round × 5 themes,
  «Обычная» 2 × 6, «Длинная» 3 × 6. Themes are rows (as on the NTV show), prices are columns. The picker chooses
  on their phone (theme → price, «◀ Другая тема») or tells the host, who opens the cell with the remote.
- **Buzz**: the question is shown on the TV; the host reads it. Signal «Можно жать!» = OK on the remote, the host
  phone, or automatically after a reading time (setting). Before the signal the phone button says «Жди сигнала»:
  a press is a **false start** and locks that player for 1 s (setting «кнопка закрыта» instead disables the button).
  After the signal the first press wins: the hub stamps every event with its own clock and relays them in that
  order, so the earliest press by hub time is the one the TV sees first; later presses on the same view are ignored
  (or refused by the hub as stale once the view changed). Buzz window 5/7/10/15 s, answer timer 10/20/30 s (visual).
- **Verdict**: B (green) = верно (+price, that player picks next), A (red) = неверно (−price, scores go negative,
  the others may buzz again), C (yellow) = show the answer on the TV. Or a **host phone**: any player in the lobby
  can be made «ведущий» — that phone shows the answer (+accepted variants) and «Верно / Неверно», «Можно жать!»,
  «Дальше», «Продано!», final verdicts. Without a host phone the remote judges; after C (answer revealed) a wrong
  answer closes the question, because the others have seen the answer.
- **Кот в мешке** (one per round, never in the 100 column): a question from a theme that is not on the board, with
  its own theme announced; the picker hands it to another player (phone or remote), who must answer: ±price.
- **Аукцион** (one per round, other theme than the cat): the picker bids first (nominal or more), then the others
  from the lowest score; raise by one/two/five steps, all-in, or pass; a player whose score is not above the bid can
  only pass (or go all-in when it is higher); 20 s per turn (timeout: nominal / pass); the host can act for a player
  on the TV and stop it with «Продано!». The winner answers alone: ±bid.
- **Вопрос без риска** (only from SIGame packages, `sponsored`/`noRisk`): the picker answers, right = 2× price,
  wrong = 0.
- **Rounds**: «Конец раунда» screen with standings; next round is started by the lowest score.
- **Final**: everybody with a score above zero. Themes (up to 5 candidates) are removed in turn (lowest score first)
  on phones or with the remote; stakes 1…score on the phone keypad (min/max checked on the phone, a missing stake
  counts as 1, 30 s); the question appears on the TV, answers are typed on phones (45 s); the host judges each
  answer — the TV shows the typed text, the stake, the right answer and a fuzzy hint («Похоже на правильный
  ответ» / «Почти» / «Не совпадает»: ё=е, punctuation ignored, 1–2 typos allowed, surname inside a longer answer).
- **Without phones** («Без телефонов»): 2–8 colour teams (Красные, Синие…). The host reads, teams raise hands, the
  host presses the team's digit (1–8) or its button; cat/auction/final are entered on the TV (final stakes with
  ±/«Ва-банк» buttons, answers on paper). This mode is also the fallback when the hub is unreachable.
- **Pause** (Back): continue, «Поправить счёт» (± one step per player, for host mistakes), end the round / the
  game, «Выйти в меню» (the game is saved and offered as «Продолжить игру»).
- 2–8 players (a phone may be a team). Late joiners enter with 0. A player who leaves («Выйти») is removed; one
  whose phone is offline keeps their place (auction turns are skipped after 3 s offline).
- **Resume**: the game is stored in TV storage on every change; after a TV restart «Продолжить игру» reopens the
  same hub room (same code), scores and board; a question that was open for buzzing returns to «reading».
- Statistics: games played, right answers, record score (name, date). Used themes are remembered so the next
  games prefer fresh themes («Сыгранные темы — забыть» in settings).

## Content and sources (the important part)

### 1. Bundled: written for this game (CC0) — `tools/themes/*.txt` → `src/data.js`
**46 regular themes × 5 questions (230) + 12 New Year themes × 5 (60) + 14 + 5 finals = 309 questions**, each with
a short answer, accepted variants and, where useful, a comment for the host. Themes: Столицы мира, География
России, Флаги без картинок, Чудеса света, Острова, Рекорды планеты, Древний мир, Изобретатели, Космос, Химия вокруг
нас, Тело человека, Математика, Компьютеры, Растения, Наши мультфильмы, Pixar и Disney, Сказки, Сказки народов мира,
Советское кино, Голливуд, Кто это сказал?, Крылатые фразы, Русская литература, Гарри Поттер, Классическая музыка,
Звёзды эстрады, Песни из мультфильмов, Музыкальные инструменты, Художники, Животные, Птицы, Морские обитатели,
Кошки и собаки, Динозавры, Еда разных стран, Сладкое, Спорт, Олимпиады, Шахматы и игры, Слова на букву Ж, Одним
словом, Русский язык, Профессии, Цвета, Календарь, Транспорт. History is kept to the ancient world; quotes are
from films/cartoons/books only; no politicians, no alcohol, family-friendly.
Examples: «Столица Австралии: не Сидней и не Мельбурн.» → Канберра; «Её построил изобретатель Шурик…» → Машина
времени; «Человек, одинаково хорошо владеющий правой и левой рукой.» → Амбидекстр.
New Year themes (shown only in the New Year mode, the tile says just «Праздничные темы и финал — сюрприз!»):
12 themes about New Year films, traditions, winter tales, winter sport, the festive table, New Year around the world,
songs, snow, winter animals, winter heroes, «arithmetic» and presents; 5 New Year finals.
`tools/build_data.py` checks: 5 questions per theme, unique ids/titles, Russian text, lengths, no duplicate answer in
a theme, balanced quotes, ≥ 40 regular and ≥ 6 festive themes.

Facts were written from memory and kept to well-known, stable facts; records that change (sport champions etc.)
were avoided (e.g. no «most World Cup wins» final — the 2026 result could tie it). **Least sure — worth a glance:**
- «Облака — белогривые лошадки» is from «Трям! Здравствуйте!» (1980) — I am fairly but not completely sure.
- Year of the Goat/Sheep starts on 6 Feb 2027 (Chinese New Year date).
- «Сапсан … больше чем до 300 км/ч» (figures quoted range 320–390 km/h); «колибри не больше шмеля» (bee hummingbird).
- «Сфинкс — названа в честь египетской статуи» (the breed name is commonly explained this way).
- Steinitz as the first official world chess champion (1886) — standard, but «official» is sometimes debated.
- «Лиственница — единственное хвойное дерево наших лесов, сбрасывающее хвою» (true for Russian forests).
- In «Щелкунчик» the girl is Мари in Hoffmann, Маша/Клара on stage — all three accepted.
- «Элементарно, Ватсон!» — the exact phrase is not in Conan Doyle; the comment says so.

### 2. Hub pack `svoya_wikidata` (Wikidata, CC0) — `packs/svoya_wikidata.py`
12 templates: столицы, «чья это столица», авторы книг, год выхода фильма, режиссёры, химические элементы по символу,
единственный официальный язык страны, валюты, композиторы опер, авторы картин, высочайшая точка страны, горные
вершины (height + range → name). A fact is used only when the item has exactly one value, both labels are Russian,
the question does not give the answer away, and no two items share a title. Facts are ranked by Wikipedia sitelinks
(elements by atomic number): the ranked top-150 is cut into five bands and each theme takes one fact per band, so
100 = famous and 500 = rare. Up to 6 themes per template + one final per template; person answers also accept the
surname, languages/currencies the short form. `validate()` rejects wrong shape, Q-ids as answers, duplicates.
**The real SPARQL has NOT been executed** — query.wikidata.org is blocked here (403). Tested with canned rows through
the hub's own `--build-pack` with `--sparql-url` pointing at `tests/fakes.py`. On the home server run once:
`python3 server.py --build-pack svoya_wikidata --out /tmp/sw.json` and look at the themes.

### 3. Hub pack `svoya_siq` — the owner's own SIGame packages
SIGame (Vladimir Khil, github.com/VladimirKhil/SI, software under MIT) stores a game in a `.siq` ZIP with
`content.xml` (schema `assets/siq_5.xsd`; older packages use the v4 `<scenario><atom>` form). Packages on the SIGame
site / SIStorage are written by many different people and carry **no common licence** — so nothing is downloaded
or bundled here. Put your own downloaded packages into `packs/svoya_siq/` on the home server (or set
`SVOYA_SIQ_DIR`); the hub converts them every 15 minutes (or `POST /packs/svoya_siq/rebuild`). Text questions are
converted (v4 and v5; `say` atoms count as text; anything after a `marker` is the answer side); questions with a
picture/sound/video/html item on the question side are **skipped and counted** («без N вопр. с картинками/звуком»
on the TV); `cat/bagcat/secret*` → «Кот в мешке» with its theme and price, `auction/stake` → auction,
`sponsored/noRisk` → no-risk, `secretNoQuestion` (a gift) dropped; the `final` round → the package's finals; extra
right answers become accepted variants; info/comments → host comment; global authors resolved. A package is played
**as written** (its rounds, round names, themes up to 8, prices up to 7 per theme, specials, final). Broken files
are listed in the pack's `errors`, not fatal. Tested on small v5 and v4 packages generated by `tests/fakes.py`.

### 4. Hub pack `svoya_chgk` — «Своя игра» themes from the ЧГК question database (home use only)
db.chgk.info («База вопросов Интернет-клуба „Что? Где? Когда?“») has a public XML endpoint used by many open-source
projects: `/xml/random/…/types5/limit100` (type 5 = «Своя игра»; e.g. github.com/Hypnosphi/svojak). Its licence
(https://db.chgk.info/copyright, text as quoted in github.com/evrog/Russian-QA-Jeopardy LICENSE) allows using the
questions «для тренировок и проведения турниров местного характера» with the source named by full URL, and
forbids changing the questions and any commercial use; some authors' questions are CC BY-NC-ND 4.0 / CC BY-ND /
BY-NC-SA. So: the pack runs only on the home server for family games, keeps question/answer/comment texts verbatim
(only splits a theme into its numbered questions), stores the **full tour URL and authors** with every theme and the
TV shows that line under each question, skips themes with pictures/handouts, and must not be redistributed.
Two random batches per build (TTL 3 days), new themes added to the collected ones (≤ 400). The hub's `ctx` has no
helper for XML, so this pack does its own HTTP (hub User-Agent, timeout, 3 retries). Not reachable from here;
tested against canned XML in the database's format. **If you do not want it, do not copy this file into the hub.**

### Not used, and why
- **gotquestions.online** («Есть вопросы?», the newer ЧГК base): default licence CC BY-NC-ND 4.0 plus «использование
  без разрешения авторов запрещено»; no documented public API → not used (scraping it would not respect that).
- **Open Trivia DB**: CC BY-SA 4.0 but English only; translating would be a derivative work and machine-translated
  questions are exactly what the owner does not want.
- Bundling any third-party pack (SIGame, ЧГК) into the `.wgt`: not allowed by their terms / unclear licences.

## Data shape (version 1, the same for bundled data and all packs)
```
{version: 1, source, title,
 themes: [{id, title, cat, ny?, grp?, src?, qs: [{q, a, alt?, c?, p?, kind?: 'cat'|'auction'|'norisk', ct?}]}],
 finals: [{id, title, cat, ny?, pkg?, src?, q: {q, a, alt?, c?}}],
 packages?: [{id, title, author, src, skipped, rounds: [{name, themes: [themeId]}], finals: [finalId]}]}
```
`Svoya.normalize()` re-checks everything on the TV (lengths, kinds, prices) and drops junk; the TV asks
`Party.pack(name, null, cb, {version: 1})` for the three packs (hub → TV cache → nothing).

## Phone views used and hub limits worked around
`lobby`, `message`, `choice` (picker: themes then prices; cat target; auction bids; final theme removal; the host
phone), `buzzer` (reading / open / false start), `number` (final stake, min 1 max score), `text` (final answer).
- One answer per view id → every step uses a new key (seq/attempt/false-start counters) and ids carry a per-page
  nonce, so a TV reload never collides with old answers.
- No local countdown on phones → views carry `timer` (buzz window, auction turn, stake, final answer).
- `choice.prompt` loses line breaks → host texts are single lines («вопрос — Ответ: …»).
- A view re-sent with the same id keeps its timer; a TV send may still be on its way when a phone answers — the hub
  then answers `stale`; the phone gets the new view a moment later.
- `ctx.get_json` only parses JSON → `svoya_chgk` fetches XML itself (suggestion: a `ctx.get_text()` helper).

## What is verified (Chromium via Playwright, 1920x1080, page from file://, TV driven by the keyboard only)
Last run (22 Dec 2026), 507 checks, 0 failed:
- `test_es5.js` 8 — every TV script parses as ES5 (acorn).
- `test_engine.js` 79 — data, boards (prices, specials placement, cat from an unused theme, fresh themes first,
  festive boards, one theme per pack template), buzz/lockout rules, negative scores, peek, cat, auction (order,
  auto-pass, all-in), rounds, final (finalists, removal order, stake clamping, offline finalist, judging), late
  joiner/leaver/host, packages (prices, no-risk ×2, cat theme), fuzzy matching, season dates.
- `test_pack.py` 46 — the three packs through the hub's own `--build-pack` with fakes (rejections, ranking,
  verbatim ЧГК texts + URLs, accumulation, unreachable source keeps the old copy, .siq v4/v5/broken files).
- `test_remote.py` 97 — no hub: full short game with the remote (digits, verdict keys, peek, cat, auction,
  pause → menu → reload → resume, score fix, final with stakes on the TV, result), how-to, settings, exit dialog;
  network: only `/health` and the three pack URLs.
- `test_newyear.py` 31 — tile on 1 Dec…15 Jan only, «всегда»/«выключен», surprise description, snow layer behind
  content, festive game = 12 New Year themes + New Year final first, normal game in season without them, snow off.
- `test_sources.py` 27 — SIGame package as written (rounds, prices, cat «Котики» 250, no-risk, auction, final),
  ЧГК-only game with the source URL under the question, Wikidata-only game, cached pack when the hub is gone.
- `test_many.py` 32 — 8 simulated players with long names + a host phone: lobby, board, buzz, two-column break,
  final with 8 finalists (stakes/answers as events, a missing stake = 1), result; layout checks everywhere.
- `test_party.py` 187 — real hub on 127.0.0.1:8810 + TV + 4–5 emulated iPhones: QR decodes, host phone, picking
  from the phone, false start → lockout across the signal, first press wins (hub order; the later raw press is
  refused as stale), verdicts from host phone and remote, timeout, negative scores, cat via phone, auction via phone
  and TV, phone reload, late joiner, TV reload → resume (same room/board/scores), score fix, round 2 (×2, lowest
  picks), final (removal from phone and TV, keypad stakes with max check, typed answers, fuzzy hints, verdicts),
  result, «Ещё игру», focus walks on every screen, text ≥ 28 px, nothing outside the stage, no console errors.
Screenshots in `shots/` (TV 01–74, phones p01–p21), all looked at; layouts were fixed after looking (answer bar,
peek line, auction timer, final status grid, 8-player break, how-to footer, phone false-start label).

## Not verified / known gaps
- Nothing ran on the real TV or real phones; vibration and touch latency on real phones are untested.
- The Wikidata queries and the db.chgk.info endpoint were never reached from here (see above).
- Fairness is «first by hub time»: a phone on slow Wi-Fi is disadvantaged by its own network latency; there is no
  per-phone latency compensation.
- The auction is a simplified SIGame-style auction (fixed raise steps of 1/2/5 × the round step, no free amount).
- SIGame packages with mostly media questions become thin or empty (they are skipped, not played).
- No daily mode (it does not fit a host-led party quiz).
