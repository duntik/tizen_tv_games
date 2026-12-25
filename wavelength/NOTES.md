# «Одной волной» — notes

A guessing game on a spectrum for the Samsung TV (English name «Same Wavelength»). A card has two ends («Холодное ↔ Горячее»). A hidden target sits
somewhere on a 0–100 dial; only the psychic sees it. The psychic says one clue aloud, the team turns the needle, the
other team bets «левее/правее», the shutter swings open, and the bands score 4 / 3 / 2.

```
game.json  src/  tests/  docs/  catalog/  shots/ (test output)  dist/VolnaGame1.wgt
src/engine.js   rules and state, no DOM (global Volna; also loads in Node)
src/game.js     screens, dial, remote, phones (party hub), storage, New Year mode
src/cards.js    the card sets (hand-written); src/cards-en.js the English decks
src/lang.js     EN/RU shim over the kit's TV.lang / TV.L
src/party.js    copy of ../party/party.js (unmodified)
```

Build: `python3 ../kit/build.py .` → `dist/VolnaGame1.wgt`. Dev: `python3 ../kit/build.py --dev .`, open `src/index.html`.
Tests: `sh tests/run_all.sh` (run `npm install` in `tests/` once to get acorn, jsqr and pngjs). The tests use ports 8972 (en) and 8973 (ru).

## Release layout (BRIEF4, December 2026)
Version 1.0.0, the first standalone release; the game moves to `duntik/tizen_game_wavelength` (copied there by
`tools/export_game.py wavelength`). Layout: `game.json` (id, names, version, one-line descriptions, repo), `src/` (what
ships), `tests/` (`run_all.sh` runs everything in both languages and exits non-zero on a failure; `screenshots.py`
remakes `docs/`), `docs/` (README pictures and the catalog preview), `catalog/` (Apps2Samsung manifest + PR
text), `README.md` (English, then Russian), `CHANGELOG.md`, this file. `shots/` (test screenshots) and `dist/` are
build output and are not exported. `tests/test_es5.js` checks every `src/*.js` and finds acorn in `tests/node_modules`
(`npm install` in `tests/`), NODE_PATH or `/opt/node-tools`.

## Languages (BRIEF3, December 2026)
English (the first-launch default) and Russian. The choice is the kit's (`TV.lang`, `localStorage['tv.lang']`, kit 1.3);
`src/lang.js` is a thin shim loaded right after tvkit.js that exposes `LANG`, `L(ru, en)`, `setLang()`, `langButton()`
and forwards to `TV.*` (it only does the work itself with an older tvkit.js). Every TV string, every phone view text,
how-to, settings, toasts and results go through `L('…', '…')`; English plurals are `n === 1 ? one : many`
(`Volna.plural`). Switch: `TV.langButton` in the home header (next to the hub chip) and a «Language / Язык» row at the
top of Settings. The room is created with `lang: LANG` (party.js 1.3), so the phone page labels follow the TV.
English name: **Same Wavelength** (team names Long Wave / Short Wave, LW / SW).
- English cards: `src/cards-en.js` (`VOLNA_CARDS_EN`, same set ids): classic 277, kids 75, festive 57 (Russian: 263 /
  75 / 54). Written as natural English pairs, not translations (e.g. «Not a biscuit ↔ Definitely a biscuit»,
  «Normal ↔ Very British», «Worth queueing for ↔ Not worth the queue»; kids «Sleepy ↔ Full of beans»). Festive tile
  text: «Festive scales — a surprise». A saved game from the other language gets its current card relabelled from
  this language's deck (same set:index key).
- Tests run in both languages: `TEST_LANG=en|ru` (ru adds `?lang=ru`), screenshots in `shots/en/` and `shots/ru/`,
  hub ports 8972 (en) / 8973 (ru). `tests/test_lang.py`: English on first launch, switch from home and settings with
  the remote, kept across reloads and a new page, `?lang=ru` forces Russian. `test_engine.js` also checks the English
  decks (counts ≥ Russian, Latin only, ≤ 30 chars, no repeats) and English engine texts.

## Rules as implemented (researched: official rulebook summaries on geekyhobbies.com and gamerules.com, review on meeplelikeus.co.uk)

- Dial 0..100, target integer 2..98, so the 4-point band is always fully on the dial. The physical game re-spins the target when it is not.
  Bands: |needle − target| ≤ 2 → 4, ≤ 6 → 3, ≤ 10 → 2. A needle on a band border gets the higher band.
- **Two teams** («Длинная волна» amber / «Короткая волна» teal). Turns alternate. Inside a team the psychics rotate, and offline phones are skipped.
  The other team bets on whether the target is left or right of the needle. A correct bet scores +1, but the bet does not count when
  the needle hit the 4-band (official rule). **Catch-up**: a team that scored 4 and is still behind plays again.
  You win by reaching the goal (6 / **10** / 15) while ahead. If both teams are tied at or above the goal, each team plays one more turn,
  and this repeats until one team leads.
- **Все вместе** (co-op, official co-op variant): 5 / **7** / 10 cards and no bet. The 4-band gives 3 points plus one extra card.
  The final total gets a rating with our own wording (8 bands, «Помехи в эфире» … «Читаете мысли»).
- The psychic may swap the card twice per turn. The target stays the same. This is a house-rule version of the official «choose a side».
- «Другая цель и карточка» in the pause menu re-deals the turn with the same psychic and turn number.

## Secrecy of the target
- **With phones:** the target goes only to the psychic's phone, as a `card` view: the big number, the spectrum, where the target is in words («чуть правее середины»), and a
  21-character text gauge `▁▁▃▅█▅▃▁…`. The phone page can only show text, so the gauge is the "mini dial". Nobody else gets it.
  The TV DOM holds no target until the reveal. The SVG bands are created only at the reveal, under the closed shutter.
- **Without phones**, or with a team that has no phones, or a psychic whose phone dropped («Цель на телевизоре»): the TV shows
  «Экстрасенс — к экрану! Остальные — отвернитесь», then «Показать цель». The target is shown for 5 s. Pressing OK hides it early.
  Hiding removes it from the DOM. «Показать ещё раз» repeats the whole sequence. Back/pause hides a shown target before opening the menu.
- At the reveal, the band numbers (2/3/4 in small ivory badges) are drawn above the needle so it never hides them. They fade in when the shutter has opened. The bet line («Ставка: ◀ левее») sits below the end labels; a test checks it does not overlap the labels, the knob or the footer, also for the longest card and in festive mode.
- During the reveal animation (1.5 s) the TV score and the phones' score pills keep the old numbers, so nothing spoils the reveal.
- The test hooks `window.VolnaApp.state()` and the saved game in `localStorage` do hold the target. That is not shown and is the same pattern as the other games.

## Controls
- **Remote:** ◀ ▶ move the needle by 1. A held key accelerates to 2, then 3 per repeat. Typing digits jumps the needle: `57`, `05`, `100`.
  OK opens «Зафиксировать на N?». During the bet, ◀ ▶ select «Левее/Правее», and the chosen side is shaded on the dial. Back opens the pause menu
  (Продолжить / Подключить телефоны / Другая цель и карточка / В меню (игра сохранится) / Закончить игру).
- **Phones (guessing team, not the psychic):** a `choice` view with `repeat: true` and buttons ◀ 1, 1 ▶, ◀◀ 10, 10 ▶▶, «Ввести число» (a `number` view 0..100), «Готово ✓»
  (a confirmation view). The needle value is shown in the view title and updated in place (same view id), throttled to about 5 updates/s.
  Phones of the **other team** get a `choice` view «◀ Левее / Правее ▶» during the bet, and the first answer counts. The **psychic** gets «Подсказка сказана» /
  «Другая карточка».
- Team choice: phones pick a team in the lobby (a choice view showing their current team), or the TV moves a player with OK on the player chip (that menu also has «Убрать из игры»).
  Late joiners are added to the smaller team.

## Content (src/cards.js, written for this game, CC0)
| set | cards | note shown in the UI |
|---|---|---|
| Классика | 263 | Шкалы для всей компании |
| Детские | 75 | Простые шкалы — можно играть с детьми |
| Новогодние (seasonal) | 54 | **Праздничные шкалы — сюрприз** (no examples, as the owner asked) |

«Классика + детские» merges the two sets without repeating texts (17 shared pairs). Examples:
classic «Бесполезный навык ↔ Полезный навык», «Скорее кошка ↔ Скорее собака», «Точно не бутерброд ↔ Точно бутерброд»,
«Мама одобрит ↔ Мама не одобрит»; kids «Мало ног ↔ Много ног», «Живёт в воде ↔ Живёт на суше». The New Year set is
not listed here on purpose (surprise). Read `src/cards.js` if you need it.

What the research said, and how it shaped the list: subjective pairs play better than measurable ones (the review on
meeplelikeus.co.uk found «hot ↔ cold» flat), so most pairs are about opinion: taste, value, «скорее X ↔ скорее Y»,
and «не X ↔ настоящий X» borderline categories. Measurable pairs are kept mostly in the kids set. Each end is at most 30 characters and
fits the 392 px label at 38–44 px. There is no politics, alcohol or anything crude. Cards played recently (the last 160 are remembered) go to the end of the next deck.

No hub content pack: spectrum pairs are static reference material with no live source (BRIEF allows bundling those).
`Party.pack` is not called, so without a hub the only network request is `/health`.

## Festive mode (BRIEF2)
- The «Новогодняя волна» tile is shown from 1 Dec to 15 Jan by the TV clock. Settings: «Новогодний режим: авто / всегда / выключен» and «Снег».
- Festive look: gold accent, garland, 32 CSS snowflakes (transform-only, in a layer behind the screens, pointer-events none), and a green
  grille on the shutter. Phones show `❄ Одной волной` in the header. The festive lobby uses the New Year set by default. In season the New Year set can also be picked in a normal game.

## Persistence
`TV.store` keys: `game` (the whole state plus the room code; «Продолжить игру» on home after a reload or «В меню»), `prefs`, `stats` (games, turns,
bullseyes, team wins, co-op record), `recent`, `nymode`, `snow`. A TV reload re-attaches to the same hub room. Phones get their views back.
The psychic's phone gets the target again. If the hub lost the room, the old players are dropped and phones join again with the new code.

## What is verified (Chromium via Playwright, 1920x1080, page from file://, TV driven by keyboard only)
- `node tests/test_engine.js` — 59 checks: card counts/shape/duplicates/length/Cyrillic, scoring bands, sides, gauge, season dates,
  target range 2..98 over 2000 draws, full teams flow (swap limit, clamp, bet ±, bullseye voids the bet, psychic rotation), catch-up,
  tie at the goal → overtime → winner, skip, psychic leaving, offline psychic skipped, co-op with bonus cards and ratings, JSON round trip, recent cards.
- `node tests/test_es5.js` — engine/game/cards/party/tvkit parse as ES5 (acorn).
- `python3 tests/test_offline.py` — 281 checks, hub unreachable: focus walk on every screen (home, how, prefs, lobby, prep, guess, bet,
  reveal, pause, result), text ≥ 28 px, nothing outside the stage, no button under the hints footer, hints everywhere. A full two-team game to 10 with
  the no-phone flow (target absent from the DOM before showing and after hiding, 5 s auto-hide, Back hides it, digits, ◀ ▶ step by step to the end of the scale,
  confirm/cancel, correct and wrong bets, the shaded bet side, catch-up). Also: pause → «Другая цель», swap limit, «В меню» + reload + resume with an identical
  state, co-op 5 cards with the kids set and a bonus card, «Ещё партия», abandon, records across reload, the only network
  request is `/health`, no console errors.
- `python3 tests/test_party.py` — 122 checks, real hub on 127.0.0.1:8972/8973 (temp state), TV + 5 emulated iPhones (touch): the QR code decodes,
  team switching on a phone and from the TV, the target number and gauge on the psychic's phone only (checked against the TV DOM and every other phone
  at every phase), swap from the phone, «Подсказка сказана», needle by +10 / −1 / remote / number pad, phone confirm and cancel,
  bet from an opponent's phone (first answer wins, the second phone's bet view is replaced), «Открываем…» then the result on the phones, a phone reload
  mid-turn (controls and the psychic's target come back), a late joiner (added to a team, can bet), TV reload → same room and
  identical state, the psychic's phone gets the target again, a game to 10 with «Победа!» on the winners' phones, co-op with phones
  (everyone else has the controls, no bet, psychics rotate), and the hub killed mid-game → «не на связи» → «Цель на телевизоре» works.
- `python3 tests/test_newyear.py` — 52 checks: tile on 6 dates, auto/on/off, the setting cycle, festive lobby (layer behind, pointer-events none,
  10–40 flakes, garland), New Year set default and offered in season, the tile text has no examples, a festive game with 2 phones (❄ header,
  New Year cards), snow off.
- Screenshots in `shots/en|ru/` (TV 01–74, phones p01–p70) were all looked at; `docs/` is made by `tests/screenshots.py`.

## Not verified / known gaps
- Nothing was run on the real TV or on real phones. Rotating the shutter (a 800×400 element with two gradients, 1.2 s) should be
  cheap, but its smoothness on the Tizen engine is unknown.
- The phone page cannot draw a real mini dial. The psychic gets a big number, words, and a text gauge made of Unicode block
  characters (17 px on the phone, readable but small).
- Lobby with many players: a "many" compact style applies above 8 players, but no test runs 12+ phones on this game.
- Held-key acceleration on the remote was not tested (Playwright does not auto-repeat). Single steps and digit entry were tested.
- No daily mode: it does not fit a party game where the psychic sets the challenge.
- If phones in the guessing team tap at the same time, the last tap wins. There is no lock per phone.
- The clue is not typed or shown on the TV. It is said aloud, as in the original game.
