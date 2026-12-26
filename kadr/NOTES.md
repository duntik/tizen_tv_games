# «Кадр» — notes

Guess the film by a frame, for the Samsung TV. Remote-only (solo) or with phones (party hub). Frames are NOT bundled
(copyright): they come at runtime from TMDB through the hub pack `kadr_films`, built on the owner's server with the
owner's own free TMDB key. Without the key/hub the game is fully playable in the text modes from the bundled set.

```
game.json            KadrGame01 / Кадр / Frame / 1.0.0 (+ descriptions, repo duntik/tizen_game_frame)
README.md, CHANGELOG.md, docs/ (screenshots + preview.png from tests/docs_shots.py), catalog/ (Apps2Samsung)
src/engine.js        rules without DOM (global Kadr; loads in Node): titles, typed-answer matching, pools, options, scoring
src/films.js         bundled set: 120 films with a one-line plot written for this game (CC0), no images
src/films-en.js      0.2: the English bundled set — 108 films/series for an English-speaking family (CC0)
src/game.js          screens, remote, phones, hub/pack status, image loading, pixel/tiles reveal, New Year mode
src/game.css         cinema-hall look (curtains, marquee, film strip), festive look
src/img/tmdb.svg     official TMDB logo for the attribution screen (unmodified, see Licences)
src/party.js         copy of ../party/party.js (unmodified)
packs/kadr_films.py  hub pack (TMDB) — copy to the hub's packs/; README.md there = owner's setup guide (Russian)
packs/kadr_config.example.json
tools/sync_seeds.py  copies the bundled list into the pack's SEEDS block (run after editing films.js)
tests/               engine, ES5, pack, solo, offline, party, 8 phones, New Year; fake TMDB server
```

Build: `python3 ../kit/build.py .` → `dist/KadrGame01.wgt`. Tests: `sh tests/run_all.sh` (`npm install` in tests/ once).

## 1.0.1 (25 Dec 2026)

- «Угадай фильм» / «По кусочкам»: a 3 s still picture first (`LEAD_MS`; `G.R.t0 = now() + leadMs()`): the coarsest
  pixel step, every cover closed, the TV clock at full time; the phone timer includes it (`leadLeft()`), and the hub's
  `ms` of a phone answer is counted from the end of it (`sent[pid].lead`), so speed points start with the clock.
  Paused (solo) during it, it goes on where it stopped (t0 moves by the pause).
- Phones: «Дальше» after the reveal (party.js 1.4 `nextVote`, majority of the players), «Ещё раз» / «В меню» on the
  result (`voteButtons`). `VERSION` 1.0.1.

## 1.0.0 — standalone repository (25 Dec 2026)

- Moves to its own repository `duntik/tizen_game_frame`: game.json has `name_en`, `description(_en)`, `repo`; the
  version on «Об игре» (`VERSION` in game.js) is 1.0.0 and `tests/test_es5.js` now checks it equals game.json.
  README.md (English, then Russian, with the TMDB notice), CHANGELOG.md, `docs/screenshots/` + `docs/preview.png`
  (made by `python3 tests/docs_shots.py`, ports 8946/8947; the play and phone shots use «По описанию» with the bundled
  films, because real frames are copyrighted and the fake-TMDB frames carry made-up titles), `catalog/`
  (Apps2Samsung manifest + pull-request text).
- Clean-up, no behaviour change: removed the old `dist/com.duntik.kadr.ipk`, stale screenshots, `__pycache__`; the
  owner's LAN address in packs/README.md became `<адрес-хаба>`; `tests/run_all.sh` reports failures and exits non-zero.
- The TMDB key never goes into the repository: `packs/kadr_config.json` is git-ignored and skipped by the export;
  only `kadr_config.example.json` (a placeholder) is committed.
- Tests after the clean-up (25 Dec 2026): engine 74, ES5 5 (+1 version check, 6), pack 51; English and Russian each:
  solo 154, offline 47, party 79, many 24, newyear 49; lang 24 — all passing.

## Languages (0.2.0, December 2026)

English and Russian (kit 1.3 `TV.lang`; a fresh TV starts in English; the choice is stored in `localStorage['tv.lang']`
for all games; `?lang=ru` in the address for tests). English name: **Frame** (marquee «FRAME», kicker «cinema on your
sofa»). Switch: the kit button `TV.langButton()` on the home screen (second row of the small links) and the row
«Language / Язык» in Settings — both reload the page in the other language.
- Every TV text, toast, dialog, key hint, the setup guide, «About» and every phone view the game sends is in both
  languages (`L(ru, en)` in game.js; engine texts — categories, modes, levels — through `Kadr.setLang`). The phone
  page's own texts follow the room language (party 1.3, room created with `TV.lang`).
- **Content is separate, not translated.** Categories differ by language: English has Animation, Hollywood, **British**
  (new, English only), TV series, Family, Christmas films; Soviet and Russian cinema are Russian only. The English
  bundled set (`films-en.js`, 108 items: hollywood 39, british 30, cartoons 42, series 18, kids 70, newyear 16 — items
  are in several categories) has its own plot lines, e.g. Paddington: «A polite young bear from Peru in a red hat
  arrives in London and is taken in by the Brown family.»; Only Fools and Horses: «Two brothers from Peckham sell dodgy
  goods from a three-wheeled van…». Same rules as the Russian set: no word of the title in the plot (checked), years =
  commonly cited release year. Films chosen are family-friendly (PG/PG-13/12A; no 15/R titles such as Love Actually).
- Item shape: the same items carry English fields `te` (title), `ae` (accepted answers), `de` (plot line).
  `Kadr.cleanItems(data)` builds the items of the current language; an item without an English title is not used in
  English (and one without a Russian title is not used in Russian). Bundled English ids are `e1…`.
- Prefs keep the chosen categories per language (`prefs.cats` / `prefs.cats_en`); «Фильм дня / Daily film» has its
  own result per language (`daily` / `daily_en`), the streak is shared (a day counts once). Typed answers: `&` = «and».
- Pack `kadr_films` (still version 1, same pack): every discover list is read in `ru-RU` and in `en-US` (lists of
  Russian-language films only in ru-RU) → `te` from the English page, `de` from the first sentence of the en-US
  overview when it has 40–170 characters and names no word of the title (else none). Two new lists «british»
  (`with_origin_country=GB`, movie PG-13 and family TV). The 108 English curated films (`SEEDS_EN`, synced from
  films-en.js by tools/sync_seeds.py) are matched on the English lists first and searched in en-US otherwise; they carry
  their hand-written `de` and the curated English title. `validate()`: a title in at least one language, `te` Latin
  without Cyrillic, title+year unique per language. Extra requests per build: about +30 discover pages and up to 108
  searches (fewer: most curated films are on the lists) — the first build stays within the hub's 15 minutes because
  frames are fetched only until the time budget (720 s) and completed by the next daily build.
- **The real TMDB en-US responses have not been seen** (blocked here); the fake TMDB returns English titles/overviews
  for en-US. Things to look at on the first real build: the share of items with `te`, how many overviews pass the
  plot-line filter, `with_origin_country` results for «british».

## Modes

| mode | what | needs |
|---|---|---|
| Угадай фильм | frame starts as 6×3 pixels, gets finer every 3 s (6→10→16→24→36→56→90 columns) while the zoom eases out from ×1.32; 20 s; 1000→250 points by speed | frames |
| По кусочкам | sharp frame under a 5×4 grid of covers, one opens per second | frames |
| Год выпуска | sharp frame + title (offline: an intertitle with the title and plot line); remote year picker (◀▶ ±1, ▲▼ ±10, digits), phones: number pad; exact 1000, −80 per year, 0 from 10 years; +200 to the closest (2+ players) | — |
| По описанию | plot line on a silent-film intertitle, 4 options; reveal shows a frame when the pack has the film | — |
| Кадр дня / Фильм дня | 5 rounds, same films, frames and option order for everybody that day (seeded by TV.dayNumber), record + streak, replay without record | — |
| Хардкор (phones) | title typed on the phone, 30 s; typos tolerated (Levenshtein 1–3 by length, ё/е, punctuation, «, или …», «: …» short forms, original title); host can flip any verdict with OK | phones |
| Новогоднее кино | seasonal tile 1 Dec–15 Jan, festive lobby with the «Новогоднее кино» category, gold/red/green look, garland, CSS snow | — |

Categories: Советское кино, Мультфильмы, Голливуд, Сериалы, Детское, Российское кино, Новогоднее кино (seasonal; its
tile and category say only «Праздничная подборка — сюрприз» / «Праздничное кино — сюрприз»). Difficulty = rank by TMDB
vote count inside the chosen pool: лёгкая top 40 %, средняя top 75 %, сложная the rest, любая all. Wrong options come
from the game's categories and a similar era first, never a sequel/namesake of the answer. Films seen recently on this
TV (last 400) are avoided.

Pixel reveal implementation (weak TV): the loaded frame is drawn once into a 160×90 canvas; each step draws that into a
tiny canvas (cols × rows) shown at 1120×630 with `image-rendering: pixelated` — one small drawImage every 3 s, no
filters, no animation loop. Zoom = a transform transition per step. Tiles = 20 elements with opacity/transform.
Secrecy: before the reveal the TV DOM has the 4 options in random order and nothing marking the right one (no classes,
data attributes, alt text; the sharp image under the pixels has opacity 0 and a TMDB path that does not contain the
title); phones get option ids "0"–"3" and the answer only in the reveal update.

## Data

**Hub pack `kadr_films`** (version 1, same item shape as the bundled set):
`{version, source:"tmdb", built, img_base, attribution, items:[{id:"m12345"|"t1399", k, t, o, alt[], y, v, cats[], img[], d?, ix?}], stats}`.
Built from TMDB API v3 (`api_key` param or v4 Bearer token):
- `/configuration` → `images.secure_base_url` (the TV uses `w1280`, or `w780` with «Качество кадров: экономное»);
- `/search/keyword` for `christmas`, `new year's eve`, `new year`, `santa claus` (exact names only) → New Year list;
- `/discover/movie|tv` with `language=ru-RU`, `sort_by=vote_count.desc` — 11 lists (Soviet ru ≤1991, Russian ru ≥1992,
  animation (PG), Russian animation, family animated series, Hollywood en PG-13 no animation/horror, family PG, en
  series and ru series without crime/war/docs/reality/talk/news, New Year keywords PG-13 and ru); 43 pages max;
- `/search/movie|tv` for each of the 120 curated films (title + year ±1; fallbacks: original title, the other kind);
- `/movie|tv/{id}/images?include_image_language=null` → backdrops with no language (no text), 16:9 ±, ≥780 px wide,
  best voted first, up to 6.
Russian title required (Cyrillic), adult excluded, minimum vote counts per category; `exclude_ids` in the config.
Request budget: the hub allows ≥1 s between requests to one host and 15 min per build, so the pack stops fetching
frames after `time_budget_s` (720 s); unfinished films keep their main backdrop, and the daily rebuild reuses frames from
`ctx.previous` (refreshed after 60 days) and completes the rest. `validate()` rejects wrong shape/version, < 50 items,
non-Russian titles, bad years/categories/frame paths, duplicate ids, same title+year twice, < 80 % with frames.
No key → `NO_TMDB_KEY:` error; key refused (401) → `BAD_TMDB_KEY:` — the TV reads these from `GET /packs` and explains.

**The real TMDB API has NOT been called** — api.themoviedb.org and image.tmdb.org are blocked from this sandbox (403
from the proxy). The pack is written from TMDB's documentation (developer.themoviedb.org: discover-movie parameters,
image-languages, image-basics, authentication, rate-limiting) and tested against `tests/fake_tmdb.py`, which mimics the
endpoints and response fields. First thing to do on the server: `python3 server.py --build-pack kadr_films` and read the
summary (counts per category, «N of 120 curated films found», which seeds were not found).

TMDB terms (developer FAQ): free for non-commercial use with attribution; the app must show an approved TMDB logo, less
prominent than its own, plus «This product uses the TMDB API but is not endorsed or certified by TMDB», typically on an
About/Credits screen — done on «Об игре». Rate limit: the old 40 req/10 s was removed in 2019; the upper limit is
"in the 40 requests per second range", respect 429 — the hub's 1 req/s is far below.

**Bundled `src/films.js`**: 120 films/series/cartoons written for this game (title, commonly cited year, categories, one
plot line that contains no word of the title — checked by tests). Per category: soviet 55, cartoons 52, kids 67, series
21, hollywood 19, russian 14, newyear 20. Years I consider borderline (production year vs premiere, the commonly cited
one is used; TMDB may say +1): «Москва слезам не верит» 1979 (premiere Feb 1980), «Гостья из будущего» 1984 (TV 1985),
«Д’Артаньян и три мушкетёра» 1978 (TV Dec 1979), «Приключения Электроника» 1979 (TV 1980), «Девчата» 1961 (1962),
«Морозко» 1964 (1965), «Ирония судьбы» 1975 (TV 1 Jan 1976), «Любовь и голуби» 1984 (1985), «Смешарики» 2004.
Plot lines I was less sure about and phrased cautiously: «Зима в Простоквашино», «Когда зажигаются ёлки», «Воронины»
(Костя — спортивный комментатор), «Папины дочки» (жена уезжает за границу), «Последний богатырь». In the year mode the
pack's TMDB year is used when frames are available.

**Wikimedia Commons fallback (`kadr_commons`)**: researched and skipped. Commons keeps film screenshots only for public-
domain films: for Soviet films Russian law protects audiovisual works for 70 years after the death of the last of the
director/writer/composer etc., so the 1950–80s comedies and cartoons a family knows are not on Commons as stills (posters
and occasional PD-ineligible frames are deleted on review); what is reliably PD (pre-1929 US silents, a few unrenewed
1940–60s US films) is unknown to the family and would make an unfun game. The bundled text modes are the offline answer.

## Hub limits met (no change made to party/)

- The hub can only serve static files from `phone/` (`Handler.static`) — there is no way for a pack to publish a cache
  of resized JPEGs. So the TV loads frames straight from `image.tmdb.org`. A hub feature that would help the weak TV:
  `GET /packs/<name>/files/<path>` serving files a pack writes into `data/<name>.files/` (the pack could then store
  w780 copies once and the TV would never leave the LAN). Not implemented — party/ is off limits.
- The pack's fetch helper rate limit is global (`--fetch-interval`, 1 s per host) → first build ~13 min; the pack is
  incremental to live with it.
- A pack can only fail a build by raising; the hub logs a non-PackError as «crashed» with a traceback, so a missing
  key shows a traceback in the hub log (the message in `/packs` is clean: `KeyMissing: NO_TMDB_KEY: …`).
- Phone page limits known from BRIEF2 (choice ≤ 8, header cut, no local countdown) did not matter here.

## What is verified (Chromium via Playwright, 1920×1080, file://, keyboard only on the TV)

0.2.0: `sh tests/run_all.sh` runs every browser test twice — English (default) and Russian (`GAME_LANG=ru`, the page
gets `?lang=ru`) — plus `test_lang.py`. Ports now 8940 (hub), 8941 (fake TMDB), 8949 (closed port = no hub). Results of
the last run (25 Dec 2026): engine 74, ES5 5, pack 51; English: solo 154, offline 47, party 79, many 24, newyear 49;
Russian: solo 154, offline 47, party 79, many 24, newyear 49; test_lang 24 — all passing. Screenshots: English ones end
in `-en.png`. Test infrastructure note: in headless Chromium a `file://` page that is reloaded within a short time after
a large localStorage write (the cached pack) sometimes sees an older committed copy of localStorage; `reload_keep()` in
tests/common.py carries the storage over to the next document (a real TV restart was not affected in any way we could
check — it is a test-environment effect, but it is unverified on the TV).

0.1.0: `sh tests/run_all.sh` — 448 checks, all passing (last run ~6 min):
- `test_engine.js` 52: bundled data (sizes, uniqueness, no title words in plots, New Year description has no title),
  title normalisation and typed-answer matching (typos, short forms, English original), pools/difficulty, seeded
  rounds, 200 random option sets (4 distinct, unrelated, answer at the stored index, every position used), New Year
  options only from New Year films, scoring (speed, year, closest bonus and ties), pixel/tiles steps, cleanItems.
- `test_es5.js` 4: engine.js, films.js, game.js, party.js parse as ES5 (acorn).
- `test_pack.py` 40: build through the hub's own CLI against the fake TMDB (shape, attribution, Russian titles, frames
  text-free 16:9, `include_image_language=null` sent, all categories filled, 120/120 curated films found, plot lines and
  accepted answers merged, no horror / R-rated / crime series, size), incremental rebuild with 0 frame requests,
  time budget 0, no key / wrong key (key not echoed) / v4 token / env var, validate() catches junk; a running hub
  without a key reports NO_TMDB_KEY in /packs, then key + POST rebuild → ok.
- `test_solo.py` 154: focus walk + text ≥ 28 px + nothing outside the stage on every screen; frame mode: pixel step 0
  = 6 columns, ≥16 after 6 s, zoom eases out, sharp frame hidden, secrecy checks, speed points match the formula,
  wrong answer, 20 s time-out, pause freezes the clock (and hides the frame), result + record, record after reload;
  tiles (20 covers, ~1/s) + TV reload mid-game → «Продолжить игру» → same frame, score and films; abandon; year picker
  (▶▶▲◀, digits) and year points; plot (intertitle, frame at the reveal); daily (same films/options on another TV the
  same day, other films next day, stored result + streak, replay dialog); all frames failing → «Плёнка не крутится» →
  play by plot; no console errors.
- `test_offline.py` 46: no hub — chips, explanation, locked frame tiles, setup screen, full plot game from bundled
  films, year with title cards, «Фильм дня»; network = only `/health` and `/packs/kadr_films.json` on the hub address;
  hub without key → «нет ключа TMDB на сервере», wrong key → «TMDB не принял ключ», right key → «Проверить» → the
  screen follows the build and the frame modes unlock without restarting the app.
- `test_party.py` 79: QR decodes to the join URL, 3 phones, phone options = TV options, nothing marks the answer on the
  phone, speed ranking, early reveal when all answered, phone reveal texts, phone reload mid-round, «Открыть ответ»,
  late joiner, 10 s grace for a phone that went dark (revealed after 8–13.5 s), TV reload mid-game (same room, scores),
  final standings on TV and phones, Хардкор (typo accepted, wrong rejected, host override both ways), year with number
  pads (1200 / 560 / 0).
- `test_many.py` 24: 8 phones — lobby, question, reveal and typed reveal stay inside the screen and never under
  «Дальше» («и ещё N»), standings with 8 rows.
- `test_newyear.py` 49: tile on 1 Dec / 20 Dec / 15 Jan, not on 30 Nov / 16 Jan / July; description and category
  without examples; festive lobby (gold accent, garland, 30 flakes behind the screens, pointer-events none), 7
  categories in season, festive game uses only New Year films, normal look back at home; settings always/off/auto and
  snow off; festive without frames switches to plot.

Screenshots in `shots/` (TV 01–64, phones p01–p10) were looked at; fixes made after looking: reveal focus, lobby QR
redraw, side column overflow with phones, stuck screen spacing, NY tile title, «Об игре», answers label clipping.

## Not verified / known weak spots

1. **Real TMDB never called** (see above). Field names and parameters follow the docs; the keyword ids, the exact share
   of films with a Russian translation, and how many Soviet films pass the vote minimums are unknown until the first
   real build. Expect to tune `MIN_VOTES` / page counts after reading the build summary.
2. **Nothing ran on the TV.** Canvas drawImage of a cross-origin TMDB image (tainted canvas, display only) and
   `image-rendering: pixelated` are standard Chromium behaviour but untested on Tizen; loading 1280-px JPEGs from the
   internet on the TV is untested for speed (the next frame is preloaded during the reveal; «экономное» = 780 px).
3. Frames are TMDB backdrops: "text-free" by language tag only; some backdrops are promo art rather than real stills,
   which can make a round too easy or odd. Family filter relies on TMDB genres/certifications; `exclude_ids` exists.
4. Once (1 of ~6 runs) a TV reload in test_party ended in a new room code instead of resuming; not reproduced in the
   following runs and not explained (party.js resume logic looked fine in a focused repro). If it happens on the TV the
   game handles it (phones must re-join).
5. The owner's TMDB sign-up steps (form fields) are written from memory of the site; they may differ slightly.
6. Typed answers: digits vs words («17 мгновений» is listed as an alt for that one film only) and very loose spellings
   are not matched — the host override covers it.

## Licences

- Game code, `films.js` texts, icon: written for this project.
- `src/img/tmdb.svg`: TMDB's official «blue_short» logo, unmodified, used only for the required attribution
  (TMDB brand rules: approved logo, no colour/aspect changes, less prominent than the app's own). Source: TMDB's
  logo set (same file, byte-identical, found in three independent public repos under its official file name
  `blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg`).
- TMDB data/images: never stored in the game; fetched at runtime under the TMDB API terms (non-commercial, attributed).
- `party.js`: from ../party (embeds qrcode-generator, MIT).
