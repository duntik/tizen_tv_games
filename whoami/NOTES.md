# «Кто я?» — notes

Party game for the Samsung TV: everybody gets a secret identity shown on their **phone held to the forehead**
(screen facing out), everybody else sees it, you ask yes/no questions and guess who you are. Phones are required
(party hub); the TV is the host, the scoreboard and the remote-controlled referee.

```
game.json       id KtoYaGame1 (10 chars, never change), name/name_en, version, descriptions, repo
README.md CHANGELOG.md   for the repository (English, then Russian)
src/engine.js   rules and state, no DOM (global Who; also loads in Node)
src/game.js     screens, remote, phones (party hub), storage, New Year mode
src/cards.js    GENERATED card sets — edit tools/cards/*.txt, tools/cards_en/*.txt and run tools/build_cards.py
src/party.js    copy of ../party/party.js (unmodified); tvkit.* copies of ../kit
packs/whoami_cards.py   hub pack (Wikidata famous people, optional)
tests/          run_all.sh (both languages) + test_*.py/js, docs_shots.py (README screenshots), package.json
docs/           screenshots/*.png for the README, preview.png for the Apps2Samsung card
catalog/        Apps2Samsung manifest + pull request text
shots/ dist/    test screenshots / build output (not in the repository)
```

Build: `python3 ../kit/build.py .` → `dist/KtoYaGame1.wgt`. Dev: `python3 ../kit/build.py --dev .`, open `src/index.html`.
Tests: `sh tests/run_all.sh` (runs `npm install` in `tests/` on the first run: jsqr + pngjs for the QR, acorn for the ES5 check).

## Research (how the originals work → what was picked)

- **Hedbanz** (Spin Master): a card in a headband; players ask yes/no questions, there is a sand timer per turn; a
  correct guess lets you draw the next card; a player who is stuck may swap the card for a penalty.
  ([officialgamerules.org/game-rules/hedbanz-rules](https://officialgamerules.org/game-rules/hedbanz-rules/))
- **«Кто я?» / «Угадай, кто я»** (the Russian party classic with stickers on the forehead): the usual house rule is
  «“да” — спрашиваешь ещё, “нет” — ход переходит к соседу»; the first to guess wins, or fewer questions = better;
  for 7+ players a time limit per turn or teams; for kids — simple themes; typical themes: famous people, film and
  cartoon heroes, animals, objects. ([media.halvacard.ru/entertainment/igra-v-kto-ia](https://media.halvacard.ru/entertainment/igra-v-kto-ia))
- **Heads Up!** (app): one player holds the phone to the forehead, the others explain the word, 60 s, tilt down =
  correct, tilt up = pass, as many as possible; teams take turns and points are tallied when time runs out.
  ([wikiHow «Play Heads Up!», mirror at wiki.gameproshop.net](https://wiki.gameproshop.net/content/wikihow_en_maxi_2023-03/Play-Heads-Up!))

Picked: «По кругу» (the Russian classic rule, with an optional turn timer and a question counter), «Все сразу»
(free-for-all, optional «бесконечный» variant with a new card after each guess and a round timer — Hedbanz-like),
«Быстрый раунд» (Heads Up: 45/60/90 s, 1-3 laps, solo or 2/3 teams; buttons instead of tilting). Hints with a
point cost replace Hedbanz's paid card swap. Scoring by order of guessing (first of N gets N points).

## How the card is kept secret (the core requirement)

- A player's card is put on their phone only after a «Подними телефон ко лбу» screen + 3-2-1 countdown
  (one phone view per second; every new view makes the phone vibrate, which helps when it is already on the forehead),
  shown for the chosen time (5/10/15/20 s) with a countdown bar, then replaced by a view that does not contain it.
  Tests check the card text is absent from the phone DOM before and after the window (also after a phone reload).
- The TV never puts an unknown card into its DOM: not on the board, not in menus, not in the deal or in the check.
  Cards appear on the TV only at reveal moments (that player guessed or gave up, quick-round review after the turn,
  end of round). Tests scan the TV DOM for every unguessed card on every step.
- During a check («Я знаю!») the *other* players' phones show the claimant's card so they can vote — never the
  claimant's own phone.
- TV reload: until the game is resumed the phones get the lobby view (no card); on resume every phone gets its
  hidden view (a card that was being shown at the moment of the reload disappears — it can be shown again).
- «Показать ещё раз»: TV (OK on a player → menu, or C/yellow = everybody), the player's own phone («Покажите меня
  ещё раз»), or another phone in classic mode («Напомнить, кто <ходящий>»).

## Content

Bundled `src/cards.js` (715 cards, 10 sets; every card has a short hint; CC0, written for this game):

| set | cards | examples |
|---|---|---|
| Мультики и сказки | 101 | Чебурашка, Кот Матроскин, Ёжик в тумане, Шрек, Губка Боб, Маша, Лунтик, Крош |
| Кино и книги (героев) | 61 | Шерлок Холмс, Гарри Поттер, Остап Бендер, Штирлиц, Мистер Бин, Хатико, Дон Кихот |
| Знаменитости | 75 | Пушкин, Гагарин, Эйнштейн, Менделеев, Чайковский, Ван Гог, Месси, Чаплин |
| Животные | 79 | Кошка, Жираф, Ленивец, Хамелеон, Мамонт, Единорог |
| Профессии | 72 | Врач, Пожарный, Космонавт, Фокусник, Археолог |
| Еда | 70 | Борщ, Пельмени, Шаурма, Сгущёнка, Холодец |
| Предметы | 74 | Пульт, Утюг, Кубик Рубика, Метла, Корона |
| Детский (простой) | 61 | Мячик, Солнце, Зайчик, Морковка, Колобок |
| Супергерои и игры | 46 | Человек-паук, Тор, Марио, Соник, Пикачу, Крипер, Леди Баг |
| **Новогодний** (seasonal) | 76 | Дед Мороз, Снегурочка, Санта-Клаус, Рудольф, Гринч, Щелкунчик, Снежная королева, Кай, Герда, Морозко, Настенька, Олаф, Эльза, Кевин («Один дома»), Женя Лукашин, Ипполит, Огурцов, Бадди («Эльф»), Пряничный человечек, Оливье, Бенгальский огонь, Куранты, Снежный шар, Снегирь, Песец |

Each card: `t` text, `s` optional clarification shown under it to the others («Волк» + «Ну, погоди!»), `h` hint,
`c` category (overrides the set's «Ты — …» line for the first hint). Hints: 1) category, 2) the card hint,
3) first letter + number of letters/words; each costs 1 point. `tools/build_cards.py` rejects a hint that contains
a stem of the answer, duplicates in a set, non-Russian or overlong text. Mixed sets are de-duplicated (Умка, Эльза
are in two sets). Cards are not repeated within a session (TV memory).

Facts in hints were written from memory and kept to well-known, stable facts. Places I changed or dropped while
checking myself: removed an invented quote for Матроскин; replaced «Как надоели мне ваши шуточки» with the real
Ипполит line «Какая гадость эта ваша заливная рыба!»; dropped claims about who dressed as whom in «Ну, погоди!»
(new year episode) because I was not sure; spider ≠ insect fixed; Терешкова/Карпов/Роднина left out (current
politicians), as are all politicians in office and controversial figures. Less certain hints worth a glance:
Огурцов («хотел вместо карнавала лекцию»), Ломоносов («пешком пришёл учиться в Москву» — he went with a fish
convoy, popularly «пешком»), Лев Яшин «Чёрный паук», Мохаммед Али quote wording.

**Hub pack `whoami_cards`** (`packs/whoami_cards.py`, same shape, version 1): adds «Знаменитости+» — people who died
before 2000 with a cultural/scientific occupation (writer, poet, composer, painter, scientist, explorer, astronaut,
actor, athlete), no office holders/politicians, ranked by Wikipedia sitelinks (≥ 110), up to 160 cards, hint =
occupation. `validate()` rejects wrong shape/version, sets under 40 cards, non-Russian labels, duplicates.
**The real SPARQL query has NOT been executed** — query.wikidata.org is blocked here (403 from the proxy). It was
tested against canned rows through the hub's own `--build-pack` CLI with `--sparql-url` pointing at a fake
endpoint, and end-to-end (running hub builds it, TV loads it, then uses the cache). To use it: copy
`packs/whoami_cards.py` into the hub's `packs/` and run
`python3 server.py --build-pack whoami_cards --out /tmp/w.json` once; check the names are family-appropriate and
tune `MIN_LINKS` if there are too few/many. Wikidata data: CC0.

## Phone views used, and hub limits worked around

The phone page is the hub's universal page; the game cannot change fonts or colours there. Used views:
`lobby`, `message` (raise prompt with the countdown digit in the round badge, results, hints), `choice`
(the hidden screen with up to 5 buttons, votes), `card` (the forehead card; word auto-sized up to 120 px).

- No local countdown on the phone → the TV sends one view per second (↑, 3, 2, 1). The latency of one hub round trip
  (local: ~5 ms) is the only jitter.
- A view's `timer` locks the view with «Время вышло» when it runs out, it does not hide anything → the TV replaces
  the card view itself; the card's timer bar is only a visual countdown.
- The `card` view always shows a warning strip; its text was replaced: «Сам не подглядывай!» (forehead),
  «Экраном к друзьям!» (quick round guesser), «Объясняй, не называя слово» (explainers).
- `choice` prompt text does not keep line breaks (`.q` has no `pre-line`), so phone texts are single paragraphs.
- One answer per view id → every handled tap gets a fresh view id so buttons work again; ids carry a random
  per-page nonce so a TV reload never reuses an id the hub already has an answer for.
- The quick round sends the same card view id to the guesser and the explainers, so only the first ✓/skip per word
  counts (the others are stale).

## What is verified (Chromium via Playwright, 1920x1080, page from file://, TV driven by keyboard only)

- `node tests/test_engine.js` — 91 checks: data (715 cards, sizes, uniqueness), season dates, classic turns («да»
  keeps / «нет» passes, offline players skipped), claims and majority votes, scoring and hint costs, give up, end of
  round, standings, no repeats next round, late joiner/removal, free + endless, quick round with teams (turn order,
  marks, the word on screen at time-out does not count, corrections, late joiner, team switch, JSON round trip).
- `node tests/test_es5.js` — 5 files parse as ES5 (acorn).
- `python3 tests/test_party.py` — ~225 checks, real hub on 127.0.0.1:8962 (English run) / 8963 (Russian run) (temp state), TV + 4-5 emulated iPhones:
  QR decodes to the join URL; distinct cards; raise → 3-2-1 → card → hidden, DOM checks on phones and TV; classic
  turns with phone «Да», GREEN/RED keys; hint and cost; show again from TV, from own phone, «Напомнить» from another
  phone; correct guess by majority vote, wrong guess, host verdict with GREEN; late joiner; phone reload (also
  during a show); TV reload → «Продолжить игру» → same room and state; kick; host confirm/give-up → result,
  podium, cards revealed; «Ещё раунд» (no repeats, totals); pause → end; free mode with endless cards; quick round
  with 2 teams (✓ from teammate phone, skip from guesser phone, OK/▶ on the remote, review correction, team
  scores); focus walk on every screen; no text under 28 px; nothing outside the stage; no console errors.
- `python3 tests/test_many.py` — 42 checks with 12 simulated phones and long names (lobby, deal, board, claim via
  the hub API, 6-of-11 vote, result in two columns, quick round with 3 teams, moving a player between teams).
- `python3 tests/test_newyear.py` — 55 checks: tile visible 1 Dec – 15 Jan only (6 dates), «Новогодний режим»
  авто/всегда/выключен, «Снег» on/off, festive lobby (New Year set preselected, snow layer behind content,
  pointer-events none, nothing covered), festive set offered (not preselected) in a normal game in season, a short
  festive game with 3 phones (all cards from the New Year set, ❄ in the phone header), festive result.
- `python3 tests/test_offline.py` — 34 checks with the hub unreachable: home explains that phones are needed, tiles
  open a «Нужны телефоны» dialog with a re-check, how-to/settings/exit flows, focus walks, only `/health` and the
  pack request hit the network.
- `python3 tests/test_pack.py` — 25 checks: pack build/validate on canned rows, hub CLI with a fake SPARQL endpoint,
  TV loads the pack from a running hub and later from its cache.
- Screenshots in `shots/` (TV 01–77, phones p01–p70), all looked at.

## Not verified / known gaps

- Nothing was run on the real TV or on real phones. Vibration on new views depends on the phone (iOS Safari ignores
  `navigator.vibrate`).
- The Wikidata pack query was never run against the real service (see above).
- The phone page cannot make the card text bigger than 120 px or change the card colours; from across a room a
  long name on a small phone is readable but not huge.
- Players who join during the quick round only explain until a later turn picks them (they are appended to the
  smallest team / the rotation).
- «Да/Нет» taps from several phones within 1.5 s count as one question — two quick real questions in a row would
  also merge.

## Languages (BRIEF3, December 2026)

- English and Russian. First start = English (kit 1.3 `TV.lang`, shared by all games); `TV.langButton()` in the
  header of the home screen and in Settings (second row). OK saves and reloads. `?lang=ru|en` overrides (tests).
- All strings via `TV.L(ru, en)` (TV, phone views, how-to, settings, toasts, results; engine.js mode names, team
  names, hint lines «First letter: “S”. The answer has 5 letters.»). English plurals and ordinals.
- Content: `tools/cards_en/*.txt` — 612 English cards in the same 10 set ids (Cartoons and fairy tales 77, Films and
  books 53, Famous people 60, Animals 66, Jobs 62, Food 61, Things 69, Little ones 59, Superheroes and games 43,
  Christmas 62), internationally known, every card with a hint; written for this game (CC0). `build_cards.py` builds
  them into `WHOAMI_CARDS.en.sets` (same shape) and checks: Latin text, hint does not contain the answer.
  Dropped while checking: Valentina Tereshkova (current politician), Michael Jackson; Napoleon's hint is not "short".
- Pack `whoami_cards` (same pack): the query also asks for the English label (`OPTIONAL ?pEn`); a card gets `t_en`,
  `h_en` ("by profession: writer"), the set `title_en` / `about_en`. In English the game plays only the cards that
  have `t_en`. `validate()` rejects a Cyrillic/odd English label. Tested with canned rows and a fake SPARQL endpoint
  (port 8968/8967); **the real query has still not been executed** (query.wikidata.org blocked here).
- Tests: `tests/run_all.sh` runs everything with `GAME_LANG=en` (hub 8962) and `GAME_LANG=ru` (`?lang=ru`, hub 8963).
  `test_offline.py` has the language checks. Screenshots `shots/en-*.png`, `shots/ru-*.png`.

## Release 1.0.0 (December 2026, BRIEF4)

- Repository `duntik/tizen_game_whoami`, English name «Who Am I?». `README.md`, `CHANGELOG.md`, `docs/`, `catalog/` added.
- Clean-up: removed the old LG `.ipk` from dist/, `__pycache__`, the folder's own `.gitignore` (the repository one
  covers node_modules); `run_all.sh` exits 1 when a test fails.
- Text fix: the phone button «Remind me who X» now reads “Remind me who X is”.
- `python3 tests/docs_shots.py` (hub on port 8966) makes `docs/screenshots/*.png` and `docs/preview.png` with English
  player names. Re-run it after visual changes.
