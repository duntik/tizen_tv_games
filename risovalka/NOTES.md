# «Рисовалка» — notes

`id` RisovalkaG · version **1.0.0** (first standalone release, repo `duntik/tizen_game_doodle`, English name Doodle Party) ·
needs the party hub **1.2.0** (the `draw` view). Visual identity: a sketchbook on a night desk — cream ruled paper with a red margin, spiral rings, doodles in marker strokes, amber highlighter accent.

## English (BRIEF3, December 2026) — version 0.2.0

- kit 1.3 `TV.lang`: English on first launch, choice kept in `localStorage['tv.lang']`, `?lang=ru` for tests. Switch:
  «Language: English» in the home header (`TV.langButton`) and the last Settings row («Language / Язык»).
- English name **Doodle Party**; modes **Guess the Drawing** and **Telephone**; festive tile **Christmas Doodles**
  («Festive words and phrases — a surprise», no examples). Every TV string and every view text sent to phones has an
  English pair (`TV.L`); the hub room is opened in the TV language, so the phone page's own labels follow.
- English prompts, written by hand (not translated): `tools/words_src_en.py` → `src/words-en.js` (`RISO_WORDS_EN`) by
  difficulty — kids (easy) 129, base (everyday) 438, **hard (tricky) 128** (scenes and ideas: «Traffic jam»,
  «Message in a bottle», «Loch Ness monster»), festive 85, phrases 121 / kids 45 / festive 48. Synonyms and
  British/American spellings via `A|B` («Ladybird|Ladybug», «Torch|Flashlight»). The tricky set exists only in English
  (`Riso.SETS.hard`; the lobby cycles everyday → kids → tricky → everything; in Russian it is hidden).
- State per language: `prefs`, `stats`, `game`, `ink` get `-en` in English; New Year mode and snow are shared.
- Bug fixed on the way (both languages): a second lobby in the same session showed «Players · 3» without the player
  chips — the chip signature lived on the screen definition and survived the re-render (`self.sig = null` in render).
- Test hub port is now 8932 (was 8814). `tests/test_english.py`: 135 checks; `tests/test_engine.js` +11 English checks.
  Known flake under heavy machine load: «TV reload: Продолжить игру» in test_party/test_chain failed twice and passed
  on rerun (the hub resume request has a 4 s timeout in party.js).

## What it is
- **Угадай рисунок** (2–12 players): the artist picks one of three words on the phone (15 s, else the first one),
  draws it with a finger (60/80/100/120 s); the strokes appear live on the TV in an SVG sheet. Everybody else types
  guesses on their phone (multi-answer `text` view with `clear`). The TV feed shows wrong guesses, «— почти!» for
  close ones and «X угадывает! +N» for right ones (the word itself never). Letters open at 45 %, 65 % and 82 % of the
  time (max a third), «Подсказка» on the remote opens one more. Points: 100…300 by speed, +50 for the first guesser;
  artist +40 per guesser and +60 if everybody got it. The turn ends early when every online guesser has it.
  1–3 rounds (every player draws once per round). Reveal 8 s (OK = «Дальше»), then the next artist.
  Results: podium + gallery of the last six drawings.
- **Испорченный телефон** (3–12): own phrases or random ones; step 1 everybody writes, then draw ↔ describe in turns,
  each chain passes through every player once (`Riso.chainPlan`: one player per chain per step, never twice on the
  same chain). Drawing 60/90/120 s, caption 30/45/60 s. The describer sees the previous drawing on the phone (the
  hub's new `drawing` field). After the last step: the album on the TV, chain by chain, step by step (OK / ◀ ▶),
  «было → стало» summary, results list of all chains, «Смотреть альбом» again.
- **Новогодняя рисовалка** (tile from 1 Dec to 15 Jan by the TV clock; settings «авто / всегда / выключен», «Снег»):
  festive words for «Угадай рисунок», festive random phrases for «Испорченный телефон», holly-red accent with gold,
  garland and ~30 CSS snowflakes behind the content (transform only, pointer-events none). Tile description:
  «Праздничные слова и фразы — сюрприз» (no examples, as the owner asked).
- No daily mode: a party drawing game has nothing to be «the same for everyone today».
- Teams variant of the classic mode: **not built** (optional in the task).

## Content (all written for this game, bundled; `tools/words_src.py` → `tools/build_words.py` → `src/words.js`)
| list | entries | notes |
|---|---|---|
| base | 621 | easy/medium drawable nouns and short phrases: animals, food, home, tools, clothes, transport, places, professions, sports, fairy-tale characters, everyday situations |
| kids | 204 | the simplest things (кот, дом, солнце, мячик…) |
| ny | 108 | festive words |
| phrases | 127 | funny scenes for random-start chains |
| kidsPhrases | 45 | |
| nyPhrases | 52 | |

`"А|Б"` adds accepted synonyms (`Бегемот|Гиппопотам`, `Ёлка|Ель`). The generator rejects duplicates, non-Cyrillic
junk and entries over 40 characters; the engine test checks counts, uniqueness and a stop-list (alcohol, weapons,
blood, rude words). No pack: word lists are static reference material (BRIEF allows bundling them), so there is no
network at all on the TV except the hub.

Guess matching (`Riso.judge`): lower case, ё = е, everything but letters/digits ignored (spaces, hyphens), then
optimal-string-alignment distance: 0 typos for ≤ 4 letters, 1 for 5–8, 2 for 9+; the whole answer inside a longer
guess counts («большой снеговик»); up to 2 more typos, or most of the word, = «почти».

## Phones (hub 1.2.0 — this game's agent extended `party/`, see the hub README «draw»)
- artist: `choice` (3 words) → `draw` (word, timer, `button: false` — the TV ends the turn) → `message`.
- guessers: `text` with `repeat + clear` → `message` «Угадано!».
- chain: `text` (phrase) / `draw` / `text` with `drawing`, then `message` «Принято!».
- Live strokes: `onDraw` → `Party.ink.apply` + incremental SVG (`Sheet`: one `<path>` per stroke, new points
  appended as `L` segments). A gap in `rev` (TV reload, lost stream) → `room.sketch()` with the batches that arrive
  meanwhile buffered. A drawing not handed in is taken from the live copy or from the hub.
- View ids carry a per-game nonce, so a TV reload re-sends the same ids (the hub keeps timers and answers) and a new
  game never collides with an old one. While a saved game waits for «Продолжить игру», phones are left alone.
- Late joiners: classic — join as guessers at once; chain — «Партия уже идёт».
- Offline phones: still waited for 10 s (grace), then the round goes on without them.

## Persistence
`TV.store`: `prefs`, `stats` (games, drawings, best score), `nymode`, `snow`, `game` (the running game incl. scores
and chains), `ink` (finished drawings of the running game, cleared when it ends; a chain game of 8 players is roughly
100–300 KB). TV reload → home shows «Продолжить игру» → the game continues with the same room and players.

## Tests (now on port 8932 with a temporary hub; Chromium 1920×1080 for the TV, iPhone 390×844 with touch)
`tests/run_all.sh` (every suite, both languages; exits non-zero if one fails — it used to report only the last line of each):
- `test_engine.js` — 49 checks: matching (case, ё, spaces, hyphens, typos, «почти», short words), hints, scoring,
  word-list sizes/uniqueness/stop-list, dealing without repeats, chain plans for 3/4/7/10 players.
- `test_es5.js` — every TV script parses as ES5 (acorn), incl. the phone page script; `src/party.js` == hub 1.2.0.
- `test_offline.py` — 37: no hub, need-hub dialogs, how, settings, focus walks, Back/exit, no requests but the hub probe.
- `test_party.py` — 100: full classic game with 4 phones + a late joiner: real touch strokes, live on the TV, secrecy
  of the word, guess matching, scoring, early end, time-out, hints, phone reload mid-drawing, TV reload mid-drawing,
  skip with confirmation, results, «Ещё раз».
- `test_chain.py` — 75: chain game with 4 phones: phrases, drawing tasks routed correctly, a phone that dies
  mid-drawing (its strokes are kept), drawings shown on the describers' phones, phone + TV reload mid-step, album,
  results, replay.
- `test_newyear.py` — 47: season by pinned clock, «всегда»/«выключен», tile text without examples, festive look and
  snow, festive words/phrases, pause dialog, snow off.
Every screenshot also asserts the focused element carries the kit's highlight. Tests pin the page clock (Date shifted
to a fixed day) and shorten the timers through `window.RISO_TEST`.

## Not verified / known issues
- Nothing has run on the real TV or real phones. Touch drawing was tested with Chromium's emulated touch (CDP
  `Input.dispatchTouchEvent` → pointer events), not on iOS Safari / Android Chrome hardware.
- The tests are timing-sensitive under heavy machine load (several agents share this box): with load average > 20 the
  chain test once hit a step time-out; timers in tests were lengthened since.
- The TV keeps finished drawings in localStorage only for the running game; a very long chain game with many players
  and dense drawings could approach the TV's storage quota — the game then keeps playing from memory, but a TV
  restart in the middle would lose the album (not tested on the TV).
- Players are addressed without gender (names only); the album says «Аня рисует:», «Вика думает, что это:».
- A player can still write the word as letters on the drawing — that is a rule for people, not enforced.
- Teams variant of «Угадай рисунок» is not implemented.

## Repository layout (1.0.0)
`game.json`, `src/` (ships), `tests/` (`run_all.sh`, `screenshots.py` → `docs/screenshots/*.png` + `docs/preview.png`,
hub on 127.0.0.1:8934, English phone names), `tools/` (word lists → `src/words*.js`), `docs/`, `catalog/` (Apps2Samsung
manifest + PR text), `README.md` (EN + RU), `CHANGELOG.md`. `shots/` and `dist/` are build output. Test timers: the
word choice now gets 20 s in tests (was 6 s), so a loaded machine no longer misses the choose phase.
