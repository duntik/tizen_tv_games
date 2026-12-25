# «Шпион» — notes

Spyfall-style social deduction for the Samsung Tizen TV game family. TV = shared board (timer, field of possible
places, votes, reveal, scores); phones = secret cards. Phones are required (party hub). 3–12 players per round.

```
game.json                 id ShpionGame (10 chars, never change), name/name_en, version, descriptions, repo
README.md CHANGELOG.md    for the repository (English, then Russian)
src/index.html            kit skeleton
src/locations.js          bundled locations (GENERATED from tools/locations.txt + locations-en.txt)
src/core.js               pure logic: settings, season, round set-up, voting, scoring, paging (tested in Node)
src/ui.js                 home, how-to, settings, hub address, sets, game options, festive decor
src/play.js               room, lobby, round flow, votes, spy guess, reveal, scores, podium
src/main.js               start-up; ?hub=http://host:port overrides the hub for testing
src/game.css              noir dossier look; festive overrides at the end
src/icon.svg / icon.png   512x512
src/party.js tvkit.*      copies of ../party/party.js and ../kit (tools/build_all.py / kit/build.py --dev refresh them)
tools/locations*.txt      THE content source (human-editable); tools/build_locations.py -> js + pack json
packs/spy_locations.py    hub pack: serves packs/spy_locations.json (validate() rejects junk)
packs/spy_locations.json  same data, same shape (version 1)
tests/                    run_all.sh (both languages), test_engine.js, test_party.py, test_ui.py, test_many.py,
                          docs_shots.py (README screenshots), package.json (acorn, jsqr, pngjs: `npm install`)
docs/                     screenshots/*.png for the README, preview.png for the Apps2Samsung card
catalog/                  Apps2Samsung manifest + pull request text
shots/ dist/              test screenshots / build output (not in the repository)
```

## Rules as implemented

- **Set-up.** Each round draws a *field* of 12 / 18 / 24 places (setting) from the selected sets, shown on the TV in
  alphabetical order; one of them is secret. Everyone except the spy gets the place + a role (roles of the place are
  shuffled and dealt without repeats; a place has 7–8 roles, so with more than 8 civilians roles repeat). The spy gets
  «ШПИОН» (+ the place's category if «Подсказка шпиону» is on). Recently played secret places (last 40) are avoided.
- **Spies.** 1, or 2 when chosen and at least 7 players (with fewer the setting silently falls back to 1). Two spies
  don't know each other (Spyfall 2).
- **Phones.** The resting view is a «card hidden» screen identical for spies and civilians: «Показать мою карточку»,
  «Обвинить игрока», «Я шпион — назову место». The card (hub `card` view) has «Скрыть карточку». A civilian pressing the
  spy button is told «Ты не шпион» and nothing else happens; the TV does not learn about it.
- **Questions.** TV shows who asks first (random), the countdown (5/7/8/10 min), rotating example questions.
- **Accusation (mid-round).** Each player once per round: pick a suspect (paged list) → confirm → the clock stops; the
  others vote yes/no on their phones (40 s; no answer = no). Convicted if *everyone* who votes says yes (with 2 spies:
  all but one — Spyfall 2). Failed vote → the clock runs again. The host can also start a vote from the TV («Голосование»
  → pick a suspect); no accuser bonus then.
- **Time up.** Final vote: everybody names a suspect (60 s). Strict plurality convicts; a tie or no votes = the spy
  escaped. (Simplification of Spyfall's "everyone in turn may accuse" end phase — easier with phones.)
- **Spy guess.** Any time outside a vote the spy can press «Я шпион», pick a place (paged list, as on the TV) and
  confirm. With 2 spies the second spy is then asked too (40 s); spies win if at least one is right (Spyfall 2).
- **Scoring** (Spyfall, adapted):
  | outcome | points |
  |---|---|
  | spy caught (mid-round vote) | every non-caught player 1; the player who started the vote 2 |
  | spy caught (final vote / host vote) | every non-caught player 1 |
  | innocent convicted (any vote) | each spy 4 |
  | time out, nobody convicted | each spy 2 |
  | spy names the right place | each spy 2, the one(s) who named it +2 (→ 4 with one spy) |
  | spy(ies) name wrong places | every civilian 1 |
  | round cancelled / the only spy left the game | nobody |
  With 2 spies an uncaught spy scores as a civilian (Spyfall 2).
- **Game.** 3/5/8 rounds; scoreboard after each round, podium at the end, «Ещё раунд» adds one round, «Новая игра»
  resets the scores. Pause (Back) stops the clock: continue / vote now / cancel round / to the lobby.

## Robustness

- Late joiners get «Раунд уже идёт» and play from the next round (max 12 per round; the 13th+ wait).
- Phone reload: the hub keeps the current view, so the same card/role comes back (tested).
- TV restart: game state (incl. the round, spies, roles, absolute end time) is in `TV.store('party')`; «Играть» says
  «Продолжить…», the room resumes and the round screen opens by itself; a vote/guess that was in progress is restarted
  on the phones; the clock keeps the real time that passed (tested).
- Hub unreachable: the «Играть» tile says why; OK re-checks and offers «Адрес хаба». The game is not playable without
  phones (by design — no single-phone mode).
- Kick from the lobby (also between rounds). Kicking/leaving of the only spy mid-round voids the round.
- The TV never draws a secret before the reveal: roles and spies live only in JS state / localStorage, every field
  cell looks the same (tested against the DOM).

## Festive mode («Новогодний шпион»)

- Home tile visible 1 Dec – 15 Jan by the TV clock (test hook `window.SPY_TODAY`), or always / never via Settings
  «Новогодний режим: авто / всегда / выкл». «Снег» on/off.
- The festive game has its own set selection (default: only «Новогодний»), so the normal selection survives the
  holidays. In season the New Year set is also offered as a normal set.
- Look: gold accent, pine/red tiles, garland, 40 CSS snowflakes moved by `transform` only, `pointer-events: none`,
  no canvas/blur; the snow layer is behind every screen (tested that it never covers a control).

## Content

78 places, 624 roles, written for this game (tools/locations.txt). Sets: Классика 21, Необычные 16, Детский 11,
Наш быт 14, Новогодний 16. Every place has 8 roles and one of 9 categories (spy hint): Транспорт и дорога, Еда и
магазины, Отдых и прогулки, Зрелища и культура, Работа и служба, Учреждения, Приключения, Дом и семья, Праздники.
Family-friendly: no alcohol (a test greps for it; «Музыкант в баре» was renamed), comedy-only crime («Неудачливый
грабитель», «Похититель картин»). Only 4 of 16 New Year places are about Дед Мороз/Санта.

The owner can add places without rebuilding the TV app: edit `packs/spy_locations.json` on the home server (or
`tools/locations.txt` + `python3 tools/build_locations.py`), then `POST /packs/spy_locations/rebuild`. The game loads
`Party.pack('spy_locations', bundled, cb, {version: 1})` and also checks the shape itself (falls back to bundled).
No Wikidata/Wikipedia: there is no internet source for "roles at a place"; the pack builder makes no network requests.

## Research (sources) and what was taken from them

- Official Spyfall rules (officialgamerules.org/game-rules/spyfall, rulespal.com/spyfall/rulebook): round 6–10 min,
  question chain (no asking back), one accusation per player per round, unanimous vote, spy may stop the round and
  guess, scoring 2/4/4 for the spy and 1 (+1 for the accuser) for non-spies.
- Spyfall 2 rulebook (rulespal.com/spyfall-2/rulebook): two spies who don't know each other, "all but two" conviction
  (here: all voters but one, since the accused does not vote), second spy also names a place, undercover spy scores as
  a non-spy, 2+2 for a correct guess.
- «Находка для шпиона» Russian rules (igroved.ru/rules/1860.pdf): 8 minutes default, 30 places, the dealer asks first,
  the spy cannot guess once someone else stopped the game for a vote.
- Spy apps (RuStore «Шпион» ru.martem000.spy; App Store id1566706783): custom location editor, number of spies, round
  timer, hint toggles, online mode with a room code, kids/"crazy" location packs.
- Variants (imposter-game hosting guide; wordimpostor.com/modes): «без ролей» mode for beginners, double agents for big
  groups, "blind spy". Implemented: no-roles, 2 spies, spy category hint. Not implemented: blind spy.
- Location/role lists were NOT copied from any published game; Spyfall-standard places (bank, hospital, plane, pirate
  ship, space station, submarine…) appear with our own roles.

## Hub limitations worked around

- `choice` shows at most 8 buttons → long lists (places, suspects) are paged: 6 items + «Ещё ▶ (2 из 3)» + «Отмена».
- `card` view always shows its word: hide/reveal is done by swapping to a `choice` view («Показать мою карточку»).
- Phone view timers lock the phone when they run out, so the round countdown is only on the TV (votes do have a phone
  timer). Paged vote views get the remaining seconds.
- No per-view "text list" component: the spy studies the field on the TV, and on the phone via the guess pages.

## Verified (browser only — not on a real TV)

See the final report / `tests/run_all.sh`. Nothing was run on the TV.

## Known issues / weak spots

- The final vote is plurality (not Spyfall's accuse-in-turn); a determined pair of spies can split a 7-player vote.
- Monospace headings use system fonts (Courier New → Liberation/DejaVu Mono); on the TV the fallback may be the
  generic monospace face. Not checked on hardware.
- On the phone the role is shown as the card's prompt line above the big location word (the hub card has no
  second "big" field); the spy's card has the same shape («Твоя задача» + «ШПИОН»), so length differs slightly.
- Gendered Russian text is avoided where the player's gender is unknown («Твоя версия», «Твоё обвинение»), so some
  phrases are slightly impersonal.

## Languages (BRIEF3, December 2026)

- English and Russian. First start = English (kit 1.3 `TV.lang`, `localStorage['tv.lang']`, shared by all games);
  `TV.langButton()` on the home screen (under the stats) and in Settings (under the dossier). OK saves and reloads.
  `?lang=ru|en` in the address overrides (tests).
- Every string of the game (TV, phone views, how-to, settings, toasts, reveal, results) goes through `TV.L(ru, en)`.
  English plurals (`S.plural`), ordinals (`S.ord`: 1st, 2nd…), English quotes “…”.
- Content: `tools/locations-en.txt` — 78 English places, 624 roles, written for English-speaking players (not a
  translation): Classic 21, Unusual 16, Kids 11, Everyday life 14 (allotment, launderette, GP surgery, double-decker
  bus…), Christmas 16 (Santa's grotto, Christmas market, school nativity play…; the set description has no examples).
  Same set ids and category ids as Russian, so the chosen sets survive a language switch.
- Data shape: the bundled `SPY_DATA` and the pack `spy_locations` (same pack) get `"en": {kinds, sets, locations}`;
  `validate()` checks both (Latin text, no Cyrillic in English). A pack without `en` keeps the bundled English places.
- Tests: `tests/run_all.sh` runs everything twice: `GAME_LANG=en` (no `?lang`, the default) on hub port 8960 and
  `GAME_LANG=ru` (`?lang=ru`) on 8961. `test_ui.py` [L] checks: English on first start, switch on home + settings,
  saved across a reload, `?lang=ru` override. Screenshots: `shots/en-*.png`, `shots/ru-*.png`.
- Known: a game saved in one language and resumed in the other keeps the place names of the old language (they are
  in the saved round). The `game.json` name (shown by the TV launcher) stays «Шпион».

## Release 1.0.0 (December 2026, BRIEF4)

- Repository `duntik/tizen_game_spy`, English name «Spy». `README.md`, `CHANGELOG.md`, `docs/`, `catalog/` added.
- Clean-up: removed the old LG `.ipk` from dist/, `__pycache__`, the `tests/node_modules` symlink into ../quiz (tests
  now have their own `package.json`; `run_all.sh` runs `npm install` once and exits 1 when a test fails).
- `python3 tests/docs_shots.py` (hub on port 8966) makes `docs/screenshots/*.png` and `docs/preview.png` with English
  player names. Re-run it after visual changes.
