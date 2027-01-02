# «Балда» / Balda — notes

2–4 players (made for two), each a phone (party hub), the TV remote or the computer. The TV shows the board and runs
the game; a phone gets only its own views. `id` BaldaWords (Tizen wants exactly 10 letters/digits), package
`org.duntik.tvbalda`, LG `com.duntik.lg.balda` (service `com.duntik.lg.balda.hub`), shell port 8824, test hub ports
8916 (en) / 8917 (ru), perf harness 8918.

```
game.json            id, names (ru/en), version 1.0.0, descriptions, repo
src/index.html       kit skeleton
src/words-ru.js      the Russian dictionary (generated, 485 KB), global BaldaWords.ru
src/words-en.js      the English dictionary (generated, 141 KB), BaldaWords.en
src/engine.js        pure rules (global Balda, also a Node module): the dictionaries as tries in typed arrays (built
                     in slices), the board, the check of a move with its reason, play / pass / quit / undo (a replay),
                     the phone grid, the computer's search (time-sliced), reasons in words
src/ui.js            app state (global Bd), settings (the game rules), the dictionaries built at start-up, accepted
                     words (TV.store 'custom'), sounds, the scene, home / how to play / settings / hub address / rules
src/play.js          the seats, the room (optional), the move machine, the vote, undo, hints, the timer, the
                     computer's slices, phone views, host and spectators, lobby / board / kick / final screens
src/main.js, lang.js (EN/RU shim), party.js (copy of ../party/party.js, 1.9.0), gfx.js (copy of ../kit/gfx.js),
                     tvkit.*, game.css, icon.svg/png
tools/build_words.py the dictionaries: sources -> tools/words/{ru,en}.txt -> src/words-*.js (`--js-only` after editing
                     the .txt by hand); tools/words/LICENSES.md — sources, versions, licences
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, common.py, perf.py,
                     screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

Nothing is fetched at runtime except the hub (and the game runs without it).

The phone side needs the phone page of 2 January 2027 (evening): the `grid` view's skin `balda` (party/README.md). An
older page (a separate home hub, the cloud hub until it is updated) shows the view's title and text over a plain board
— the player can't make a word there. `party.js` and the hubs are unchanged (hub 1.5.0 of party 1.9.0 is enough).

## Rules as implemented

- **Cells** row by row, 0 top left; `E.cells` has one character per cell: `.` empty or the letter (folded: lower case,
  ё → е). The starting word (`n` letters) fills row `floor(n / 2)`.
- **A move** (`Balda.check`, then `Balda.play`): a new letter in an empty cell with a letter above, below, left or
  right; a path of ≥ 2 cells, each a neighbour of the one before (no diagonals), no cell twice, no empty cell but the
  new one, through the new cell. The word read along the path must be in the dictionary (or accepted by a vote:
  `{custom: true}`), not played before in this game (`E.used`), not the starting word. The reasons: `far`, `cell`,
  `letter`, `short`, `gap`, `twice`, `empty`, `nonew`, `start`, `used`, `unknown` (`Balda.whyText`). Points = length.
- **The end:** the board full (no free cell next to a letter) or `passes ≥ 2 × players` in a row (a timeout is a
  pass). The highest score wins; equal top scores are a draw of those players (`E.best`). A player who leaves (or is
  removed) mid-game ends it: the best of the others win (`Balda.quit`).
- **Undo** replays the game without the last k moves (`Balda.undo`), so it is exactly the game that never had them;
  k = back to the asker's last word (`Balda.undoCount`). Accepted words replay as accepted.
- **First player:** player 1; in a rematch the next one (`G.first + 1`).

## Dictionaries

`tools/build_words.py --src /tmp/fl-src --wordnet …/wordnet-db --scowl …/wordlist-english` (the copies «5 букв» used,
plus `npm pack wordnet-db`). Sources and licences in `tools/words/LICENSES.md`.

- **Russian, 48 368** (tiers 3 000 / 6 000 / 16 246 / 23 122): Harrix/Russian-Nouns, minus words pymorphy3 (OpenCorpora)
  knows only as something other than a noun, words whose every noun reading is a name / place / organisation, plural-
  only words; minus an obscene/rude/grim blocklist (regular expressions on roots and whole words, with the innocent
  look-alikes kept — команда, колебание, икебана, мандарин). «Clean» words (their likeliest reading is this noun in the
  nominative singular, not slang or archaic; two-letter ones only from a short list) are ranked by commonness: the
  subtitles' count of the word itself (at most 4 × the rest) plus the counts of its other case forms whose likeliest
  reading is this noun — this keeps homographs low (знать, стать, перед, весь) and names spelt like nouns.
- **English, 24 355** (4 476 / 8 058 / 7 682 / 4 139): WordNet noun lemmas in lower case (no names) that are in SCOWL
  (levels ≤ 60), minus plurals of other nouns, most two-letter words and a rude blocklist; the SCOWL level is the tier.
  Adverbs, adjectives and -ing words are not starting words.
- The computer plays only tiers ≤ 1 (easy), ≤ 2 (medium), ≤ 3 (hard); players may use every word. Starting words: tier
  1, 5–7 letters. Read by eye: the top of each tier and random samples; not read word by word — expect some bookish
  words in tier 3 and a few odd ones in tier 1 (an English «ail», a Russian «хон»).
- **On the TV** a dictionary is a trie in typed arrays (node letter, first child, next sibling, tier): 189 955 nodes
  for Russian (~2 MB), 86 620 for English. The .js keeps the words front-coded (a capital letter for the shared prefix,
  the letters, the tier digit), so the trie is built in one pass without lookups, in slices of 5 ms (8 at «high») from
  start-up, the menu language first; a game waits for it («Getting the dictionary ready…», normally never seen).
  Desktop: 25 ms for Russian in one go.
- **Accepted words** (a vote said yes): `TV.store('custom')[lang]`, at most 500, kept apart from the trie (an object),
  shown and forgotten in Settings → Accepted words. The computer never plays them.

## The computer

One search finds every move: from each cell a walk through the trie over neighbouring cells, where one free cell on
the way (next to a letter, which any free cell in a path of ≥ 2 letters is) may take any letter — that one is the new
letter. The walk is an explicit stack (cells, trie nodes, the next neighbour, the next letter tried in the free cell),
so it runs in slices (`th.step(ms)`, 5 ms below «high», 8 at «high», one per `requestAnimationFrame`, feeding the frame
monitor) and is exhaustive.

- **easy** — tier-1 words of 2–4 letters, 3-letter ones 60 % of the time, a random one.
- **medium** — tiers 1–2, at most 70 % of the longest length found (at least 3), one of the two longest lengths left,
  at random.
- **hard** — tiers 1–3, the longest; among equals the new letter that opens the fewest new free cells for the next
  player, then at random.
- **hint** — like medium, for the player whose turn it is (phones and the remote), shown dashed on the board and in
  words.
- A least time on the clock before the word appears (easy 1.1–1.8 s, medium 1.3–2.2 s, hard 1.5 s) and at most
  `Bd.AI_WALL` = 6 s (then the best so far). No word: the computer passes.
- Measured (`tests/test_engine.js`): never an illegal move (12 games, every level, plus 3 hard players on 6 × 6 in
  English); each level keeps to its tiers; average word length easy 3.1 / medium 3.5 / hard 5.5; hard beats medium 8
  of 8, medium beats easy 8 of 8; hard's move is the longest there is (checked against the full list); a slice of 3 ms
  (counted clock) is at most ~1 600 trie steps; a whole 7 × 7 search takes well under 10 ms here (a TV: expect ≤ 100 ms
  spread over frames).

## The game on the TV

Steps: `start` (1.8 s banner: the starting word as tiles, «First to move: …»; a player may already move) → `turn` →
a word / a pass → `turn` … → `over` (2.8 s) → the final screen.

The board (700 × 700 in a 740 walnut frame; cells 700 / n) is built once per game and graphics level, then updated in
place (`syncBoard`): a cell's class and its tile only when its letter, the cursor, the path, the hint or the ghost
changed. A letter put down drops in (420 ms, one-shot, only when seen live; none at «min»). The path of the last word
is one SVG polyline in the player's colour, drawn in with `stroke-dashoffset` (not at «min»), shown 3.2 s with the word
and its points over the board (a pop of 320 ms, then it stays until its class goes); «Replay» shows them again. Each
player's letters carry a dot of their colour; the starting word's tiles are darker; the last new letter is ringed.

Beside the board: each player's plate (number in their colour, name, kind, wins tonight, points) with their words,
newest first (7 lines for two players, 3 for more; accepted words ticked), the status (who moves, what to do, the word
being traced on the remote, the hint, refusals), the timer, the buttons.

The remote (a remote player's turn): the board is a focusable (`data-id="board"`); arrows move a frame one square
(Right / Down off the edge go to the buttons, Left from the buttons comes back). Stage «cell»: the free squares next
to a letter are lit; OK on one opens the letter picker (a dialog with the alphabet as keys); stage «trace»: OK adds the
square under the frame to the word (it must be next to the last one; OK on the last one takes it back; before the
first letter an OK on another free square moves the new letter there). Buttons: Done (the checks in the order the
player thinks: missing the new letter, too short, then the TV's dictionary check), Reset (the word, then the letter),
Another letter, Ask (a word the dictionary refused), Hint, Pass (asks first), Undo, Replay, +30 s, Menu. A click of
the Magic Remote on a square does what OK does there.

The vote: `G.vote = {p, c, l, path, w, need, yes, no}` — `need` the other players on phones who are online; the TV's
buttons (It counts / It doesn't) are shown when a remote player is among the others or nobody else can vote, and
decide at once. Otherwise yes needs more yes than no among the phones (a tie is no), when all have answered, or after
45 s with the answers so far. The move timer waits during a vote (the seconds left are kept; the phone gets a new view
id with them afterwards).

Undo: a player asks to take back their last word (and anything after it); every other human player must agree — on
their phone, or with the TV's «Agree to undo» for the players on the remote. Against the computer alone, or when all
the others are on the same remote, it is at once. A move, a vote or the game moving on drops the request.

## Phones

- `grid` view, `skin: 'balda'` (party/README.md): `cells` from `Balda.grid` (letters, `.` a free square next to a
  letter, `*` another free square), `alpha`, `start` (the row), `me` (the colour), `last` (the last word's path, ringed),
  `hint`, `flash` (the TV's reason for the last refusal), `labels` (the texts, in the game's language).
- The turn view (`mode: 'word'`): the player's square, letter and path are kept on the phone (per view id) across
  updates of the same view; `w:<c>:<l>:<i.j…>` is sent; a refusal comes back as the same view with a new `flash`
  (same id, same countdown), so the player changes the word. The phone checks the path itself first (far, a letter
  before the new one, a jump, a square twice, an empty square, missing the new letter, too short) and says why with
  nothing sent. While a finger slides over the board, or is down on a key / button, an update waits until it lifts
  (and 350 ms more after a key, for its click); the board element stays, the slide goes on (tested). The keyboard
  scrolls into view when it opens.
- View ids: the turn view `t<game>-<moves>-<undos>-<tk>-<player>` (tk counts resumes after a pause or a vote), the
  waiting view one id a game, the vote `v<game>-<vote>-<player>`. Sent with `repeat: true`. The countdown:
  `timer.seconds` of a view id is always the seconds of its first send (party 1.9: the hub counts from the first send);
  a view whose only change is the time is not sent again (tested: a refusal re-sent 2 s later keeps the first 60 s).
- Actions under the board (at most 3): an undo request or answer; or «Yes, pass» / «No»; or Ask (a refused word),
  Hint, Pass, Undo.
- Lobby: phones take the phone seats in join order; a phone without a seat watches. Spectators: six reactions (one every
  2 s per phone, at most 8 on screen). Host (`room.hostRole`, lobby only): board, dictionary, timer, vote, Start (a
  host who watches: board, timer, vote, «I want to play», Start).
- The activity window of the shell / LG wrapper (10 minutes after the last phone action or remote key) needs nothing
  from the game; computer against computer makes no activity.

## Visual identity

A dark oak table under a lamp (static gradients); in the menus a corner of a board with СЛОН / LOT traced. The board:
green baize (a radial gradient) in a walnut frame, recessed slots, maple tiles (gradients with a faint grain, a bevel,
a shadow), walnut tiles for the starting word. Player colours: red, blue, yellow, purple. Sounds are synthesised: a
wooden click for a letter, a rising run for a word (longer for a longer word), a buzz for a refusal, a knock for a new
turn, two notes for a vote, a chord for the winner, ticks for the last 5 s.

## Performance

Built for weak TVs from the start: one static background, the board built once and updated cell by cell, transforms /
opacity only, no endless animation at any level, the dictionary and the computer in slices.

`tests/perf.py` (headless Chromium, CPU throttled 6 ×, no GPU; two phones over the hub's API). Each cell: fps · p99
frame (ms) · long tasks · layers / MP · main-thread CPU (ms per s, throttled):

| scene | low (TV default) | high | min |
|---|---|---|---|
| start-up (Russian dictionary building) | 58 · 17 · 0 · 7 / 4.5 · 59 | | |
| home (idle) | 60 · 17 · 0 · 7 / 4.5 · 51 | 59 · 17 · 0 · 7 / 4.5 · 42 | 59 · 17 · 0 · 7 / 4.5 · 58 |
| lobby (2 phones) | 60 · 17 · 0 · 12 / 4.5 · 48 | 60 · 17 · 0 · 12 / 4.5 · 48 | 60 · 17 · 0 · 12 / 4.5 · 53 |
| board idle (early) | 60 · 17 · 0 · 4 / 4.2 · 53 | 59 · 17 · 0 · 4 / 4.2 · 57 | 59 · 17 · 0 · 4 / 4.2 · 46 |
| a word played (tile, line, word) | 59 · 17 · 0 · 12 / 5.1 · 206 | 59 · 17 · 0 · 12 / 5.2 · 188 | 59 · 17 · 0 · 6 / 4.2 · 97 |
| words (one every 1.2 s) | 58 · 17 · 0 · 13 / 5.3 · 202 | 58 · 17 · 0 · 10 / 5.0 · 180 | 58 · 17 · 0 · 6 / 4.2 · 100 |
| board idle (late, 13 moves) | 60 · 17 · 0 · 5 / 4.2 · 54 | 60 · 17 · 0 · 5 / 4.2 · 58 | 60 · 17 · 0 · 5 / 4.2 · 55 |
| the remote's cursor (a key every 0.25 s) | 59 · 17 · 0 · 8 / 6.3 · 111 | 59 · 17 · 0 · 8 / 6.3 · 160 | 59 · 17 · 0 · 8 / 6.3 · 123 |
| hard computer thinking (7 × 7) | 58 · 17 · 0 · 17 / 7.2 · 189 | 59 · 17 · 0 · 14 / 6.9 · 219 | 60 · 17 · 0 · 11 / 6.4 · 111 |

The machine is shared with other jobs, so single runs are noisy. Reading the TV: the game posts its record to its own
hub about every 45 s — `curl http://<TV IP>:8824/perf` (`?game=balda`). The fps overlay: 0 0 0 on the remote.

## Not verified / known issues

- Nothing was run on a real TV or real phones; all checks are Playwright (Chromium) with the Python hub, the C# hub
  of the shell and the LG service hub on localhost, and the LG smoke test with the Luna shim. Frame times are from
  headless Chromium only. On a real TV the start-up build of the Russian trie is expected to take a fraction of a
  second spread over frames.
- The dictionaries were filtered by rules and read in samples, not word by word (see above); accepted words fill the
  gaps a family finds.
- The cloud hub serves its own copy of the phone page: until it is updated, phones through it can't make words.
- No «ends when nobody can move» detection beyond the passes: if no word exists at all, the players pass twice each.
- The English list uses WordNet's idea of a noun: some words are nouns only rarely (“ail”, “outside”).
