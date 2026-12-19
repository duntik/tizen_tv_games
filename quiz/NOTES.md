# «Квиз» (PartyQuiz) — notes

Party quiz for a Samsung TV: the TV is the stage, phones are the buttons (party hub), plus remote-only modes.
Nothing here has been run on a real TV; everything below was verified in desktop Chromium via Playwright.

## Files

```
game.json                  PartyQuiz / Квиз / 0.1.0
src/index.html             entry
src/core.js                settings, question pool, picking without repeats, scoring, round plan
src/ui.js                  home, how to play, settings, hub address, categories, final (podium / result)
src/phones.js              phone mode: room, lobby, the show (all round types), scoreboard
src/hotseat.js             remote-only: hot-seat for 1–4 players/teams and the daily ten
src/main.js                start-up
src/questions.js           GENERATED bundled set (do not edit) — tools/build_questions.py
src/party.js               copy of party/party.js (hub library, embeds qrcode-generator, MIT)
src/tvkit.css, tvkit.js    copies made by kit/build.py --dev
tools/questions_src.py     the hand-written questions (edit here), tools/build_questions.py checks + writes questions.js
packs/quiz_questions.py    hub content pack: questions from Wikidata by templates
tests/                     test_remote.py, test_party.py, test_many.py, test_pack.py, fake_wikidata.py, common.py
shots/                     screenshots of every screen and state (TV: NN-*.png, phones: pNN-*.png)
dist/PartyQuiz.wgt         build
```

## Data

One JSON shape for both sources, **version 1**:

```
{"version": 1, "items": [
  {"id", "type": "choice", "text", "options": [4 strings], "correct": 0..3, "category", "difficulty": 1..3, "explanation"?},
  {"id", "type": "number", "text", "answer", "min", "max", "unit", "category", "difficulty", "explanation"?}
]}
```
Categories: `history geo science film music lit sport tech food animals misc`. The game re-checks every item it
loads (`sane()` in core.js) and silently drops malformed ones, so a broken pack cannot break a round.

1. **Bundled set** — 278 original questions written for this game (244 choice + 34 number), 21–23 choice
   questions in each of the 11 categories; difficulty 1/2/3 = 99/121/24. Not copied from any quiz database.
   No licence attached: it is the project's own text.
2. **Pack `quiz_questions`** (`packs/quiz_questions.py`, TTL 14 days) — 7 SPARQL queries → 8 templates:
   capital of a state, author of a literary work, director of a film, year of a film (number question),
   chemical symbol, composer of an opera, painter of a painting, country of a UNESCO World Heritage site.
   Wrong options are answers of the same template, preferring the same continent (capitals) or the closest
   years of birth (authors, composers, painters). Source: Wikidata (CC0). Options are seeded by the item id, so a
   rebuild gives the same question.
   - `build()` rejects: an item with more than one value (two capitals, two authors, two directors, two
     countries), a missing / non-Cyrillic Russian label, a bare Q-id, titles longer than 60 characters, a title
     that contains the answer («Автопортрет Ван Гога»), two items with the same title (films: same title AND
     year). One failing query only removes its template (previous questions of that template are kept if a
     previous build exists); fewer than 150 questions in total fails the build.
   - `validate()` rejects: wrong version, duplicate ids, not exactly 4 distinct non-empty options, a bad correct
     index, options without a Russian label or longer than 40 characters, Q-ids in the text, an unknown
     category/difficulty, a number outside its range, and **the same question text with different answers**.
     `MAX_PROBLEMS = 0`.
   - **The real SPARQL has NOT been executed.** `query.wikidata.org` is blocked on the development machine
     (HTTP 403 from the proxy). The builder, `validate()` and the hub's own `--build-pack` CLI were exercised
     against a local fake endpoint with canned rows (`tests/fake_wikidata.py`, `tests/test_pack.py`). Things most
     likely to need attention on the first real run: query time-outs for films (`wdt:P31 wd:Q11424` joined with
     `wikibase:sitelinks`), the sitelink thresholds (45/60/25/30/55) giving too few or too many rows, and the
     class ids (Q7725634 literary work, Q8261 novel, Q25379 play, Q1344 opera, Q3305213 painting, Q9259 World
     Heritage Site, Q11344 chemical element). Run once on the server and read the summary:
     `python3 server.py --packs-dir <folder with quiz_questions.py> --build-pack quiz_questions --out /tmp/q.json`
   - `QUIZ_PACK_MIN_ITEMS` (environment variable) lowers the 150 minimum — a test hook only.

How the game mixes them: bundled questions are always in the pool; pack questions (fresh from the hub or the
TV's cached copy) are added. While both kinds have unseen questions, at most ~40% of a game comes from the pack,
so hand-written questions set the tone. «Вопросы дня» uses the bundled set only (so every TV gets the same ten).

**No repeats**: every asked question id is stored in `TV.store` (`seen`). Unseen questions are always taken first;
only when a filter is exhausted are its marks cleared and the circle starts again. A filter that is too narrow is
widened (difficulty first, then categories) instead of repeating inside a game.

### Questions I was least sure of (all believed correct; listed for a second pair of eyes)

- n04 height of Everest = 8849 m (2020 survey: 8848.86; many sources still say 8848 — "closest wins" tolerates it).
- t16 Gagarin's ship «Восток-1» (officially just «Восток»; the wrong options are other programmes, so no ambiguity).
- f09 «Я вернусь» first said in «Терминатор» (1984) — the wrong options are later Schwarzenegger films.
- f06 «Москва слезам не верит», Oscar "in 1981" = the ceremony year (the award is for 1980).
- m08 saxophone = woodwind (by sound production; the body is brass — explained after the reveal).
- g22 Sargasso Sea "has no shores" — standard school fact, wording is figurative.
- a15 largest cat = tiger (true for species; hybrids such as ligers are not species).
- e02 Italy as the homeland of pizza, e19 Greece as the homeland of feta, m20 Jamaica/reggae — conventional answers.
- p12 Yashin's Ballon d'Or in 1963 — asked by year on purpose (not "the only goalkeeper", which could change).
- n26 Hundred Years' War = 116 years (1337–1453).
- x01 seven colours of the rainbow — "принято различать" (a convention, phrased as such).
- h07 Magellan: phrased as "the expedition of" because he died on the way.
- f20 Pandora is a moon, so the question says "спутник планеты-гиганта".
Deliberately avoided: capitals that were renamed recently, "the first/only/largest" claims that are disputed or
change (tallest building, best-selling album, origin of tango/croissant), anything political.

## Design decisions worth knowing

- **Team score = average of the members' points for each question** (a member who does not answer counts as 0),
  not the sum: teams are rarely equal (5 people → 3 vs 2, late joiners), and a sum would simply reward the bigger
  team. Exception: in «Кто быстрее» only one person can answer, so those points go to the team as they are.
  Individual scores are still tracked ("лучший игрок").
- Scoring: correct 100 + up to 50 for speed (hub's `ms`, in steps of 5) + streak bonus 10 per answer in a row
  beyond the first, max 50. «Ближе всех»: 150/100/50 by distance (equal distance = equal prize), +50 exact.
  «Кто быстрее»: +150, wrong −50 (never below 0) and the others may buzz again. «Ставка»: ±50/150/300, a loss
  never goes below 0 (so the last player can go all-in for free — intended comeback mechanic).
- Round plan: every third question from the 3rd is special, alternating «Ближе всех» / «Кто быстрее»; the last
  question is «Ставка» (8: c c N c c B c S; 12: …N…B…N… S; 18: N B N B N … S). Can be switched off in settings.
- In «Кто быстрее» the host does not judge right/wrong: they pick, with the remote, the option the player said
  aloud (or «Нет ответа»), and the game decides.
- With more than 10 players the answer strip shows one light per player instead of names; name chips are never
  squeezed (extra chips fold into «+N»).
- Late joiners get «Игра уже идёт» and play from the next question. A player who taps «Выйти» stays in the table
  (greyed) during a game and disappears in the lobby. Kicking is available in the lobby only.
- Resume: the whole game state (plan with the prepared questions, index, scores, teams) is in `TV.store` `party`
  and is saved when a question starts and when it is scored. After a TV restart the home tile says «Продолжить
  игру…», the lobby re-attaches to the same room and continues **from the question that was interrupted**
  (that question is asked again from the start).

## What was verified (desktop Chromium, Playwright, TV page driven by keyboard only)

- `tests/test_remote.py` — 200 checks, no hub: every screen, focus-graph walk on every screen with focusables,
  hub-unavailable state, hub address editor, hot-seat for two teams (8 questions), solo win/record/reload, solo
  loss with a real time-out, Back/abandon flows, daily determinism across two browser contexts, daily record,
  no-repeat picking over the whole pool, long texts, only-hub network traffic, `.wgt` contents, ES5 check.
- `tests/test_party.py` — 286 checks, local hub on 127.0.0.1:8805, TV + 4 emulated iPhones: QR decodes (jsQR) to
  the join URL, join, kick with the remote, a full 8-question game through all four round types, phone reload
  mid-question, late joiner, time-out, scoring, podium, «Ещё игра», teams (phone picker + host move), TV reload
  and resume, pause menu, leaving, closing the room, hub killed and restarted with a room open, pack loaded from
  the hub.
- `tests/test_many.py` — 36 checks, 14 simulated phones with long names, 4 teams, scoreboard movement, final.
- `tests/test_pack.py` — 45 checks (see above).
- Layout assertions on every screenshot: nothing outside the stage, no text under 28px, content not running into
  the key hints. All screenshots in `shots/` were looked at.

## Not verified / known issues (most important first)

1. Never run on the TV: remote key codes, WebAudio, CSS (`clip-path` beams, `background-clip: text` on the
   wordmark, CSS grid) and performance are assumptions about Tizen 10's Chromium. If `background-clip: text` is
   missing the wordmark falls back to plain white text.
2. The Wikidata queries are unexecuted (above).
3. The pause menu cannot freeze a running answer countdown: phone timers are counted by the hub and cannot be
   paused, so the dialog only holds the show *between* phases.
4. After a TV restart the interrupted question is asked again (players have seen it; no points were given).
5. Ties are ordered by join order; the podium shows 1-2-3 even for equal scores.
6. The time measured for the speed bonus in hot-seat does not subtract time spent in the «Прервать игру?» dialog.
7. The hub address editor accepts only `IPv4[:port]` (no host names) — enough for a home LAN.
8. In «Кто быстрее» hint «1–4» maps to tiles labelled A–D.
9. `tests/` needs `npm install` in `tests/` once (jsqr + pngjs, MIT/MIT, dev-only, not shipped) for the QR check.
10. When the hub is absent Chromium logs the refused probe (`/health`, `/packs/quiz_questions.json`) as console
    errors; these two requests are the only network traffic and are unavoidable with `Party.available`/`Party.pack`.

## Licences

- Own code and questions: the project's.
- `src/party.js`: copied unmodified from `party/party.js`; embeds qrcode-generator 2.0.4 © Kazuhiko Arase, MIT
  (header kept in the file).
- Wikidata content served by the pack: CC0.
- Dev-only test dependencies (not in the `.wgt`): jsqr (Apache-2.0), pngjs (MIT).
