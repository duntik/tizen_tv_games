# Гео (GeoGuess) — notes

Geography quiz for the TV: country by flag, by silhouette, by position on a map, capital ↔ country.
One TV with the remote (free play, game of the day) or a party with phones through the hub.

Nothing here has been run on a real TV, against the real Wikidata service, or with real phones.
Everything below that says "tested" means Chromium via Playwright on the build machine.

## Layout

```
game.json                 id GeoGuessTV, name «Гео» / "Geo", version 1.0.0, repo duntik/tizen_game_geo
README.md, CHANGELOG.md   for the repository (English, then Russian)
docs/                     screenshots/ (README) and preview.png (catalog card), made by tests/screenshots.py
catalog/                  Apps2Samsung manifest + text of the catalog pull request
src/index.html            entry; script order matters (kit, boot, party, data, core, game, party-mode, start)
src/boot.js               ?hub=http://host:port  → window.PARTY_URL (development / tests only)
src/core.js               data + question logic, no DOM (GeoCore) — unit-tested in Node
src/game.js               screens: home, setup, game, result, howto, stats, settings (GeoUI)
src/party-mode.js         the phone mode (screen "party")
src/data-countries.js     GENERATED: bundled fallback of the content pack (193 UN members)
src/data-geo.js           GENERATED: world map, silhouettes, adjacency (pre-projected SVG paths)
src/flags/xx.svg          193 flags (flag-icons), loaded with <img>
src/party.js              copy of party/party.js (unmodified); src/tvkit.* are dev copies (build.py ships kit/'s own)
packs/countries.py        content pack for the hub
tools/                    build-time only: countries.src.txt / countries.en.txt (the hand-checked tables), build_geo.js, check_countries.js, sheet.py
tests/                    run_all.sh (everything, both languages), test_core.js, test_pack.py, test_game.py, test_party.py, screenshots.py
shots/                    screenshots written by the tests (shots/en, shots/ru; not committed)
dist/GeoGuessTV.wgt       ~800 KB: flags 415 KB packed, map data 184 KB packed
```

Regenerate the data files after editing `tools/countries.src.txt` or the map settings:

```
cd tools && npm install && node build_geo.js      # writes src/data-geo.js and src/data-countries.js
node check_countries.js                           # prints the table next to two independent npm sources
python3 sheet.py                                  # contact sheet of all silhouettes + the map → /tmp/sheet*.png
```

## Data sources and licences

| What | Source | Licence | Shipped |
|---|---|---|---|
| Country outlines, world map | Natural Earth 1:50m and 1:110m, via npm `world-atlas` 2.0.2 | Natural Earth: public domain. world-atlas: ISC © Mike Bostock (`src/LICENSE-world-atlas.txt`) | derived paths in `src/data-geo.js` |
| Flags | npm `flag-icons` 7.9.0, `flags/4x3/*.svg`, unmodified | MIT © Panayiotis Lipiridis (`src/flags/LICENSE-flag-icons.txt`) | 193 SVG files |
| QR encoder | inside `party.js` (qrcode-generator 2.0.4) | MIT, header kept | yes |
| Country facts, live | Wikidata through the hub pack `countries` | CC0 | no (loaded at run time) |
| Country facts, bundled | written by hand in `tools/countries.src.txt` | — | `src/data-countries.js` |
| Build only: `d3-geo`, `topojson-client`, `topojson-simplify` (ISC/BSD), `i18n-iso-countries` (MIT), `world-countries` (ODbL), `acorn` (MIT) | npm | | **not shipped** — used to project, to map ISO numeric → alpha-2, to cross-check my table, to check ES5 syntax |

## Content pack `countries`

`packs/countries.py`, served at `/packs/countries.json`, version 1:

```
{"version": 1, "scope": "un-members", "items": [
  {"iso": "NL", "id": "Q55", "name": "Нидерланды", "capital": "Амстердам", "capitals": ["Амстердам", "Гаага"],
   "region": "europe", "population": 17900000, "area": 41543, "flag": "https://commons.wikimedia.org/…?width=640"},
  {"iso": "ZA", …, "capital": "Претория", "capitals": [...], "capitalUnclear": true}, …]}
```

Required: `iso`, `name`, `region`, `population`. Optional: `id`, `capital` (may be null), `capitals` (first = `capital`;
the others are never offered as wrong answers), `capitalUnclear` (no capital question), `area`, `flag`.
The bundled fallback has exactly this shape (without `id`, `area`, `flag`) and passes the pack's own `validate()`.

- **The real SPARQL query has NOT been executed.** `query.wikidata.org` is blocked on the build machine (403 from the
  proxy on the single probe). The builder and `validate()` are tested through the real hub CLI (`--build-pack`) against
  canned SPARQL JSON. First thing to do on the home server:
  `python3 server.py --packs-dir <packs> --build-pack countries --out /tmp/c.json` and read the summary.
  Likely trouble spots: the capital sub-pattern (`p:P36` / `ps:P36` / `wikibase:rank` / `pq:P582`), countries whose ISO
  code sits on two entities (handled: shortest Russian label wins), and Russian labels that are longer or differently
  spelled than the game's (`DISPLAY_NAME` covers the ones I know of; anything else is shown as Wikidata has it).
- **It replaces the hub's example pack.** `party/packs/example_countries.py` uses the same NAME; the hub refuses two files
  with one NAME. Remove the example when installing this one. The shape is a superset of the example's (same `version: 1`,
  `id/iso/name/capital/population/area/flag` keep their meaning), so a game written against the example keeps working.
- What is live: name, capital(s), population, area, flag URL. What is fixed in the pack file: the list of the 193 UN
  members and their region, ~30 display names, which capital to ask about where Wikidata has several, and the list of
  countries with no capital question.
- The game never trusts the pack blindly: it merges it country by country over the bundled record and ignores any value
  that is not Russian text, an unknown code, a duplicate name or an absurd population (`GeoCore.applyPack`). It also
  accepts the example pack's shape. A new pack is applied only between rounds.
- `validate()` rejects: codes outside the list, duplicates, names/capitals that are not Cyrillic text (catches missing
  Russian labels and QIDs), population outside 5 000 … 2 000 000 000, absurd area, wrong region, two countries with one
  name or one capital, a broken `capitals` list, missing countries, wrong version. `MAX_PROBLEMS = 6`.
- Photo mode ("город или достопримечательность по фото") was **not built**: the brief makes it conditional on the
  Wikidata check succeeding, and it did not. Future work: a second pack (`geo_photos`: item, Russian label, country,
  Commons thumbnail URL, licence/author) and a sixth question kind with the bundled picture-less fallback.

## Decisions that affect what players see

- **Which countries**: exactly the 193 UN member states. Vatican, Palestine, Kosovo, Taiwan, Western Sahara and
  dependent territories are never a question and never an answer.
- **Borders (owner's decision, December 2026): Crimea is drawn as part of Russia, in both languages.** Russia and
  Ukraine are ordinary outline and map questions in English and in Russian. Source of the outlines, the same for
  both languages: Natural Earth 1:50m countries via world-atlas 2.0.2 (Natural Earth 4.1, its default "de facto"
  lines). That data already puts Crimea inside the Russia polygon, which is what Natural Earth's Russian
  point-of-view layer (`ne_10m_admin_0_countries_rus`, POV "RUS", checked on 25 Dec 2026) shows for Crimea, so the
  geometry was not changed; `GEO.pov = "RUS"` in `src/data-geo.js` records the choice. `tools/build_geo.js` stops
  with an error if a data update ever moves Simferopol, Sevastopol or Kerch out of Russia (map polygon and
  silhouette) or Kyiv/Odesa out of Ukraine. `tests/test_core.js` (both languages) checks `GEO.pov`, that RU and UA
  have outlines and come up in European outline rounds, and, with the map's own Miller projection, that the three
  Crimean cities are inside Russia's map rings and not Ukraine's. Gallery shots: `22-q-shape-russia`,
  `22b-q-shape-ukraine`, `23b-q-map-ukraine`.
  Not adopted from the RUS layer: it also cuts out the Donetsk/Luhansk area as a separate unnamed unit (`C02`); in
  this game those areas stay inside Ukraine, as in the default data. Ask the owner before changing that.
  The other disputed areas are unchanged: Kosovo, Northern Cyprus, Somaliland, Western Sahara, Taiwan and Palestine are
  separate unlabelled shapes (never a question or an answer), Kashmir follows the lines of control. The README and the
  catalog text deliberately say only "Natural Earth (public domain)" (owner's wish).
- **Regions** follow the UN M49 geoscheme: Russia is in "Европа"; Turkey, Cyprus, Georgia, Armenia, Azerbaijan and
  Kazakhstan are in "Азия"; "Америка" is both Americas and the Caribbean.
- **Names**: short everyday Russian names. Where usage differs I used: Беларусь, Молдова, Киргизия, Туркменистан, Чехия,
  Восточный Тимор, Эсватини, Кабо-Верде, Кот-д’Ивуар (typographic apostrophe), ДР Конго / Республика Конго, США, ОАЭ, ЮАР,
  Северная Корея / Южная Корея, Киев. Compared with npm `i18n-iso-countries` (ru) and `world-countries` (rus): they
  agree except for these deliberate choices.
- **No capital question** for: ЮАР, Боливия, Шри-Ланка, Эсватини (several capitals with different roles), Израиль
  (status of Jerusalem is disputed), Науру (no official capital), Экваториальная Гвинея (a move of the capital from
  Malabo to Ciudad de la Paz was being announced around the time of writing — I am not sure of the current status).
  Also automatically for countries whose capital has the country's name in it (Люксембург, Монако, Сингапур, Алжир,
  Тунис, Джибути, Панама, Гватемала, Кувейт/Эль-Кувейт, Сан-Марино, Андорра-ла-Велья, Сан-Сальвадор, Бисау, Сан-Томе):
  the question would answer itself. 172 countries remain in the capital modes.
- **Never offered as a wrong capital** for their own country: Гаага, Стамбул, Алма-Ата, Дубай, Сидней, Нью-Йорк, Лагос,
  Рио-де-Жанейро, Котону, Абиджан, Бужумбура, Дар-эс-Салам, Путраджая, Янгон, Цетине… (`alt=` in the table).
- **Silhouettes**: 161 countries. Excluded: under 1 500 km² of main territory (microstates, small islands) and eight
  scattered archipelagos whose outline is a handful of dots (Vanuatu, Solomon Is., Bahamas, Fiji, Samoa, Comoros,
  Cape Verde, Mauritius). A silhouette shows the main territory: far-away parts are dropped (French Guiana, Hawaii,
  Canaries, Azores, Galápagos…), large far parts are kept (Alaska, East Malaysia, Svalbard).
- **Map**: 192 countries (Tuvalu is not in the 1:50m data). The map zooms to the country's part of the world (nine windows)
  with a locator inset; a country too small to see gets a gold ring, and then no neighbour and nothing near the ring can
  be a wrong answer. Oceania + "Силуэты" has only 3 countries → a 3-question round; the setup screen says so.
- **Flags**: Indonesia/Monaco and Romania/Chad are the same picture at 4:3 and are never offered together.
  Look-alike groups for "Сложно" are hand-written (`FLAG_GROUPS` in core.js) — they only choose wrong answers.
- **Difficulty**: "Легко" = 64 hand-picked well-known countries (`TOP` in core.js, chosen for a Russian-speaking family
  in Europe — a judgement call), wrong answers from other parts of the world; "Средне" = plus the better-known half of the
  rest (ranked by population with bonuses), wrong answers from the same region; "Сложно" = all, wrong answers are
  neighbours / nearest countries / look-alike flags. Points ×1 / ×1.5 / ×2; 100 for a right answer + up to 50 for speed.
- **Game of the day**: 10 mixed questions, medium, 15 s, seeded with `TV.dayNumber()`. It uses the *bundled* ranking and
  eligibility, so it is the same on every TV with the same app version whatever the hub serves; only the first finished
  attempt of a day is recorded.

## Pace after an answer (0.1.1)

Owner feedback: the ~3 s wait after every answer felt slow. New setting «После ответа» (settings screen; the same
value is also a chip row in the phone lobby, including the resumed lobby). Stored as `settings.after`.

| value | one TV (free play, «Микс», game of the day) | phones: reveal → scoreboard → next question |
|---|---|---|
| «Сразу» (`now`, **default**) | right 0.65 s, wrong / time-out 1.2 s | 1.5 s → 2.5 s |
| «1 секунда» (`s1`) | 1 s | 2 s → 4 s |
| «3 секунды» (`s3`) | 3 s | 3.2 s → 9 s (the old behaviour) |
| «По кнопке OK» (`ok`) | until OK | until OK → until OK |

- **Wrong answers flash longer at «Сразу»** (1.2 s instead of 0.65 s): the right option turns green, the wrong one red
  and the country is named in the bar under the picture, and 0.65 s is too short to read a country name you did not
  know. At «1/3 секунды» the time is the same for right and wrong — the number on the setting is what you get.
- The phone mode is slower than the setting's name on purpose: everybody has to find their own line on the scoreboard.
- **OK always skips the pause** (solo: next question; phones: reveal → scoreboard → next question). Solo also shows
  «OK — следующий вопрос» under the verdict at «По кнопке OK»; the hint line switches to «OK — следующий вопрос/итоги»
  during every pause. Back during the pause and «Играть дальше» go on to the next question, except at «По кнопке OK»
  (the answer stays).
- **Debounce**: OK within 250 ms of the answer (solo) or of the scoreboard appearing (phones) is ignored — the same
  press bouncing. An answer (OK or digit) within 400 ms of a new question appearing is ignored, so a hammered OK can
  never answer the next question with option 1. `next()` is idempotent (auto-timer and OK at the same moment advance once).
- **The clock waits for the picture**: a question's countdown (and in the phone mode: sending the question to the
  phones and both timers) starts only after every `<img>` in the clue has loaded or failed and two frames have been
  painted (`GeoUI.whenPainted`, capped at 1.5 s so a missing flag never stalls the round; a 160 ms timer covers runtimes
  where requestAnimationFrame does not run). Answers are ignored until then. The next question's flag and the current
  country's flag (shown at the reveal) are preloaded. The answer bar under the picture now disappears at once instead of
  sliding away over the next picture. A phone that joins in that short window gets «Сейчас будет вопрос», then the question.

## Bundled facts I am less than sure about

Everything was typed from memory and cross-checked against two npm data sets in English (capitals) and Russian (names);
Russian capital names had no independent source on this machine. Worth a second pair of eyes:

- Indonesia → Джакарта (the move to Nusantara had not taken legal effect as far as I know).
- Burundi → Гитега (political capital since 2019; `flag-icons` still says Bujumbura). Tanzania → Додома. Côte d'Ivoire → Ямусукро.
  Benin → Порто-Ново. Myanmar → Нейпьидо. Kazakhstan → Астана. Palau → Нгерулмуд. Kiribati → Южная Тарава.
- Spellings that have variants: Тхимпху, Асмэра, Нукуалофа, Бандар-Сери-Бегаван, Уагадугу, Антананариву, Валлетта,
  Кингстаун (St Vincent) vs Кингстон (Jamaica), Сент-Джонс vs Сент-Джорджес, Бастер, Розо, Паликир.
- `population` is rounded and approximate; it is only used for ranking, never shown or asked.

## What was tested (all pass)

**0.1.1 counts:** test_core 55 016, test_pack 42, test_game 485, test_party 200 — all pass. New in 0.1.1: every
«После ответа» value in free play, «Микс» and the game of the day (pause lengths measured on the page clock), OK skipping,
«По кнопке OK» waiting 3.6 s, Back during the pause in each mode, an OK-mash test (8 rounds + across the auto step:
exactly one step, the next question is never answered by the mash), a flag held back by the test (no clock, full
counter, digit/OK ignored until it arrives), the settings row cycling and persisting; phones: lobby/resumed-lobby pace
chips, «3 с» / «По OK» / «Сразу» / «1 с» reveal and scoreboard times, a hammered OK during the reveal (no skipped
question), a TV restart during the reveal (points kept, next question), every question sent only with the picture loaded.

- `node tests/test_core.js` — 55 016 assertions: 193 records well-formed, flag files and map data exist for all; every
  eligible (kind × country × difficulty) question generated 4 times with different seeds (10 680 questions): four distinct
  options, right index, identical flags never together, a wrong capital is never a capital of the country asked, ring
  questions keep wrong answers away from the ring; hard uses look-alikes/neighbours and easy avoids them; every
  type × region × difficulty round; daily determinism; weak spots come back > 3× as often; pack merge and rejection of junk.
- `python3 tests/test_pack.py` — 42 checks through the real hub CLI against a fake SPARQL endpoint: build, display names,
  duplicate entities, multiple capitals, preferred rank, missing labels, non-members dropped, failures (too few, junk),
  `validate()` case by case, bundled set = same shape, same codes, same regions, passes `validate()`.
- `python3 tests/test_game.py` — 267 checks, keyboard only, file://, hub absent (closed port): focus graph of every
  screen and dialog walked with real arrow presses; text ≥ 28 px and inside the safe area on every screen; hints footer;
  a perfect round with digits, a lost round with arrows + OK, record kept, weak spots; timer pause under the Back dialog,
  time-out, Back during the reveal, abandon without counting; daily game same after reload and in a fresh profile, second
  attempt not recorded; records/statistics across reload; all types and a short round; statistics reset; no console
  errors; the only network requests are `/health` and `/packs/countries.json` at the hub address.
- `python3 tests/test_party.py` — 159 checks with a real hub on 127.0.0.1:8804, a TV page and 3–4 emulated phones
  (390×844, touch): the hub builds the pack and the game shows hub data; lobby, QR size, settings by remote; a full
  10-question game with speed bonus, reveal on all-answered and on time-out, phone reload mid-question, late joiner,
  TV reload mid-question → same room and scores → continue, a phone leaving, podium and per-phone places, second round,
  closing the room, hub killed (badge, leaving still works, entering explains, the rest of the game works), next start
  from the TV's cached pack.
- Syntax of all my scripts parsed as ECMAScript 5 (acorn). `.wgt` built and its file list checked.

## Not tested / known issues

1. Real TV (Tizen runtime, remote keys, performance), real phones, real Wikidata — none.
2. Performance on the TV is a guess: the map is one SVG with 214 paths (290 KB of path data) built on the first map
   question and then reused; a few flags are heavy SVGs (Serbia 180 KB, Bolivia 100 KB, Mexico 85 KB). If the TV is slow
   here, pre-rendering flags to PNG at build time is the fix.
3. The QR code was checked for size and the address next to it, not decoded (the hub's own tests decode its encoder).
   On the TV the QR points at whatever `Party.url()` is — the default `http://192.168.55.78:8787` unless changed. There
   is no on-TV way to edit the hub address (no text input); `?hub=` is for development only.
4. Party mode paths not exercised: hub restart with its state file mid-game, `room_lost` (code written: toast + fresh
   lobby), more than 4 players (the answered-strip shows 5 names then "+ ещё N", the scoreboard 6 rows or 9 dense rows,
   the podium line places 4–8), ties (shared place is sent to phones; the podium still orders them).
5. A phone that joins with under 5 s left gets "Со следующего вопроса ты в игре" instead of the question.
6. If the TV restarts during the reveal, the game continues from the next question (points of the revealed question are
   kept); during a question, that question is asked again and answers already given to it are discarded.
7. Easy difficulty in a small region runs out of "well-known" countries (Africa has 4, Oceania 2) and silently continues
   with the next tier.
8. World-window map questions (Russia, Canada, Kiribati) leave empty bands above and below the map in the tall panel.
9. Result strip shows the flag of each asked country even for non-flag questions (it identifies the country; not a bug,
   but it is not the clue that was shown).
10. `shots/<lang>/2x-*.png` etc. in the "gallery" part of the test are staged with `evaluate()`; their header still shows the
    round's settings, not the staged question's difficulty.

## English + Russian (BRIEF3, December 2026)

- The game follows the kit 1.3 language (`TV.lang`, first start English, stored in `localStorage['tv.lang']`,
  `?lang=ru` for tests). `TV.langButton()` sits on the home screen (side column, under «Настройки») and at the top of
  «Настройки»; switching reloads the page in the other language. Every TV string, every phone view text (prompts,
  headers, results), how-to, settings, toasts and dialogs exist in both languages (`TV.L(ru, en)` / `EN ? {…} : {…}`
  tables in core.js, game.js, party-mode.js).
- Content: `tools/countries.en.txt` (hand-written, 193 rows: English short name, capital, other names that also count
  as the capital) → `build_geo.js` adds `name_en`, `capital_en`, `capitals_en` to every item of `src/data-countries.js`
  (data-geo.js is byte-identical after the rebuild). Names are the everyday quiz names (Czechia, Ivory Coast, DR Congo,
  East Timor, Eswatini, North Macedonia, Kyiv, Washington, D.C., Naypyidaw…); cross-checked against npm
  `i18n-iso-countries` (en): only the deliberate short forms differ (Moldova, Brunei, Laos, Syria, East Timor, DR Congo,
  São Tomé and Príncipe, Micronesia).
- English capital questions skip countries whose capital contains the country's name, exactly like Russian: in English
  this also removes Mexico (Mexico City), Kuwait, Panama, Guatemala (… City), Luxembourg, Djibouti, Singapore, Monaco,
  San Marino, Tunisia, Andorra, Guinea-Bissau, São Tomé. Algeria/Algiers is asked in English (not in Russian: Алжир/Алжир).
- Accents are folded for comparisons (`GeoCore.norm`: São Tomé = Sao Tome).
- Pack `countries`: the same pack gets optional `name_en`, `capital_en`, `capitals_en` (English `rdfs:label` of the
  country and of the same capital entities; `DISPLAY_NAME_EN` replaces formal labels like "People's Republic of China",
  "The Gambia", "Czech Republic"; straight apostrophes become ’). `validate()` checks them (Latin text, no Q-ids, unique,
  consistent lists) but does not require them. The game's English mode uses them only when clean, else the bundled English.
- Tests: `node tests/test_core.js en|ru`, `python3 tests/test_game.py [ru]`, `python3 tests/test_party.py [ru]`
  (hub on 127.0.0.1:8950; the "absent hub" is 127.0.0.1:8959), `python3 tests/test_pack.py`.
  Screenshots: `shots/en/`, `shots/ru/`.

## 1.0.0 — standalone repository (BRIEF4, December 2026)

- Version 1.0.0, `description`/`description_en`/`repo` in game.json; README.md (English, then Russian), CHANGELOG.md,
  `docs/` (README screenshots + catalog preview, `python3 tests/screenshots.py`, hub on 127.0.0.1:8951),
  `catalog/duntik__tizen_game_geo.json` (validated against the catalog's `packages.schema.json` of 25 Dec 2026) and
  `catalog/PULL_REQUEST.md`.
- Removed: the stale top-level `shots/*.png` from 0.1.1, `dist/com.duntik.geo.ipk` (an LG build from before the
  English version; rebuild with `kit/build.py --target webos geo` if LG is wanted), `__pycache__/`.
- `tests/run_all.sh` runs every test in English and Russian. Borders: see "Decisions" above.
- `tests/test_game.py`: the timing-critical presses (the OK mash, the OK that skips the reveal) are now timed by the
  page itself and armed before the answer, and the "flash shows the right answer" checks read a snapshot taken in
  the page right after the answer. On a heavily loaded build machine the old real-key timing let the 0.65 s flash
  run out before the test looked, and a stretched mash looked like a deliberate press. Same checks, no change to the game.
