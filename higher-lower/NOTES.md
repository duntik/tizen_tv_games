# Больше-меньше — notes

Version 0.1.0. Built on `kit/` (TV kit) and `party/` (hub); neither was modified. `src/party.js` is a byte-identical copy of `party/party.js`.

## Files

```
src/data.js      bundled starter facts (HL_BUNDLED), exactly the pack shape
src/engine.js    pure logic: number formatting, fair-pair selection, difficulty ramp, pack merge (global HL)
src/game.js      screens: home, cats, howto, settings, game, result, party (lobby), pgame, pfinal
src/game.css     identity: hot orange-red «больше» / cold blue «меньше»
packs/hl_facts.py  hub content pack (Wikidata)
tests/           engine_check.js, test_pack.py, test_pack_client.py, test_game.py, test_party.py (+ common.py, shot.py)
```

## Data

Pack `hl_facts`, shape version 1 (the game passes `{version: 1}` to `Party.pack`):

```
{version, built: "YYYY-MM-DD", source,
 categories: [{id, title, q, measure, hi, lo, fmt, asof, gap: {mode, min, max},
               items: [{id, name, v, sub?, img?}]}]}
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

Wikidata content is CC0. Commons photos are loaded at runtime by URL (`Special:FilePath/…?width=640`), never bundled; each has its own free licence, and the game shows no attribution line (fine for private home use, would need one if published).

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
