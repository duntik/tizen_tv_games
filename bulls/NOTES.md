# «Быки и коровы» / Bulls and Cows — notes

1–4 players (made for two), each a phone (party hub), the TV remote or the computer. The TV shows the safes and runs
the game; a phone gets only its own views. `id` BullsCows1 (Tizen wants exactly 10 letters/digits), package
`org.duntik.tvbulls`, LG `com.duntik.lg.bulls` (service `com.duntik.lg.bulls.hub`), shell port 8825, test hub ports
8919 (en) / 8920 (ru), perf harness 8921.

```
game.json            id, names (ru/en), version 1.0.0, descriptions, repo
src/index.html       kit skeleton
src/words-ru.js      the Russian nouns of 4–6 letters (generated, 109 KB), global BullsWords.ru
src/words-en.js      the English ones (generated, 41 KB), BullsWords.en
src/engine.js        pure rules (global Bulls, also a Node module): specs of codes, bulls and cows, the checks, the
                     word lists, the space of codes (by index, no tables), the codes still possible (Cands, in slices),
                     the game (sides, locks, turns, the fair ending, the race, skips, giving up, leaving), the code of
                     the day, the computer's search (time-sliced), words for the TV
src/ui.js            app state (global Bc), settings (the game rules), statistics and the code of the day's record,
                     sounds, the scene (the vault), symbols and lamps, home / how to play / settings / hub address /
                     rules / code of the day
src/play.js          the seats, the room (optional), the flow (set → start → turns → over), the timer, the computer and
                     the hints (one requestAnimationFrame loop), phone views, host and spectators, the remote's keypad,
                     lobby / safes / kick / final screens
src/main.js, lang.js (EN/RU shim), party.js (copy of ../party/party.js, 1.9.0), gfx.js (copy of ../kit/gfx.js),
                     tvkit.*, game.css, icon.svg/png
tools/build_words.py the word lists: balda/tools/words/*.txt (4–6 letters) -> tools/words/{ru,en}.txt -> src/words-*.js;
                     tools/words/LICENSES.md — sources and licences
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, test_typing.py, common.py,
                     perf.py, screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

Nothing is fetched at runtime except the hub (and the game runs without it).

The phone side needs the phone page of 3 January 2027: the new `code` view (party/README.md). An older page (a
separate home hub, the cloud hub until it is updated) shows the view's title and text — the player can't type a code
there. `party.js` and the hubs are unchanged (hub 1.5.0 of party 1.9.0 is enough).

## Rules as implemented

- **A code** (`Bulls.spec`): `{kind, len, rep, lang, ncol}` with its alphabet. digits `0–9`, 3–6 long, `rep` false by
  default; words: the letters of the word list (Russian а–я without ё, folded into е; English a–z), 4–6 long, `rep` true
  by default (false = every letter different); colors: `'0'…'7'`, 4–6 pegs of 6–8 colours, `rep` true by default. The
  pegs (`Bulls.PEGS`) have a colour and a shape each (● ▲ ■ ◆ ★ ✚ ⬟ ♥).
- **The answer** (`Bulls.score(guess, code)`): bulls = equal positions; cows = Σ over symbols min(count in the guess,
  count in the code) − bulls.
- **The checks** (`Bulls.valid`): `len`, `sym`, `rep` (a repeated symbol when repeats are off — for the secret and for
  every guess), `dict` (a word not in the list). A guess the side made before: `again`. Reasons in words:
  `Bulls.whyText`.
- **The game** (`Bulls.newGame`): seats (who is a person), sides (who guesses: a list of seats — one, or the two of a
  team) and locks (whose code: the seats that may set it; none = the computer). A duel of n: side i cracks lock
  (i + 1) mod n; teams (4 players): sides [0, 2] and [1, 3], each cracks the other team's lock, set by either of its
  players; solo / daily: one lock set by the computer (the code of the day), every side cracks it; watch: seat 0 sets,
  the computer (seat 1) cracks it. Teammates take turns: the guesser of a side is `m[rows % m.length]`.
- **Turns** (duel): the next side that can still guess. A turn that times out is a row `{skip}`: it counts as a turn
  (for the fair ending and the limit).
- **The end:** a side can still guess unless it cracked the code, gave up, left, reached `max` guesses, or already has
  as many rows as the fewest a code was cracked in (`bestK`). The game is over when no side can guess. `fair: 'equal'`
  (default): so when the first side cracks it, the others that have had fewer turns still get theirs; everyone who
  cracked it in `bestK` shares the win (`winner: 'D'`, `best`). `fair: 'first'`: the first crack ends the game. A race
  uses the same rule (a side with more guesses than the best crack is out at once) and breaks a tie by the time from
  the start (`ct`; a pause is not counted). Nobody cracked (the limit): a draw of those who didn't give up; if only one
  didn't, it wins. Giving up in a duel of two: the other wins. A player who leaves (or is removed) ends the game: those
  who cracked in `bestK`, else the others, win.
- **The code of the day** (`Bulls.daily(date, kind, lang)`): seeded by the local date and the kind — 4 unique digits,
  a tier-1 5-letter noun of the menu language, or 4 pegs of 6 with repeats. The first result of a day counts
  (`TV.store('daily')`: per kind played, cracked, streak, best streak, a histogram 1…10+).
- **First player:** player 1; in a rematch the next one (`G.first + 1`).

## The space and the codes still possible

`Bulls.space(spec)` numbers every code: with repeats in base n; without, in a mixed radix over the symbols still free
(decoding picks the d-th unused symbol: no table, 151 200 codes of 6 unique digits need no memory); words: the word
list (minus words with a repeated letter when repeats are off) as a Uint8Array of letter indexes. `Cands` is the list
of indexes consistent with the rows so far (`null` = all), brought up to date one row at a time by `step(ms)`: it scans
the previous list (or the whole space) and keeps the codes whose answer to the row's guess is the row's answer, checking
the clock every 512 codes, so a million codes (6 digits with repeats) are filtered in slices. Each side has one, shared
by the hint on the phones and the computer.

## The computer

`Bulls.think(E, side, level, {cands, seed, now})` → `{step(ms), done, move, force()}`:

- **easy** — a random code that fits the last two answers only (it forgets the older ones), never one it tried; every
  third guess fits them all. The first guess: different symbols (or pairs for codes with repeats).
- **medium** — a random code that fits every answer.
- **hard** — every candidate guess (all codes still possible up to 320, else a sample of 320; with 3–120 left also
  160 random codes that can't be the answer) is scored by how it splits the codes still possible (all up to 900, else a
  sample of 900): the sum of the squares of the parts (the expected size left), then the largest part; a code that may
  be the answer wins a tie. The first guess of digits / colours: a fixed good pattern.
- Its secret: a random code (a tier-1 word; tier ≤ 2 for hard).
- A least time on the clock before the guess appears (easy 1.3–2.2 s, medium 1.5–2.6 s, hard 1.8–2.4 s), at most
  `Bc.AI_WALL` = 6 s (then the best so far); in a race 1.4–3 s between its guesses. One slice per frame (5 ms, 8 at
  «high»), in the same loop as the hints, feeding the frame monitor.
- Measured (`tests/test_engine.js`, 160 games each, 4 unique digits): hard 5.28 guesses on average (at worst 7), medium
  5.42, easy 6.56; hard Mastermind (4 of 6) 4.8; never an invalid code or one it tried (every kind: repeats, colours,
  Russian and English words, unique letters, 6 of 8 colours, 3 and 6 digits); a slice of 3 ms (a counted clock) is at
  most ~32 clock reads — ≤ 17 000 codes filtered or ≤ 31 candidate guesses scored.

## The game on the TV

Steps: `set` (the codes: phones, the remote one player at a time, the computer at once) → `start` (1.8 s banner with
the dial; a player may already guess, and the first turn's clock starts with the banner) → `turn` … → `over` (3.8 s:
the tumblers open) → the final screen.

Each side's safe (built once per game and graphics level, then brought up to date in place): the number in its colour,
the name, kind and wins tonight, the count of guesses, the lock line («Safe: Ben» and the tumblers: `?` until the game
is over or this safe is cracked — the winning row shows the code anyway), the rows (only the last 10 — 4 with three or
four players — are in the DOM; «+n earlier»), a status line. A new row slides in and its lamps light one by one
(`transition-delay`, one-shot; none at «min»); a row with all bulls is outlined green; a safe one symbol away glows red
(it pulses twice at «high» only). The centre: the status (who guesses, the last answer, the fair rule's last turn, the
hint count for a remote player), the timer, the remote's keypad or the vault dial (it turns a little with each answer:
one transform transition at «high», a jump below — turning it at «low» cost frames), the buttons.

**The remote:** when a remote seat sets its code or may guess, the keypad is in the centre: the slots, the keys (digits
12345 / 67890, the letters of the list in rows of 11 (Russian) or 9, the pegs), ⌫, Random (setting) and Send / Set. The
number keys type digits (1–n pick colours). A refusal is written under the slots (too short, a repeat, not a word —
the TV's reason). While a remote player sets a code the title says «everyone else, look away!» and the safes dim. The
keypad is built again only for a new seat or a new guess (not when the banner goes). Magic Remote: a click on a key.

No secret is ever drawn on the TV before the end: codes are in `G.E` (memory and localStorage) and in each setter's
own phone view only.

## Phones

- `code` view (party/README.md): `mode` set / guess / show, `kind` digits / letters / colors, `len`, `alpha`, `rep`,
  `colors` / `marks` (the pegs), `rows` (the side's guesses; `who` for teams), `mine` (the player's own code and the
  last 6 guesses at it), `pad` (the notepad's key: game + TV session + side, so it lasts the game and a reload), `left`
  (the hint), `open` (at the end: the code cracked), `flash` (the TV's reason for a refusal), `fill` (the TV's random
  code for «Random»), `labels`, `button`, `actions`, `warn` (the secret strip when setting).
- Events (`repeat: true`): `s:<code>` (set), `rand`, `unset` (change the code while the others set), `g:<code>`
  (guess), `give` → `give-yes` / `give-no`.
- The phone checks first (length, a repeat, a guess made before) and says why with nothing sent; the TV's refusal (not
  a word) comes back as the same view with a new `flash` (same id, same countdown), the typed code kept. While a finger
  is down on a key or a button of the view, an update waits until it lifts (+ 350 ms, for the click); the typed code and
  the cursor live on the phone per view id (tested: a key held while the other player's guess lands, taps in between
  updates, the notepad across views and a reload).
- View ids: the set view one a game and phone; the turn view `t<game>-<all rows>-<tk>-<pid>` in a duel,
  `t<game>-r<side>-<its rows>-<tk>-<pid>` in a race (tk counts resumes after a pause); the waiting view one a game.
  `timer.seconds` of a view id is always the seconds of its first send (party 1.9: the hub counts from the first send);
  a view whose only change is the time is not sent again (tested with phone clocks off by ±30 s: the phones' countdowns
  keep to the TV's within 1.2 s, a guess in the last second counts). In a race the score pill is the player's own count,
  so the others' guesses don't send a new view.
- Lobby: phones take the phone seats in join order; a phone without a seat watches. Spectators: six reactions (one every
  2 s per phone, at most 8 on screen). Host (`room.hostRole`, lobby only): mode, code, length, timer, Start (a host who
  watches: «I want to play»).
- The activity window of the shell / LG wrapper (10 minutes after the last phone action or remote key) needs nothing
  from the game; computer against computer makes no activity.

## Visual identity

A vault room: a brushed-steel wall with rivets under a lamp (static gradients); in the menus a big round vault door
with a brass dial (SVG, drawn once). The safes: dark steel plates with rivets; the tumblers brass; the symbols dark
dial plates with cream digits or glossy pegs; bulls amber lamps, cows teal rings. Player colours: orange, blue,
yellow, lilac. Sounds are synthesised: a dial click for a key, a relay for a guess, one note per bull and a softer one
per cow as the lamps light, a low tension chord when a code is one symbol away, the heavy door and a chord for a crack,
ticks for the last 5 s.

## Performance

Built for weak TVs from the start: one static background, the safes built once and brought up to date row by row,
transforms / opacity / one-shot transitions only, no endless animation at any level, the hints and the computer in
slices.

`tests/perf.py` (headless Chromium, CPU throttled 6 ×, no GPU; two phones over the hub's API). Each cell: fps · p99
frame (ms) · long tasks · layers / MP · main-thread CPU (ms per s, throttled):

| scene | low (TV default) | high | min |
|---|---|---|---|
| start-up (home) | 59.3 · 17 · 0 · 9 / 4.57 · 74 | 59.5 · 17 · 0 · 9 / 4.57 · 88 | 59.4 · 17 · 0 · 9 / 4.57 · 59 |
| home (idle) | 59.6 · 17 · 0 · 9 / 4.57 · 65 | 59.4 · 17 · 0 · 9 / 4.57 · 60 | 59.3 · 17 · 0 · 9 / 4.57 · 53 |
| lobby (2 phones) | 59.6 · 17 · 0 · 13 / 4.55 · 68 | 59.4 · 17 · 0 · 13 / 4.55 · 73 | 59.8 · 17 · 0 · 13 / 4.55 · 53 |
| the safes idle (early) | 59.5 · 17 · 0 · 4 / 4.17 · 74 | 59.5 · 17 · 0 · 4 / 4.17 · 81 | 59.8 · 17 · 0 · 4 / 4.17 · 60 |
| a guess answered (the row, its lamps) | 58.9 · 17 · 0 · 4 / 4.17 · 153 | 58.8 · 17 · 0 · 4 / 4.17 · 176 | 59.5 · 17 · 0 · 4 / 4.17 · 95 |
| guesses (one every 1.2 s) | 56.3 · 17 · 0 · 4 / 4.17 · 225 | 54.6 · 50 · 0 · 6 / 6.44 · 235 | 57.2 · 33 · 0 · 4 / 4.17 · 142 |
| the safes idle (late, 15 guesses) | 59.6 · 17 · 0 · 4 / 4.17 · 76 | 59.6 · 17 · 0 · 4 / 4.17 · 77 | 59.6 · 17 · 0 · 4 / 4.17 · 47 |
| the remote's keypad (a key every 0.25 s) | 59.8 · 17 · 0 · 17 / 6.33 · 242 | 58.4 · 17 · 0 · 17 / 6.33 · 267 | 59.3 · 17 · 0 · 17 / 6.33 · 219 |
| hard computer thinking (4 digits) | 59.6 · 17 · 0 · 17 / 6.33 · 180 | 57.8 · 17 · 0 · 17 / 6.33 · 181 | 59.1 · 17 · 0 · 17 / 6.33 · 185 |
| hard computer + hints (6 digits, 10⁶ codes) | 59.3 · 17 · 0 · 17 / 6.33 · 429 | 59.4 · 17 · 0 · 17 / 6.33 · 607 | 59.6 · 17 · 0 · 17 / 6.33 · 413 |
| the final screen | 59.5 · 17 · 0 · 7 / 5.26 · 73 | 59.8 · 17 · 0 · 7 / 5.26 · 51 | 59.4 · 17 · 0 · 7 / 5.26 · 69 |

The machine is shared with other jobs, so single runs are noisy. Reading the TV: the game posts its record to its own
hub about every 45 s — `curl http://<TV IP>:8825/perf` (`?game=bulls`). The fps overlay: 0 0 0 on the remote.

## Not verified / known issues

- Nothing was run on a real TV or real phones; all checks are Playwright (Chromium) with the Python hub, the C# hub
  of the shell and the LG service hub on localhost, and the LG smoke test with the Luna shim. Frame times are from
  headless Chromium only.
- The word lists are Balda's, filtered by rules and read in samples; a few bookish words are in the higher tiers (the
  computer may guess them; it only sets tier-1 words).
- The cloud hub serves its own copy of the phone page: until it is updated, phones through it can't type codes.
- The hard computer samples when more than 320 / 900 codes are left, so it is not the optimal strategy (Koyama & Lai's
  5.213 for 4 unique digits); it is within 0.1 guess of it.
- Teams: both players of a team see the team's code (they are on the same side); whoever presses «Set» first sets it.
