# «Насколько ты меня знаешь» / How Well Do You Know Me — notes

Two to eight players on phones (party hub), plus an optional player on the remote. The TV asks, runs the rounds and
shows the reveal; a phone gets only its own views. `id` KnowMeWell, package `org.duntik.tvknowme`, LG
`com.duntik.lg.knowme` (service `com.duntik.lg.knowme.hub`), shell port 8823, test hub ports 8936 (en) / 8937 (ru),
perf harness 8938.

```
game.json              id, names (ru/en), version 1.0.0, descriptions, repo
src/index.html         kit skeleton
src/engine.js          pure rules (global Knowme, also a Node module): normalisation, typos, synonyms, matching
                       (exact / near / none), the question bank and its line format, the deck and the no-repeat
                       memory, the four modes (judge / apply), compatibility and verdicts, the awards
src/questions/*.js     one file per topic, both languages (12 files) + synonyms.js
src/ui.js              app state (global Km), game rules, the cosy scene, sounds, polaroids, home / how to play /
                       settings / hub address / game rules / categories
src/play.js            the room, the round machine, phone views, the owner's «accept», host and spectators, the
                       remote player, lobby / game / kick / final screens
src/main.js, lang.js (EN/RU shim), party.js (copy of ../party/party.js, 1.9.0), gfx.js (copy of ../kit/gfx.js),
                       tvkit.*, game.css, icon.svg/png
tests/                 run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, test_typing.py, common.py,
                       perf.py, screenshots.py
docs/, catalog/        README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

No content pack, nothing fetched at runtime except the hub. Without a hub the game cannot be played (every answer is
secret): Play says so and offers the hub address.

The phone side needs the phone page of 2 January 2027 (`party/phone/index.html`: the new `scale` view, used only by
the «Шкала» mode); every other view is a plain `text` / `choice` / `message` of party 1.9.0 with its addendum (no
re-render while typing, the timer counted from the first send of a view id). `party.js` and the hubs are unchanged. The
`.tpk` and the `.ipk` ship that page; an older page (a separate home hub, the cloud hub until it is updated) shows the
scale question as text without the slider, so the scale mode needs the new page.

## Matching

- `K.words(raw)`: lower case, ё → е, accents off (NFD, й kept), Latin look-alikes inside a Cyrillic word → Cyrillic,
  anything but letters and digits → a space; little words left out (`STOP`: «и в на с к по за из у о от до а но или
  мой свой это …», "a an the to of in on at for and or my your …") unless the answer is nothing but those; each word
  stemmed (Russian noun / adjective endings when 3+ letters stay, English plurals and a final e).
- `K.match(a, b)`: both empty → none. **exact** when the whole stems joined are synonyms (a phrase: «Дед Мороз» =
  «Санта»), or equal after mapping each word through the synonyms, or the same number, or one typo-distance apart
  (typos on: the same first letter, no digits, 1 edit in 4–7 letters, 2 in 8+, a swap of neighbours is one), or the
  same words in another order. **near** when a content word of 3+ letters is shared (with a typo allowed) and at
  least half the shorter answer's words are shared («пицца с ананасами» ~ «пицца»), or the forms look alike (Dice
  coefficient of letter pairs with a bonus for the same start, 60 of 100, both at least 4 letters). Otherwise none.
- A near answer never counts by itself: the one the question is about accepts it (`MEM.acc[guesser]`, a toggle on
  the owner's result view; the TV's «Accept…» dialog for a hero on the remote or without a phone). The owner may
  accept a «none» guess too (a different word for the same thing). Each accept re-judges the round (`s.rev`).
- The scale compares numbers only: exact 3, one off 2, two off 1.

## Questions

- A line: `D[flags] text [| options]` — `D` 1 light, 2 medium, 3 deep; `~` a 1–10 scale (`| lo; hi` labels the ends),
  `+` grown-ups only; options after « | » separated by «;» (2–6). `K.parse` skips malformed lines. Ask in the second
  person: the TV writes «Anna, what is your …?» (the first letter lowered after the name); the phones say «What will
  Anna answer?».
- Ids: `<topic>-<base36 hash of the lower-cased text>` — stable when lines are added or moved; the no-repeat memory
  (TV.store `seen`, per language, at most 2 400 ids) keeps ids only. `K.deck` leaves the seen ones out; when fewer
  unseen questions fit than the game needs, every fitting question comes back and the TV forgets those ids
  (`E.reset`). No question twice in one game.
- Kinds: the scale mode draws only `~` questions, every other mode only the rest. Topics not chosen = all of them, but
  the couples' set (`set: 'couple'`) only in the pair mode; the New Year set is `set: 'ny'`.
- Counts (tests/test_engine.js checks them): 478 per language, 460 without «Grown-ups only», 76 scales, 85 / 84 with
  options; 12 topics of 37–45.

## Modes as implemented

- **crowd** («Компания»): the hero is `seats[(round - 1) % n]`; `E.total` = laps × players (changes with players
  leaving / joining between questions). The hero's phone answers `me`, the others `guess`. A right guess: 2 points;
  the hero gets no points (so accepting is never in their own interest). No answer from the hero: the round is void.
  If the hero leaves during the intro or the input, the same question goes to the next seat.
- **pair** («Пара»): exactly two seats (a phone and the remote is fine). Each answers `me` (step 1) then `guess`
  (step 2) on the same phone; «Change my answers» starts both again. A right guess: 1 point. Compatibility = right
  guesses / guesses made over the game (`K.compat`, the current round included while it is revealed). The same answer
  about themselves (exact) is «same taste ♥», shown but not scored. Verdicts: 90 / 75 / 55 / 35 / 15 / 0 %.
- **who** («Кто это сказал?»): 3+ seats. Everyone answers `me`; `K.makeCards` shuffles the authors who answered (the
  order is in `E.cards`, the texts only in memory). Fewer than two cards: a void round. The guess step: each phone
  goes through the cards in order, skipping its own, choosing among the other authors; «Guess again» resets its
  picks. A right author: 2 points. The guess step's timer: max(timer, 15 s + 7 s for every card after the first).
- **scale** («Шкала»): the rotation of crowd; the hero sets `me` 1–10, the others guess; no accepting.
- **Awards** (`K.awards`, from the numbers in `E.st`): knows — the most right guesses about one player (the share as a
  tie-break); mystery — the smallest share of right guesses about a player (2+ guesses); open — the largest (not the
  mystery, above 0); sniper — the most exact numbers (scale). The pair mode shows only «knows».
- «End this game» during a reveal counts that question first.

## The round on the TV

Steps: `intro` (3.2 s: the postcard flies in, the hero's polaroid with the ribbon) → `input` (the timer; the polaroids
of the others grey until they answer, then framed gold; the pair's «about me / about you» ticks) → [`guess`, who only:
the postcards A, B, C…] → `reveal`: items flip one by one (`every` = 3600 ms / items, 420–820 ms), at `matchAt` the
matches glow (gold), near ones get ≈ (mint), accepted ones ✓ (green), hearts and sparks burst from every right card,
points pop; `doneAt` = `matchAt` + 1.5 s, then the result views go to the phones. The first «Next» skips the animation;
all answered (or none online left to answer) starts the reveal 0.7 s later; time up + 1.3 s grace too.

The field is built once per step (`fieldKey`) and brought up to date in place (classes, text); the reveal layout is
computed from the field size: crowd — the hero's card and up to 7 guess cards in a row; pair — two columns of two
cards with the compatibility heart between; who — postcards in 1–2 rows with the author's pill and the guessers'
avatars; scale — the ruler with pins stacked per value.

## Phones

- Views: `message` (intro, «Revealing…», the final), `text` (free answers; `draft` per question and slot, so a pause
  or a reload keeps what was typed), `choice` (options + «✎ My own answer», who-wrote-it picks, «Change my answer»,
  results with the owner's accept buttons and «Next»), `scale` (new).
- View ids: `in<step>-<pause count>-<edits>-<slot>-<player>` (+ `-c` / `-t`), `sc…`, `pk…-<card>-…`, one result view
  per reveal (`rs<step>-<player>`) updated in place by accepts and «Next» votes, so a tap is never lost to an update.
  The key that decides whether to send a view again includes its id, so a new id always goes out.
- Timers (party 1.9.0 addendum): a view re-sent under the same id carries the seconds from its first send to the
  TV's deadline; a view whose only change is the passing time is not sent again; a pause sends no countdown (the field
  is locked); the resume is a new id with the time left. `tests/test_typing.py` checks it with four phones whose
  clocks are off by ±30 s and ±2 s.
- «Next»: the host's press at once; with no host online, the majority of the phones online (`Party.nextNeed`).

## Privacy

- `MEM` (play.js) holds the answers of the current round: `me`, `guess`, `pick`, `acc`. It is emptied at every new
  round, at the final screen and when the room closes. `G` (saved to `localStorage` `tv.knowme.party` for a TV restart)
  holds who answered (`step.done`), the judged result (exact / near / none, points — no texts) and `E` (scores and
  counts). Announcements name the guesser, never the guess. A restart in the middle of a question starts it again
  («The question again»); a restart during a reveal counts its result and goes on.
- The hub keeps each phone's current view (as for every game) until the room closes; «To the menu» / «Close the room»
  close it (the hub drops the room and its views). The Python hub writes its state file with the rooms; rooms are
  dropped after 2 hours without a request.
- Stored on the TV after the evening: `stats` (games, rounds, right guesses, the best couple compatibility), `seen`
  (question ids), the rules, the host's player id. The frame-time record (`/perf`) has no names (tested).

## Remote player

`TV_ID = 'tv'` seated like a phone (`cfg.remote`). `taskOf(pid)` is the same task for a phone and the remote: answer
(options keys, then «✎ My own» → the keyboard with the letters hidden as dots), scale (keys 1–10, nothing shown), pick
(name keys). The pad sits at the bottom of the field; the table above it shrinks.

## Graphics and performance

kit `gfx.js`: auto starts at «low» on a TV, «high» in a desktop browser. Endless motion (the garland's twinkle, the
soft lights' drift, the beating heart, the urgent timer) only at «high», and it rests while the cards flip
(`body.km-busy`); below «high» no layered glow behind a matched card; hearts per burst 12 / 7 / 3 (high / low / min),
no sparks at «min»; flips at «min» are instant. Scenes for the frame monitor: menus, lobby, game, reveal (measured with
`Gfx.watch` over the reveal), final.

`tests/perf.py` (6× CPU throttle, no GPU, six phones over the hub's API), 2 January 2027:

| scene | low: fps / p99 ms | high: fps / p99 ms |
|---|---|---|
| home (idle) | 59.5 / 16.8 | 59.6 / 16.8 |
| lobby (6 phones) | 60.0 / 16.8 | 59.6 / 16.8 |
| answering (polaroids tick) | 57.5 / 33.3 | 57.2 / 16.8 |
| reveal: cards flip, a match | 59.7 / 16.8 | 59.4 / 16.8 |
| who: postcards / authors revealed | 58.7 / 60.0 | 59.3 / 59.8 |
| scale: the ruler | 59.7 / 16.8 | 59.4 / 16.8 |
| final (awards) | 59.7 / 16.7 | 59.4 / 16.8 |

(Before the garland rested during the flips, «high» dropped to 32 fps in the reveal.)

## Tests

`sh tests/run_all.sh`: engine (85), ES5 (21 files), UI without a hub (77 per language), the party end to end (177 per
language: four games, every mode, the host, spectators, the remote player, a TV restart, privacy checks on the DOM and
`localStorage`), typing with skewed clocks (29 per language). `KNOWME_HUB=cs` / `KNOWME_HUB=lg` run the phone tests
against the C# hub of the shell and the LG service hub. `lg/tests/games_smoke.py knowme` plays a question through the
packaged LG hub.
