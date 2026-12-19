# Хронология (timeline) — notes

Slug `timeline`, id `TimelineTV`, version 0.2.0 (0.2.0 adds the seasonal New Year mode, see below). Built on `kit/` (TV kit) and `party/` (party hub); neither was modified.

```
game.json
src/index.html  boot.js  data.js  newyear-data.js  game.js  party-mode.js  game.css  icon.svg  icon.png
src/party.js tvkit.js tvkit.css      copies (party.js from party/, kit files via build.py --dev)
packs/timeline_events.py             content pack for the hub
tests/test_solo.py  test_party.py  test_newyear.py  test_pack.py  common.py  (decode-qr.js, package.json: dev-only QR decoder)
shots/                                screenshots written by the tests
dist/TimelineTV.wgt
```

## What is in the game

- **Home** — «Играть», «Игра дня», «С телефонами», «Как играть», «Настройки».
- **Classic** («Играть» → hall): 3 lives, one card on the line to start, place cards until the lives or the deck run out. Record per hall. 8 halls: «Всё вместе» + 7 categories.
- **Игра дня**: 1 starting card + 10 cards, no lives, score out of 10. Seed `timeline-day-<TV.dayNumber()>`; built **only from the bundled set** so it is identical on every TV regardless of the hub. The first attempt of the day counts; a replay is allowed and flagged.
- **С телефонами** (party hub): 6–8 rounds; rounds 1–2 have 4 events (50 s), later rounds 5 events (65 s). Every phone gets the same events in an `order` view. 1 point per event in its exact position, +2 for a perfect order; ties are broken by total answering time. TV shows who has submitted, then sorts the cards, opens the years one by one, and shows the scoreboard; final podium.
- **Layout of the line** (the core): the insertion slot is fixed in the centre of the screen and carries the kit's focus ring; the line slides under it. The two neighbours are full-brightness cards; one more card on each side is dimmed; arrows at the edges say there is more. Under it a mini-map shows every card as a tick with its year (labels are dropped only where they would collide; the two neighbours are always labelled), a frame around the part shown large, and a diamond at the insertion point. Above the line the prompt says it in words: «Между 1947 и 1955?».
- Fairness: a deck never contains two events of the same year (classic, daily and each party round); BC years are written «N до н. э.»; card texts are checked not to contain their year (bundled data: by the tests; hub data: by the pack and again by the game).

## Data

### Shape (pack `timeline_events`, version 1 — bundled file uses exactly the same shape)

```json
{"version": 1,
 "categories": [{"id": "russia", "name": "История России"}, ...],
 "items": [{"id": "b-space-11", "t": "Полёт Юрия Гагарина", "y": 1961, "c": "space"},
           {"id": "Q83495", "t": "«Матрица»", "d": "фильм · реж. …", "y": 1999, "c": "cinema", "n": 142}]}
```

`t` card text (never contains the year), `d` optional second line, `y` year (negative = BC), `c` category id, `n` sitelinks (pack only, ignored by the game). Categories are fixed: `russia world science cinema music space sport`.

Loading: `Party.pack('timeline_events', TIMELINE_BUNDLED, cb, {version: 1})`. The game starts on the bundled set at once and **merges** hub/cache items into it when the pack answers (bundled cards win on equal id or equal text; every incoming item is re-validated in `clean()` in `game.js`). So the hub only ever adds cards.

### Bundled starter set — `src/data.js`

446 events written by hand from memory, no third-party text: История России 74, Всемирная история 70, Изобретения и открытия 66, Кино и мультфильмы 65, Музыка 66, Космос 52, Спорт 53. Inside every category all years are distinct; over the whole set there are 244 distinct years (that is the deck size of «Всё вместе»).

Selection rules I applied: one well-known year; for Soviet films only those whose production year and premiere year coincide (this is why «Бриллиантовая рука», «Ирония судьбы», «Кавказская пленница», «Москва слезам не верит», «Белое солнце пустыни» etc. are deliberately absent — their two years differ); no politically charged recent events; no disasters with many victims except long-established history.

**Cards I am less than fully sure about / conventional dates** (please review):

- «Гутенберг напечатал свою Библию» — 1455 is the conventional date (printing finished c. 1454–1455).
- «Призвание Рюрика (по летописи)» — 862, legendary, marked «по летописи».
- «Первые Олимпийские игры в Древней Греции (по традиции)» — 776 BC, traditional.
- «Начало восстания Спартака» — 73 BC (some sources give 74).
- «Галилей впервые направил телескоп на небо» — 1609 (publication was 1610).
- «Публике представлен компьютер ЭНИАК» — 1946 (built 1945; wording chosen for 1946).
- «Основан Большой театр» — 1776, the theatre's official founding date.
- «Рахманинов впервые исполнил Второй концерт целиком» — 1901 (parts were played in 1900).
- «Мусоргский написал „Картинки с выставки“» — 1874 (published 1886).
- «Вивальди издал „Времена года“» — 1725 (written earlier).
- «Впервые прозвучала песня „Катюша“» — 1938.
- «Доклад Хрущёва…», «В СССР отменены продовольственные карточки» (1947), «Достроена Останкинская телебашня» (1967) — sure of the year, wording is mine.
- Films: years are the year of first release («Кин-дза-дза!» 1986, «Вий» 1967, «Золушка» 1947, «Движение вверх» 2017 — released 28 December 2017, «Иван Царевич и Серый Волк» 2011 — released late December 2011).
- «Александр Овечкин побил рекорд Гретцки по голам» — 2025; «Олимпийские игры в Париже» — 2024: recent, from memory.
- «Заработала сеть биткойна» — 2009 (the paper was 2008); «Завершена расшифровка генома человека» — 2003 (draft was 2000–2001); «Объявлено об открытии бозона Хиггса» — 2012.

Nothing in the set was verified against an online source: the machine had no access to one.

### Hub pack — `packs/timeline_events.py`

12 SPARQL queries against Wikidata (films and animated films by P577 with director; albums, singles/songs by P577 with performer; operas by P1191 with composer; spacecraft by launch date P619; discoveries/inventions by P575; battles and treaties by P585; dated events with country Russia / Russian Empire / USSR / Tsardom; Summer and Winter Olympics and FIFA World Cups by P580/P585 with host). Notability = sitelink thresholds, top 300 per category. Only best-rank statements with at least year precision; an item with two different years is dropped; labels with a 4-digit number, the item's own year, or a year in a trailing parenthesis are dropped; identical texts are all dropped (a city that hosted the Olympics twice, two films with one title and director); tragedy/election keywords are filtered; BC dates are not emitted at all (the RDF year numbering differs by one from the historical one and I could not check it live). Each query is independent: a failing one is logged and that category is taken from the previous good build.

**The real queries have NOT been executed.** `query.wikidata.org` is blocked from the development machine (proxy 403 on the single probe). Tested only against canned SPARQL JSON through the real `server.py --build-pack` (see `tests/test_pack.py`). Before relying on it, run on the home server:

```
python3 /opt/party/server.py --packs-dir <folder with timeline_events.py> --build-pack timeline_events --out /tmp/t.json
```

Likely trouble spots when it first meets the real service: (1) query time-outs for films / albums / singles (large classes filtered by sitelinks) — lower `PER_CATEGORY` does not help, raise the `FILTER(?links >= N)` thresholds; (2) the «Россия» query is broad (any dated item with P17 = Russia…) and may return odd items — read the output and extend `_BLOCK`; (3) the property path `(p:P580|p:P585)` / `(psv:P580|psv:P585)` in the sport queries can pair a P580 statement node with a psv:P585 value only if both exist on the same node, which never happens, so it should be safe — but it is untested; (4) wording of machine-built cards («Запуск: Вояджер-1», «Гелий — химический элемент — когда открыли?») is serviceable, not beautiful.

To deploy: copy `packs/timeline_events.py` into the hub's `packs/` folder; no restart needed.

### Licences

- Bundled events: facts and my own wording; no copied text.
- Wikidata content (hub pack): CC0.
- `src/party.js`: copy of `party/party.js`, embeds qrcode-generator 2.0.4 © Kazuhiko Arase, MIT (header kept in the file).
- `tests/node_modules` (jsqr — Apache-2.0, pngjs — MIT): development-only, used to decode the QR screenshot; not part of the `.wgt` and can be deleted (re-create with `cd tests && npm install`).
- No images, fonts or other third-party assets. The icon is my own SVG.

## Новогодний режим (0.2.0, seasonal)

**Visibility.** Setting «Новогодний режим»: *Авто* (default — shown from 1 December to 15 January inclusive by the TV clock, `new Date()` local time), *Всегда*, *Выключен* (`TV.store` key `festive` = `auto|on|off`). Setting «Снег на праздничных экранах» (`snow`, default on). Both are rows 2–3 of Settings.

**What appears while it is visible.**
- Home: the decorative rail under the lead is replaced by a garland and two tiles — «Новогодняя хронология» (classic game, 3 lives, in «Новогодний зал»; autofocused in season) and «Новогодние игры». Eyebrow and lead text change.
- Halls: a 9th, tall hall «Новогодний зал» in the first column (5-column grid); its record is `rec.newyear`.
- «Новогодние игры» (screen `nydecks`): a 5×2 grid of 10 fixed, hand-curated decks — 1 starting card + 10 cards each, in a fixed order (fully deterministic, same on every TV), scored out of 10 like the daily game, no lives. Per deck `nyDecks[i] = {best, plays}`; a tile shows ✓ (played) or ★ (10/10) and the best score; header chip «Пройдено N из 10». Result: score, marks, best in this game, games played, «Игра N+1» / «Ещё раз» / «Все игры».
- Party mode: the hall button cycles through «Новогодний зал» too (only while visible; a saved `partyPrefs.cat = newyear` falls back to «Всё вместе» out of season).
- The festive hall is **never** part of «Всё вместе», the daily game, or the hub pack (the hub cannot add to it).

**Decks:** 1 Наше новогоднее кино · 2 Мультфильмы · 3 Зарубежное Рождество · 4 Песни и музыка · 5 Сказки и книги · 6 Стихи и картины · 7 Традиции и календарь · 8 Дед Мороз и Санта-Клаус · 9 Зимний спорт и полюса · 10 Всего понемногу. Each has 11 distinct years (checked by the test).

**Look.** Stage class `tl-ny` (festive game/result/decks screens): gold accent instead of teal, warm paper, green rail, static red glow bottom-left, red kicker on the cream hand card. `tl-snowing`: a layer of 34 flakes (28 dots + 6 SVG snowflakes) inserted as the **first child of the stage**, so every screen paints over it; `pointer-events: none`; each flake has one linear `transform` keyframe animation (12–32 s); no canvas, no blur/filters; `display: none` when off, so the animations stop. In the festive look the cards, slot and hand card are fully opaque (dimmed cards fade their *content*, not the card) and the years outside cards (map labels, prompt) sit on a dark pill, so no flake ever shows through a card or a year. The edge «шторки» of the line are hidden in this look (they would cut rectangles out of the snow/glow), and cards farther than the two neighbours are hidden instead. Home/halls/settings in season get snow only (teal stays). Garlands are inline SVG; a third of the bulbs blink with an `opacity` animation.

### Festive data — `src/newyear-data.js` (`TIMELINE_NEWYEAR`)

141 hand-written events (same item shape as the main set plus `k` = theme, shown as the kicker on the hand card): Наше кино 9, Мультфильмы 24, Зарубежное кино 6, Песни и музыка 24, Сказки и книги 14, Стихи и картины 11, Традиции 26, Зимний спорт 15, Холод и полюса 12. 137 distinct years; four years are shared on purpose (both cards too good to drop; decks and the classic deck never deal both): 1937 (Снегурочка на ёлке / «Северный полюс-1»), 1955 («Снеговик-почтовик» / NORAD), 1983 («Падал прошлогодний снег» / −89,2 °C на «Востоке»), 1984 («Зима в Простоквашино» / «Last Christmas»).

Deliberate choices: «Ирония судьбы» is the TV premiere on 1 January **1976** (filmed 1975); «Чародеи» — premiere 31 Dec 1982 («Три белых коня» is on the same card); «Пять минут» is on the «Карнавальная ночь» card (1956); films/cartoons use their release year; nothing tragic (no «Девочка со спичками», no Scott's expedition, no Christmas truce), no politics beyond neutral calendar facts.

**Least sure (please review):**
- «Морозко» 1964 — the film's year; the cinema premiere may have been in early 1965.
- «Двенадцать месяцев» (телефильм Граника) 1972; «Снегурочка» (Иванов-Вано) 1952; «Снеговик-почтовик» 1955; «Дед Мороз и Серый волк» 1978; «Ну, погоди!» New Year episode (№ 8) 1974.
- «Снегурочка впервые пришла на ёлку вместе с Дедом Морозом» (Дом союзов) 1937 — widely repeated, not checked.
- «Рождество 7 января стало выходным днём в России» 1991 (decision of late Dec 1990, first day off 7 Jan 1991).
- «Первое известное упоминание Рождества 25 декабря — в Риме» 336 (Chronograph of 354).
- «По преданию, в Риге нарядили первую ёлку» 1510 — legend, worded as such.
- Тютчев «Зима недаром злится…» 1836, «Чародейкою Зимою…» 1852; Есенин «Берёза» 1913 (written; published 1914); Шишкин «Зима» 1890; Одоевский «Мороз Иванович» 1841; Бажов «Серебряное копытце» 1938; Маршак «Двенадцать месяцев» 1943.
- Чайковский «Времена года» 1876 (published monthly through 1876); Лерой Андерсон «Sleigh Ride» 1948; Бинг Кросби *recorded* «White Christmas» 1942 (first sung on radio at Christmas 1941 — card says «записал»).
- Первый чемпионат мира по фигурному катанию (Петербург) 1896.
Nothing was checked against an online source.

**Verified (Chromium, keyboard only):** `python3 tests/test_newyear.py` — season boundaries (30 Nov / 1 Dec / 15 Jan / 16 Jan, also by pinning the page clock), hidden in June on «авто», shown on «всегда», hidden in December on «выкл»; home/halls/decks/game/result screenshots with the 28 px and safe-area checks and focus-graph walks; snow layer structure (under the screens, no pointer events, transform animations only, no filters, no canvas) and an `elementFromPoint` sweep proving no flake is on top of a tile/card/slot/year; all 141 texts fit the hand card, the line card and the party cards; 10 decks × 11 distinct years; a deck dealt identically twice and after a reload; a deck played to 8/10 → best saved, survives a reload, worse replay keeps the best; deck 10 at 10/10 (★); «Игра 2» from a result; classic game in the festive hall (137-card deck, no shared years, record `rec.newyear` shown on the hall tile); the snow switch; reset clears `nyDecks`; a party round in the festive hall through the local hub with one emulated phone. The two older suites pin the page clock to June so they keep testing the classic layout. Two latent flakes in `test_party.py` were fixed on the way: the BC-year parse in the reveal-order check (`'480до н. э.'`) and a race after the TV reload (it now waits for the re-dealt round, not just for phase `ask`).

**Not verified / weak spots:** performance of 34 animated layers on the real TV GPU (each is a small composited layer; if it stutters, lower the count in `snowLayer()` in `game.js`); the TV clock/time zone deciding the season; party screens keep the teal look even in the festive hall (no snow there); the four shared years mean a festive classic game holds 137 of the 141 cards.

## Verified (desktop Chromium via Playwright, keyboard only on the TV page)

- `python3 tests/test_solo.py` — hub absent: every screen, focus-graph walk on every screen, classic game with 3 / 8 / 15 / 31 cards (slot centred, neighbours fully visible and highlighted, map ticks and labels without overlap), wrong placement flow, lose, record, no-record, win by exhausting the «Космос» deck (51 placements), BC labels, daily determinism (two starts + reload + different day), daily result and replay, abandon flows (also mid-animation), persistence across reload, reset, no network requests other than the two hub probes, scaled 1280x800 window.
- `python3 tests/test_party.py` — real hub on 127.0.0.1:8802, TV page from file://, 4 emulated iPhones: pack from hub merged (junk refused), QR decodes to the join URL, lobby options, 6 rounds with: perfect / partial / untouched answers, phone reload mid-round, late joiner, a phone closing and later returning, host revealing early, **TV page reload mid-round and resume**, hub killed and restarted mid-game, timer expiry, final podium, play again, close room; then hub down at start: pack from cache, phone mode unavailable, solo still works.
- `python3 tests/test_pack.py` — the pack builder and `validate()` against canned data; bundled set obeys the pack's rules.

## Not verified

- **Nothing was run on a real TV.** In particular: the serif font stack for years and titles (`Georgia, "PT Serif", "Noto Serif", "Times New Roman", serif`) — the TV will substitute whatever serif it has, or a sans; widths were not tuned for that. `-webkit-line-clamp` (used to clamp card text) and the `rotateX` flip are standard in Chromium but untested on Tizen 10. Performance of ~40 simultaneously transitioning cards on the TV GPU is unknown (cards more than 5 places from the slot are `visibility: hidden`).
- Real phones (only Chromium's iPhone emulation), real Wi-Fi, more than 4 players in my own test (the scoreboard shows 8 lines, the final 3 + 5; the rest are "и ещё N").
- The real Wikidata queries (see above).

## Known issues / weak spots

1. Party scoring is by exact position, as the phone's `order` reveal shows it. One early card placed last shifts everything and scores 0–1 even if the relative order was mostly right. A "longest correctly ordered run" score would be kinder but would not match the ✓/→N marks on the phone.
2. After a TV restart in the middle of a round the round is dealt again (same events, full timer): answers given to the interrupted deal are discarded, because the hub does not replay events that arrived while no host page existed.
3. A late joiner gets the running round only if at least 20 s remain; otherwise they wait for the next round. A phone that drops off during a round (reload, locked screen) is waited for 10 s before «все ответили» can trigger the reveal; a phone that was already offline when the round started is not waited for.
   Results at hand-over of 0.2.0: solo 205 checks, party 151 checks, newyear 171 checks, pack 50 checks, all passing, no console errors.
4. Hub address cannot be edited on the TV (default from `party.js`, or `localStorage.PARTY_URL`, or `?hub=` on a desktop). Settings only show it and re-check it.
5. The daily game uses the bundled set only, so it changes only with an app update; with 244 distinct years and 11 cards a day, repeats across days are normal.
6. In «Всё вместе» with a very long line (30+ cards) map year labels thin out — only those that fit are printed; the two neighbours are always printed.
7. Classic mode does not save an unfinished game: leaving it loses the line (the player is asked first).
8. Machine-built hub cards are less elegant than the hand-written ones and are mixed into the same halls; there is no switch to play "bundled only".
