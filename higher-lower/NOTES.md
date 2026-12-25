# Больше-меньше — notes

Version 1.0.0 — the first standalone release (repository duntik/tizen_game_higherlower; 0.2.0 added the seasonal «Новогодний режим», 0.3.0 English, see below). Built on `kit/` (TV kit) and `party/` (hub); neither was modified. `src/party.js` is a byte-identical copy of `party/party.js`.

## Files

```
src/data.js      bundled starter facts (HL_BUNDLED), exactly the pack shape; seasonal themes (HL_NEWYEAR), same shape
src/engine.js    pure logic: number formatting, fair-pair selection, difficulty ramp, pack merge (global HL)
src/game.js      screens: home, cats, howto, settings, game, result, party (lobby), pgame, pfinal
src/game.css     identity: hot orange-red «больше» / cold blue «меньше»
packs/hl_facts.py  hub content pack (Wikidata)
tests/           run_all.sh (everything, both languages), engine_check.js, test_pack.py, test_credits.py, test_pack_client.py,
                 test_game.py, test_party.py, test_newyear.py, test_party_newyear.py (+ common.py), screenshots.py
README.md, CHANGELOG.md   for the repository (English, then Russian)
docs/            screenshots/ (README) and preview.png (catalog card), made by tests/screenshots.py (hub on :8958)
catalog/         Apps2Samsung manifest + text of the catalog pull request
shots/           screenshots written by the tests (shots/en, shots/ru; not committed)
```

## Data

Pack `hl_facts`, shape version 1 (the game passes `{version: 1}` to `Party.pack`):

```
{version, built: "YYYY-MM-DD", source,
 categories: [{id, title, q, measure, hi, lo, fmt, asof, gap: {mode, min, max},
               items: [{id, name, v, sub?, img?, credit?}]}]}
```

- `fmt`: `people | km2 | m | km | year` — the game formats (`1,43 млрд человек`, `17,1 млн км²`, `8 849 м`, `1968 год`). Thousands groups are separate spans with a CSS gap, so no thin-space glyph is needed from the TV font; plain-text contexts (phones) use U+00A0.
- `gap`: a pair is asked only if the values differ by at least `min` (too close = disputed / changes yearly) and at most `max` (too obvious), as a ratio or as an absolute difference.
- All texts a category needs (question, button words, measure, "as of" note) live in the pack, so a new category on the hub shows up in the game with no app update.
- Merge (`HL.merge`): hub category with the same `id` replaces the bundled one, new ids are appended, bundled categories the hub lacks stay; a hub category that is malformed or has < 12 usable items is ignored. Items with a non-string id, non-numeric value, non-Cyrillic name or a duplicate name are dropped client-side too.
- **The daily game always uses the bundled set**, so it is identical on every TV whatever the hub serves. Free play and the phone mode use hub data when present.

### Bundled set (`src/data.js`) — 648 facts, 8 categories

| id | items | min gap | note |
|---|---|---|---|
| country_pop | 72 | ×1.3 | rounded 2023 estimates, shown with «оценки на 2023 год, округлённо» |
| country_area | 85 | ×1.2 | |
| mountains | 58 | ×1.06 | |
| buildings | 50 | ×1.2 | |
| rivers | 55 | ×1.25 | |
| films | 121 | 3 years | |
| cities_founded | 85 | 20 years | |
| people_born | 122 | 5 years | no living or historical politicians except Пётр I and Наполеон |

Written from memory, not copied from any database; plain facts, no licence involved. The minimum gaps were chosen so that the known disagreements between sources cannot flip an answer. Things I was least sure of (all protected by the gap, but worth a look when the real pack is available):

- Population: Brazil (213 vs 203 census), Egypt, Philippines, Thailand, Ethiopia vs Japan vs Mexico (124–128, never paired with each other).
- Area: France is given with overseas territories (643 801), Norway with Svalbard (385 207) — both say so in the subtitle; USA vs China is never paired.
- Rivers: lengths vary by source (Ганг 2 700 vs 2 525, Муррей 2 508 vs 2 375, Замбези 2 574 vs 2 660, Конго 4 700 vs 4 374, Меконг 4 500 vs 4 350–4 900, Одер 854 vs 840). Миссисипи is given without Миссури, Обь without Иртыш (stated in the subtitle).
- Mountains: Макалу 8 485 (also 8 463/8 481), Казбек 5 034 (also 5 047/5 054), Ключевская Сопка 4 750 and Этна 3 350 (active volcanoes, height changes), Хан-Тенгри deliberately omitted.
- Buildings: Эмпайр-стейт-билдинг 381 m without antenna (443 with), Пирамида Хеопса 139 m (today's height), Статуя Свободы and Христос-Искупитель with pedestal, Золотые Ворота and Тауэрский мост = tower height (all stated in the subtitle). Сиднейский оперный театр 65 m (some sources 67).
- Films: Soviet films often have a production year and a release year one apart (Бриллиантовая рука 1968/1969, Ирония судьбы 1975/1976, Москва слезам не верит 1979/1980, Чебурашка 2022/2023). Commonly cited years are used; the 3-year minimum gap makes ±1 harmless.
- Cities: "founding" = traditional year of founding or first mention as used in Russian sources (Казань 1005, Гавана 1519, Нью-Йорк 1624, Вашингтон 1790). Legendary dates (Рим, Киев) and BC dates are left out.
- People: Julian/Gregorian edge cases (Ньютон 1643, Королёв 1907, Уланова 1910) use the Gregorian year.

No images are bundled. Bundled items have no `img`; the typographic plate (category colour + big initial) is the default look.

### Hub pack (`packs/hl_facts.py`)

One or more SPARQL queries per category (Russian `rdfs:label` only; notability by `wikibase:sitelinks`; quantities via best-rank normalised values `psn:` so feet/miles become metres; years via `psv:` with precision ≥ year). 9 categories: the 8 above plus `city_pop` (population of cities, hub-only). Per category the 220 most notable items are kept. A query that fails is logged and skipped; a category with < 25 good items is left out (the game then keeps its bundled one); fewer than 4 categories fails the build. `validate()` rejects: wrong version, unknown category/fmt, bad gap, missing/Q-id/non-Russian labels, values outside the category's range, duplicate ids or names, foreign image URLs, unexpected fields, a category without fair pairs. `MAX_PROBLEMS = 0`.

**The real queries have NOT been executed.** `query.wikidata.org` answers 403 from this sandbox (one probe, as the brief says). `tests/test_pack.py` runs the hub's own `--build-pack` CLI against a local fake endpoint with canned rows in the real JSON shape (27 checks). Before relying on the pack, on the home server:

```
python3 server.py --packs-dir <folder with hl_facts.py> --build-pack hl_facts --out /tmp/hl.json
```

and read the per-category log lines. Risks, most likely first: (1) `people_born` — five queries over humans by occupation with a sitelink filter may time out (60 s); each group is independent and the category survives if enough return. (2) `mountains`, `buildings`, `rivers`, `films` scan a whole class with a sitelink filter; should fit in 60 s but is unproven. (3) Class choices (`VALUES ?type`) may miss famous items whose `P31` is something more specific (e.g. a tower typed as "observation tower"); sitelink thresholds (45/40/50/75/18/110/120/130) are guesses and decide how many items come back. (4) Wikidata values are not hand-checked: `city_pop` mixes city-proper and agglomeration figures (hence ×1.5 gap), `cities_founded` uses `P571` which for old cities is sometimes a charter date, river `P2043` lengths can include or exclude tributaries. (5) `P18` photos are cropped to a 786×150 strip (`object-fit: cover`); how real photos look in that strip was only tested with a placeholder image.

Wikidata content is CC0. Commons photos are loaded at runtime by URL (`Special:FilePath/…?width=640`), never bundled; each has its own free licence, so every photo is credited on screen (see "Photo credits" below).

## What is verified (headless Chromium, 1920×1080, page from `file://`, keyboard only)

- `node tests/engine_check.js` — every bundled category: shape, no duplicates, 300 simulated runs each (only fair pairs, no repeats, ≥ 43 pairs before a category runs out, answer balance 49–50 % «больше»), 500 ten-round plans, determinism, number formatting.
- `python3 tests/test_pack.py` — 27 checks (see above).
- `python3 tests/test_game.py` — 156 checks, no hub: focus-graph walk of every screen and dialog; 12-streak then a miss; ramp (later pairs closer); chain (right card becomes left); records per theme, surviving an app restart; immediate miss; Back/abandon (empty streak, with streak, mid-reveal); «Всё подряд» rotation; daily game (10 pairs, misses do not end it, stored once, replay does not overwrite, same pairs on a fresh TV, different tomorrow); long film titles; clearing a whole theme (47 buildings); reset; 1280×720 scaling; no text < 28 px; nothing clipped; no console errors; the only requests are `/health` and `/packs/hl_facts.json` on the hub URL.
- `python3 tests/test_party.py` — 139 checks, real hub on 127.0.0.1:8801, TV + 3–4 emulated iPhones with touch: lobby, QR, theme cycling; 10 full rounds with early reveal by the host, auto reveal when all online players answered, timer expiry with nobody answering, phone reload before and after answering, late joiner mid-round, a player leaving, TV app killed mid-question and resumed with scores intact, podium, play again, abort to lobby, close room, hub killed while the lobby is open.
- `python3 tests/test_pack_client.py` — 16 checks: pack from a live hub, photo + fallback plates, daily stays on bundled data, cached copy with the hub off, wrong version ignored, merge rules.
- 45 screenshots in `shots/`, all looked at.

## Not verified

- Nothing was run on a real TV: remote key codes, the Samsung font (weights 800/900 are assumed to exist or be synthesised), animation smoothness, WebAudio blips, localStorage persistence on Tizen.
- Real Wikidata output (see above) and real Commons photos.
- A real phone on real Wi-Fi; QR scanning was not decoded in my tests (the hub's own tests do that for `Party.qr`).
- More than 4 players (the scoreboard shows 6 rows, then «и ещё N игроков»; that branch is untested).

## Known issues / weak spots

- **Test-environment quirk, not a game bug, but worth knowing:** headless Chromium sporadically (≈5 %) loses *all* localStorage of a `file://` page across an in-page reload or a new tab (reproduced with a 3-line page that has nothing to do with the game). A full browser restart with an on-disk profile never lost data in 12 tries, so the tests simulate "TV app restart" that way (`tv_app()` in `tests/common.py`).
- The answer needs two presses for «меньше» (▼ then OK) and one for «больше» (OK): «больше» is always pre-focused. Deliberate (no accidental answers), but it is a small bias.
- For year categories ▲ means «позже» (the larger number) and ▼ «раньше». Consistent, labelled on the buttons, but some people may expect the opposite.
- Party mode: the host must press OK to go to the next round (no auto-advance). A TV restart during the reveal phase resumes at the next round; during a question the round is asked again (answers given before the restart are discarded).
- Party resume relies on the room still existing on the hub. If the hub lost it, a new room with a new code is created and the saved game is dropped.
- The hub URL can only be changed through `localStorage.PARTY_URL` / `window.PARTY_URL`; there is no on-screen way to type an address (no keyboard input on the TV).
- Result screens are centred and plain compared with the game screen.
- A category smaller than ~45 items can be exhausted in one very good run; the game then ends with «Тема пройдена целиком».


## 0.2.0 — «Новогодний режим» (seasonal New Year / Christmas themes)

### What it is

- `HL_NEWYEAR` in `src/data.js`: 5 categories, 225 facts, exactly the pack category shape, plus `season: {from: [12, 1], to: [1, 15]}` and `title: 'Всё новогоднее'`. Kept **apart from `HL_BUNDLED`** on purpose: the hub pack `hl_facts`, its `validate()` and `test_pack.py` know nothing about them, and the daily game (which plans from `HL_BUNDLED.categories`) is unchanged by the season. The hub cannot serve or replace them (bundled only).
- Setting `newyear` (TV.store): `auto` (default; shown 1 December – 15 January inclusive by the TV clock), `on` (always), `off`. Settings → «Новогодний режим: авто / всегда / выключен» cycles it; the side card says «показаны до 15 января / показаны всегда / появятся 1 декабря / спрятаны». Setting `snow` (default on): Settings → «Снег: идёт / выключен».
- When shown: home gets a «Новогодняя игра» tile (red→green with a garland and a snowflake mark, second in the menu; «Играть» keeps the initial focus), a gold greeting line («С наступающим!» in December, «С Новым годом!» to 20 January, «Новогодний режим включён» when forced out of season) and snowfall. The tile starts the endless mix «Всё новогоднее» (record key `newyear`). The theme list gets 6 more tiles after the regular 9 (the list scrolls): «Всё новогоднее» + the 5 themes, each with its own record. The phone lobby's «Тема» cycle offers «Всё новогоднее» right after «Всё подряд».
- Festive look on festive games (solo, result, party game): gold accent, card plates in red (кино), ice blue (холод), green (звери), gold (песни), wine red (история) with a big faint snowflake and a garland of bulbs (inline SVG), snow. Regular themes look exactly as in 0.1.
- Snow: 34 absolutely positioned elements (26 in the party game) in a layer with `z-index: -1` and `pointer-events: none` inside the screen, so it is painted *under* everything else and only shows on the bare background — never over a card or a number. Transform-only CSS keyframes (`translate3d` + rotate), 11–19 s per fall, no canvas, no filters, no JS timers.
- New number formats in the engine: `temp` (`−39 °C`, `+27 °C`, `0 °C`) and `kg` (`80 т`, `1 200 кг`, `3,5 кг`, `30 г`). `HL.FMTS` knows them; the hub pack's `FMTS` does not (it has no such categories).
- Name sizing fix (affects all themes): a name with a subtitle and 25–60 characters now uses the 40 px size, because two lines at 50 px plus the subtitle did not fit above the answer buttons (found with the festive names; no 0.1 name was affected in the tests).
- No festive daily game (skipped to keep the daily identical everywhere).

### Bundled festive set — 225 facts, written from memory

| id | title | items | gap | buttons |
|---|---|---|---|---|
| ny_films | Новогоднее кино | 49 | ≥ 3 years | Позже / Раньше |
| ny_cold | Где холоднее (средняя температура января) | 67 | ≥ 5 °C | Теплее / Холоднее |
| ny_animals | Зимние звери: вес | 32 | ×2.2 … ×400 | Тяжелее / Легче |
| ny_music | Новогодние песни (год появления) | 36 | ≥ 3 years | Позже / Раньше |
| ny_history | Зима в истории (что раньше) | 41 | ≥ 3 years | Позже / Раньше |

Least sure, all protected by the minimum gap but worth a look:

- **Temperatures** are rounded 1991–2020-style January normals; older normals are 1–3 °C colder for many Russian/Nordic cities (Санкт-Петербург −5 vs −7.8, Иркутск −17 vs −20.6, Москва −6 vs −7.8, Хельсинки, Рига, Осло, Стокгольм). Least sure: Великий Устюг −12 and Рованиеми −12 (−11…−13), Анадырь −22, Хатанга −31, Квебек −13, Монреаль −9, Анкоридж −8, Чикаго −4, Варшава −2, Барселона 10, Сингапур/Бангкок/Рио 27, Мельбурн 21. Станция Восток −32 is the January (summer) mean. The 5 °C minimum gap means two values that are each off by 2 °C still cannot swap.
- **Animal weights** vary a lot by sex, age and population; "typical adult (male where noted)" values were used and the ×2.2 minimum ratio is wide. Least sure: Северный олень 130 (males 100–200+), Овцебык 300, Росомаха 15, Рысь 20 vs Снежный барс 45 (they are paired; a big Siberian lynx can reach a small snow leopard's weight), Глухарь 4, Японский макак 10, Шерстистый мамонт 6000 (a scientific estimate, 4–8 t), Гренландский кит 80 т (75–100 т), Южный морской слон 3000.
- **Films**: Soviet production vs release year (Морозко 1964/1965, Ирония судьбы 1975/1976, Три орешка для Золушки 1973/1974 in the USSR). Least sure: «Старый Новый год» 1980 (TV film), «Снеговик-почтовик» 1955, «Когда зажигаются ёлки» 1950.
- **Songs**: «В лесу родилась ёлочка» 1903 is the poem (music 1905); «Лесной олень» 1971 (film «Ох уж эта Настя!»); «O Tannenbaum» 1824 (Anschütz text); «Времена года» Чайковского 1876; Vivaldi 1725 = publication.
- **History**: «Мороз Иванович» 1841, «Девочка со спичками» 1845, первая публичная ёлка в Петербурге 1852 (commonly cited, Екатерингофский вокзал), «Великий Устюг — вотчина Деда Мороза» 1998 (project start), first «Голубой огонёк» 1962.
- Song titles in English are kept in Latin (that is how they are known); each has a Russian subtitle. The engine's client-side cleaner would drop Latin names from a *hub* category, so these could not be moved to the hub pack as they are.

### Tests added / changed in 0.2.0

- `tests/common.py`: `new_page()/tv_app()` take `newyear='off'` (default, so the 0.1 tests see the 0.1 screens on any date) and `date='YYYY-MM-DDTHH:MM:SS'` (replaces `Date` in the page by an init script; the clock keeps ticking). `test_pack_client.py` sets the same `off` default for its own page; `test_game.py` presses ▼ four times to reach «Сбросить рекорды» (two new buttons in Settings).
- `node tests/engine_check.js`: the festive categories get the same checks as the 0.1 ones (shape, no duplicates, 300 single-theme runs each: only fair pairs, no repeats, never runs out before 27 pairs, answer balance 48–50 %), plus: ≥ 30 items, every item has a fair partner, ids do not clash, «Всё новогоднее» mixes (300 × 60 pairs: fair, no repeats, only festive themes, ≥ 3 themes per run), 300 party plans of 10, daily plan never festive, and the new number formats. (The new "every item has a partner" check is only enforced for the festive set: in 0.1's `country_pop`, Монако and Сан-Марино have no fair partner and are never asked.)
- `python3 tests/test_newyear.py` (144 checks): in season on «авто» the tile, greeting, snow (behind the content, no pointer events, CSS animation, no canvas, opaque cards), 6-focusable walk; themes list with the festive rows (scrolling, focused tile fully in view); «Где холоднее» 5 right + a miss (≥ 5 °C gaps, «−39 °C / +27 °C», own record, tile shows it); «Всё новогоднее» 12 right + a miss by keyboard (fair, no repeats, only festive, ≥ 3 themes, 3-pair segments, festive cards, no clipping on any pair), result with greeting + snow, «Ещё раз», abandon; Settings toggles auto → всегда → выкл → авто and snow off (no snow on home or in the festive game, colours stay); season edges: 1 Dec and 15 Jan shown, 30 Nov / 16 Jan / 10 Mar hidden, 10 Mar + «всегда» shown, 20 Dec + «выкл» hidden; the daily game is unaffected; 1280×720; no text < 28 px; no console errors; no network requests except the absent hub.
- `python3 tests/test_party_newyear.py` (72 checks, real hub on 127.0.0.1:8802): out of season the lobby cycle has no festive theme; in season one OK on «Тема» gives «Всё новогоднее»; a 10-round game with two emulated iPhones, every round festive, ≥ 3 themes, festive look and snow on the TV, phones name both items, podium and «Победа» on the phone of the player who was always right.
- Screenshots 70–84 in `shots/` (home in December / January / forced, game question and reveal for several themes, result, themes list, settings, no-snow game, lobby, party question/reveal/final, phone).

### Known weak spots of 0.2.0

- Not run on a TV: the snow's cost on the real Tizen GPU is unknown (34 composited elements; turn it off in Settings if it stutters).
- Snowflakes pass *behind* plain text on the bare background (headers, the question line, the result screen); they are small and dim, but they are not masked out there.
- The festive tiles sit after the 9 regular ones in the theme list, so they need two rows of scrolling; the home tile is the quick way in.
- Season dates come from the TV clock; a TV with a wrong date shows or hides the mode wrongly (use «всегда» / «выкл»).
- Party: the lobby itself has no festive look; the TV's party screen and the phones show the festive themes but phones are not decorated.

## English + Russian (BRIEF3, December 2026)

- Follows the kit 1.3 language (`TV.lang`; first start English; `localStorage['tv.lang']`; `?lang=ru` in tests).
  `TV.langButton('tv-btn--small')` is in the home header next to «Лучшая серия», and first in «Настройки».
- All TV texts, phone views (question, reveal, scores, «Ты в игре!», final place: "2nd place"), how-to, settings, toasts,
  festive greeting ("Merry Christmas!" to 26 Dec, then "Happy New Year!") are in both languages. Numbers in English:
  `17,098,246`, `1.43 billion people`, `146.2 million people`, `8,849 m`, years without «год», `776 BC`.
- Content: `src/data-en.js` (HL_EN) holds the English texts of every category and a Russian → English name map; `data.js`
  copies them into the bundled categories as `title_en, q_en, measure_en, hi_en, lo_en, asof_en` and items
  `name_en, sub_en` (same pack shape). Russian items without an English name are not shown in English (Soviet films,
  small Russian towns, Russian TV and sport stars); English-only rows (ids `<cat>:en<n>`, no `name`) add what a British /
  American family knows: British and American films, people (Austen, Burns, Turing, Attenborough, Adele…), UK landmarks
  (Gherkin, Blackpool Tower, Wallace Monument…), UK/US rivers and mountains, colonial-era city foundings, Christmas films
  and songs. Totals: Russian 648 + 245 festive; English 641 + 209 festive.
  `HL.localize()` / `HL.localizeSet()` (engine.js) turn a category into the TV language; the game and the tests use them.
- Pack `hl_facts`: every query also selects optional `?itemEn` / `?subEn` labels; items get `name_en` / `sub_en`
  (rivers: "flows into: …"), categories get the `*_en` texts (`CATEGORY_EN`, the same words as data-en.js). A duplicate
  English name leaves the less notable item Russian-only. `validate()` checks the English fields. In English the game
  ignores a hub category without English texts (the bundled one stays) and drops items without `name_en`.
- English facts written from memory (all protected by the same minimum gaps): Trent 297 km, Severn 354, Shannon 360,
  Waikato 425, Columbia 2000; Ben Macdui 1309 m, Snowdon 1085, Carrauntoohil 1039, Scafell Pike 978; One Canada Square
  235 m, Gherkin 180, Blackpool Tower 158, Sydney Harbour Bridge 134 (arch top), Salisbury spire 123, Angel of the North 20.
  Least sure: Liverpool 1207 (royal charter, not founding), Kolkata 1690, Miami 1896 (incorporation), Las Vegas 1905.
- Tests: `node tests/engine_check.js en|ru`, `python3 tests/<test>.py [ru]`; hubs on 127.0.0.1:8952 (party), 8953
  (festive party), 8954 (pack client); the "absent hub" is 8959. Screenshots: `shots/en/`, `shots/ru/`.

## 1.0.0 — standalone repository (BRIEF4, December 2026)

- Version 1.0.0, `description`/`description_en`/`repo` in game.json; README.md (English, then Russian), CHANGELOG.md,
  `docs/` (`python3 tests/screenshots.py`), `catalog/duntik__tizen_game_higherlower.json` (validated against the
  catalog's `packages.schema.json` of 25 Dec 2026) and `catalog/PULL_REQUEST.md`.
- Removed: the stale top-level `shots/*.png` (0.1/0.2), `tests/shot.py` (an ad-hoc screenshot helper on an old hub
  port), `dist/com.duntik.higherlower.ipk` (an LG build from before the English version), `__pycache__/`.
- The party tests type English player names on an English TV (Anna, Ben, Vera, George; Mum, Adam) and Russian
  names on a Russian one.
- The release asset is called `HigherorLower.tpk` (tools/export_game.py strips the spaces of `name_en`); the catalog
  manifest saves it as `HigherOrLower.tpk`.
- Photo credits (closes the open point of the first 1.0.0 draft):
  - Pack: right after each category is collected, `build()` asks the Commons API (`ctx.commons_api`, the hub's polite fetcher:
    its User-Agent, 1 request/s per host, retries with backoff on 429/5xx) for `prop=imageinfo&iiprop=extmetadata&
    iiextmetadatafilter=Artist|LicenseShortName|UsageTerms` of every distinct file, 50 titles a request (fewer when
    long non-Latin names would make the query string longer than 6000 bytes), `redirects=1`; normalised / redirected
    titles are mapped back. `Artist` is HTML: hidden spans, scripts and tags are stripped, entities decoded, spaces
    collapsed, cut to 40 characters with «…»; «Unknown author» and the like count as no author. Commons
    boilerplate seen in the first real build is cleaned (`clean_artist`): «See File history below for details.» /
    «See below.» / «see upload history» / «File:…» = no author; «No machine-readable author provided. X assumed …»,
    «(The) original uploader was X …», «X at English Wikipedia», «X on en.wikipedia» = X; «User:», «~commonswiki»,
    «(talk · contribs)», «(talk) 17:55, 1 June 2009 (UTC)», «(en:User:…)», «, see File history …», «(see upload log)» dropped. Licence =
    `LicenseShortName` (else `UsageTerms`), 30 characters. Item field `credit` = `"<author> · <licence>"`, or just the
    licence (anonymous public-domain files), or just the author; absent when Commons has nothing.
  - Why per category and not once at the end: the whole build shares the hub's 15-minute network budget, and the
    first cloud build with credits (25 Dec 2026) spent all of it on Wikidata 500s/429s in the last category, so
    the end-of-build credit step got "build time budget exhausted" and 0 of 1255 photos were credited. One
    `CreditBook` per build remembers what was asked, so a file in two categories is asked about once.
  - Commons never fails the pack: a failed request costs only its batch, 3 failures in a row stop asking; then the
    credit of the same photo from the previous good pack is reused; any bug in that step drops the credits of that category and logs.
    The log line is `photo credits: N of M photos (F files, R requests, X failed, Y reused …)`. `validate()` accepts
    `credit` only as text ≤ 80 characters without `<>`/newlines on an item that has `img`.
  - Game: `HL.localize` passes `credit` on (items with `img` only). `makeCard` adds `.hl-credit` to the photo band,
    shown only when the photo has loaded (`.has-img`), so a fallback plate never shows it: top-right, 30 px from the
    rounded corner, 17 px (16 px in the party game), 72 % white on a 50 % black tab. Text «Фото: <author> · <licence> /
    Wikimedia Commons» / "Photo: …"; a long author is cut with an ellipsis, the licence and the source always stay;
    without a credit just "Wikimedia Commons". It is the one deliberate exception to "no text < 28 px" (`JS_SMALL`
    skips it; `JS_CLIP` checks it stays inside the photo band, above the name and the value, clear of the tag).
  - Phones show no photos (text-only hub views), so there is nothing to credit there.
  - Tests: `tests/test_credits.py` (57 checks, offline, canned API JSON: HTML stripping, formatting, aliases,
    batching, outage, previous-pack reuse, budget gone late in the build); `test_pack.py` gets a fake Commons API next to the fake SPARQL endpoint
    (credits, one request per distinct file, User-Agent, validate rules); `test_pack_client.py` checks the caption
    text in both languages on every shown photo and none on fallback plates (screenshot `53-game-hub-photo-credit`).
- Festive home (5 tiles): the tiles are a little shorter now (`.hl-home.is-ny .hl-menu-tile`, padding 24 px,
  gap 16 px) — the focus ring of «Играть» used to overlap the language button in the header.
- Known test flake (not a game bug): `test_newyear.py` wants at least 3 festive themes in the 13 pairs of the
  «Всё новогоднее» run; the mix only forbids the same theme twice in a row, so A-B-A-B-A happens about once in
  50–100 runs. Rerun if it fails on that line.
