# «Крестики-нолики Ultimate» / Ultimate Tic-Tac-Toe — notes

Two sides, X and O; each is a phone (party hub), the TV remote or the computer. The TV shows the board and runs the
game; a phone gets only its own views. `id` UltimateTT, package `org.duntik.tvultimate`, LG `com.duntik.lg.ultimate`
(service `com.duntik.lg.ultimate.hub`), shell port 8822, test hub ports 8988 (en) / 8989 (ru), perf harness 8984.

```
game.json            id, names (ru/en), version 1.1.0, descriptions, repo
src/index.html       kit skeleton
src/engine.js        pure rules (global Ttt, also a Node module): cells and boards, legal moves (the sent-to rule, the
                     free move, the option), a move (small board won / drawn, the match won / drawn), replay, undo,
                     the phone grid, the hint's map (destMap), the fast simulation and the three computer players
src/art.js           the pictures as SVG (global UtArt, also a Node module): crosses and noughts in three hand-drawn
                     variants each, the big marks, the pencil ring, the big board's marker lines, a small board's
                     pencil lines, the title picture
src/ui.js            app state (global Ut), game rules and sides (settings), the pictures as classes of one style
                     sheet, sounds, the desk scene, home / how to play / settings / hub address / game rules
src/play.js          the sides, the room (optional), the move machine, undo, the timer, the computer's slices, phone
                     views, host and spectators, lobby / board / kick / final screens
src/main.js, lang.js (EN/RU shim), party.js (copy of ../party/party.js, 1.9.0), gfx.js (copy of ../kit/gfx.js),
                     tvkit.*, game.css, icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, common.py, perf.py,
                     screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

No content pack, nothing fetched at runtime except the hub (and the game runs without it).

The phone side needs the phone page of 2 January 2027 (`party/phone/index.html`: the `grid` view's skin `ttt`, below);
`party.js` and the hubs are unchanged (hub 1.5.0 of party 1.9.0 is enough). The `.tpk` and the `.ipk` ship that page.
A hub with an older page (a separate home hub, the cloud hub until it is updated) draws the same cells as a plain
9 × 9 board — the marks as hits and misses, the cells that may be played as water — which still plays, but without
the groups, the marks, the highlighter and the undo buttons on the player whose turn it is; classic (size 3) needs
the new page.

## Rules as implemented

- **Cells.** `g = board × 9 + position`, boards and positions row by row (0 top left). The TV and the phones draw
  row by row on the 9 × 9 grid: `Ttt.rc(g)` / `Ttt.g(i)`. Classic: one board, `g` = position.
- **The first move** (X, or O in a rematch) may go anywhere. After a move at position `p` the other player must play
  in board `p` — unless board `p` is closed (won or full): then in any open board (**free move**), all of them lit.
- **A small board** is won by three in a row inside it (the line kept for the TV); filled without a line it is drawn
  (`-`) and closed. Its owner never changes.
- **The option «Won boards stay playable»** (`open`, off by default; ultimate only): a won board stays playable while
  it has free cells, a player is sent into it like into any other, and its owner does not change; only a full board
  gives a free move.
- **The match** is won by three small boards of one mark in a row (the line kept). When no board is playable and
  nobody has a line, it is a draw (`D`); won boards are not counted.
- **Undo** replays the game without its last n moves (`Ttt.undo`), so a taken-back game is exactly the game that had
  never had those moves.
- **Timer** (option, off by default; 15 / 30 / 60 s): only for a phone or the remote. When it runs out the TV plays a
  random legal cell (seeded), announces «Time's up» and the game goes on. The pause stops it; the phone then gets a new
  view with the seconds left.
- **Leaving.** A phone that leaves for good (or is removed from the TV menu) mid-game loses; the other side wins.
  A phone that drops out and comes back keeps its side; after a lost room (hub restarted without its state) the game
  goes on and the first phone to join again takes a side whose phone is gone.

## Infinite (1.1)

- Game rule «Game»: `ultimate` · `classic` · `infinite` (3 × 3) · `uinfinite` (ultimate); the engine takes the base
  mode (`classic` / `ultimate`) and `{inf: true}`.
- Each side keeps its marks in the order placed, per small board (`E.q[mark][board]`; 3 × 3: one board). A move where
  the side already has 3 there takes the oldest off **first** (`res.gone`, `E.gone`), then places the new mark, then
  checks the lines — so a line through the mark that went does not count, and a line made with the new mark does.
  The cell of the mark about to go is still taken (no move onto it). In ultimate a won board is closed and its marks
  stay frozen; boards never fill, so there are no drawn small boards and the option «won boards stay playable» is not
  used.
- Against endless games (boards never fill): after every move the position (cells, the side to move, the board sent
  to, the order of every side's marks) is hashed; the **third** time the same position is seen the game is a draw
  (`E.end = 'repeat'`). **Move limit** (`Ttt.LIMIT`): 60 in 3 × 3 — a draw; 200 in ultimate — the side with more small
  boards wins, equal is a draw (`E.end = 'limit'`). Random games end in 56 moves on average (200 games: 190 decided).
- «Next to vanish» (`Ttt.vanishNext`): the mover's oldest in every allowed board where it has 3 — on the TV faded to
  40 % in a dashed graphite frame that blinks (at «high» a CSS animation with two steps; below it the board's 10 Hz
  timer switches `.is-blink` every 0.5 s — a repaint of one small box, no endless animation), on the phone the same
  (`fade`). The other side's next one (`Ttt.vanishLater`, `fade2`) is faded to 66 %. A mark that went fades out and
  shrinks (700 ms, one-shot, only when seen live; at «min» it simply goes); the phones get `gone` with the last move.
  The status line and the phone's note say that the blinking mark vanishes with this move; the move list strikes out
  the moves whose marks have gone.
- Undo replays the game, so vanished marks come back; `Ttt.undoCount` / `Ttt.moverOf` count moves by parity (a
  vanished mark's cell is empty).
- The computer: the simulation keeps the queues (`q`, `qn`: three slots per side per board), `winsBoard` takes the
  oldest off for the check, playouts stop after 40 (3 × 3) / 120 (ultimate) moves as a draw. Easy and medium as
  before; hard is the tree search in both (3 × 3 infinite has cycles, so no minimax). Measured (`test_engine.js`):
  hard (300 iterations) beats random 40 / 40 (3 × 3) and 20 / 20 (ultimate); medium beats random 30 / 30 in both;
  hard (1 500 iterations) beats medium 8 / 8 (3 × 3) and 7 of 8 with 1 loss (ultimate); slices of 8 ms stay 8 ms.
- Ultimate infinite was tried before it went in: random games end (100 moves on average, 7 % draws), the computer
  levels are clearly ordered (hard beat medium 9 : 2 in 12 games), and games between equal players are decided
  more often than not — so it plays well enough to keep.

## The computer

- **easy** — takes a move that wins the match 60 % of the time, a move that wins a small board 45 % of the time,
  otherwise any legal cell. For children.
- **medium** — one move of look-ahead and a score: win the match (always), win a small board (more for the centre and
  corner boards, more when it makes two boards in a row), block the other side's line in this board, the centre and
  corners of a small board, two-in-a-row of its own; minus: sending the other player to a board they can win at once
  (a lot if that wins them the match), giving a free move, sending them to a board where they have two in a row. A
  little noise. Classic: this score with a random move 12 % of the time.
- **hard** — Monte Carlo tree search (UCT, c = 1.15) with random playouts that take an immediate match win; an
  immediate win is played without a search, a single legal move at once. Work budget `Ut.AI_BUDGET` = 700 ms per move,
  done in slices of 6 ms (8 at «high») — one slice per `requestAnimationFrame`, so the page keeps its frames; at most
  `Ut.AI_WALL` = 3.5 s on the clock (then the best move so far). On this desktop: ~36 000 iterations in 900 ms; a TV
  is expected to be 5–10 × slower, i.e. a few thousand per move, still far stronger than medium. Classic: minimax over
  the whole game (perfect, random among the best moves).
- A least time on the clock before the move appears (easy 0.45–0.9 s, medium 0.6–1.1 s, hard 0.65 s), so the
  answer never lands before the player's own mark has popped in. The loop feeds the frame monitor (`Gfx.frame`).
- Measured by `tests/test_engine.js`: hard at only 220 iterations a move beats random 60 / 60; medium beats random
  38 / 40 and easy 25 / 30; hard at 2 500 iterations beats medium 9 / 10 (1 draw); classic hard never loses (60 games)
  and draws itself; never an illegal move (240 positions, all levels, the option on and off); slices of 8 ms take
  8–10 ms, and the search stops on its budget.

## The game on the TV

Steps: `start` (1.5 s banner «First to move: …»; a phone or the remote may already move) → `turn` (the side to move
glows; the computer thinks) → a move → `turn` … → `over` (2.6 s: the winning line is drawn) → the final screen.

The board (720 × 720 on a 740 × 740 paper page; small boards 222 with gaps of 27, cells 74; classic: cells 240) is
built once per game and graphics level and then brought up to date in place (`syncBoard`): a cell's class changes only
when its mark, its dot or the cursor changed; a board's class when it is allowed / won / drawn / on the line / the
hint's destination changed. A new mark pops in (scale + rotate + opacity, 380 ms), a won board's big mark drops in
(620 ms), the last move's pencil ring fades in, the winning line grows along its length (a transform) — all one-shot
animations started only by a change seen live, so a repaint, a TV restart or a new level never replays them. The
remote's cursor is one box moved by a transform.

What the TV shows besides: the two sides (mark, name, kind, boards won, the evening's wins; «thinking…»), the status
(who moves, where, the hint's destination in words, an undo request), the move timer, the last nine moves
(«37 X i7 · bottom right»), the buttons (Undo move / Agree to undo / No undo, Next, +30 s, Menu), announcements, the
spectators' reactions, the pause veil.

The remote: the board is a focusable (`data-id="board"`, the kit's focus scale switched off for it) only while the
remote is to move; arrows move the cursor to the nearest cell that may be played in that direction (along the row /
column first, `along + 2.5 × across`), Right / Down with nothing further go to the buttons, Left / Up from the buttons
come back. OK places. A click on a cell (Magic Remote pointer) places there.

The final screen: the winner (or the draw), the game's moves and boards, Rematch / Sides / Menu (also from the phones,
`room.voteButtons`, players only), the evening's score and draws, the finished board at 65 %.

## Phones

- `grid` view, `skin: 'ttt'`, `size` 9 (or 3), `cells` row by row on the whole grid: `x` / `o`, `.` a cell that may be
  played, `*` another empty cell; `won` (9 board states: `.` `x` `o` `-`), `wline` (the boards of the winning line),
  `me` (the player's mark: the aimed cell shows it faintly), `hint`, `dest` (81 characters: for every playable cell
  the board it sends the other player to, or `f` for a free move — from `Ttt.destMap`, no copies of the game),
  `labels` (the toasts and notes), `last` (the pencil ring), `actions` (undo). Mode `target` on the player's turn
  (tap to aim, tap again or «Place X» → `fire:<i>`), `show` otherwise. The small boards that have a playable cell are
  lit; a won board gets its big mark, a drawn one is hatched.
- The turn view's id is new for every move (`t<game>-<moves>-<undos>-<pause count>-<player>`), the waiting view keeps
  one id for the whole game. Views are sent with `repeat: true` (undo buttons beside the move). The countdown:
  `timer.seconds` of a view id is always the seconds of its first send (party 1.9: the hub counts from the first send),
  a view whose only change is the time is not sent again, a new turn or a resume after the pause is a new id
  (tested: a repaint 1.3 s later keeps the id and the first 15 s; the phone shows 10–14 s left).
- Undo: «Undo my move» → `G.undo = {by, at}` → the other phone's view gets a pill «… asks to undo» and «Take it back»
  / «No, play on»; the asking phone «Never mind». Both asking is an agreement. A move, or the game moving on, drops the
  request. Against the computer (or two people on one remote) undo is at once; with the remote on one side, the TV has
  «Agree to undo» / «No undo» for the remote's answer and «Undo move» for the remote's own request.
- The end: while the line is drawn, the final board with the three boards outlined; then a message (won / lost /
  draw, the evening's score), so the rematch vote fits under it.
- Lobby: the first two phones take the phone sides in join order; a phone left without a side watches. Spectators:
  six reactions (one every 2 s per phone, at most 8 on screen); a spectator can press «I want to play» when a phone
  side is free. Host (`room.hostRole`, lobby only): the game, the hint, the timer, the opponent's side, Start (five
  buttons — the most a phone screen takes with the host box under them).
- The activity window of the shell / LG wrapper (10 minutes after the last phone action or remote key) needs nothing
  from the game. A game of the computer against the computer (possible, for watching) makes no activity: the
  screensaver may come after 10 minutes.

## Visual identity

A walnut desk (one static gradient with grain) under a warm lamp; in the menus a notebook page with the title picture
and a pencil; panels of dark walnut; the board a page of squared paper. Marks are SVG (data: URIs in one style sheet):
crosses in blue ballpoint, noughts in red, three hand-drawn variants each (by cell), big marks for won boards. The
highlighter: a translucent yellow box with an amber edge and a soft glow behind the allowed board(s); the hint's
destination: a dashed pencil frame. Sounds are synthesised: a pencil scratch for a move, a chime for a won board, a
knock for the first turn, a rub-out for undo, a chord for the winner, a tick for the last 5 s.

## Performance

Built for weak TVs from the start (the Battleship 1.2 / Tir 1.1 lessons): one static background, the board built once
and updated cell by cell, transforms / opacity only, no endless animation below «high» (at «high» only the
highlighter breathes), below «high» the highlighter and the dimming switch at once instead of fading (a fading box
without its own layer is repainted every frame), at «min» marks appear without their pop. The hint's map is computed
without copying the game (a copy per cell made a 93 ms long task per move at 6 × throttling before it was replaced).

`tests/perf.py` (headless Chromium, CPU throttled 6 ×, no GPU; two phones over the hub's API). Each cell: fps ·
p99 frame (ms) · long tasks · layers / MP · main-thread CPU (ms per s, throttled):

| scene | low (TV default) | high | min |
|---|---|---|---|
| home (idle) | 59 · 17 · 0 · 7 / 4.5 · 33 | 60 · 17 · 0 · 7 / 4.5 · 53 | 60 · 17 · 0 · 7 / 4.5 · 61 |
| lobby (2 phones) | 60 · 17 · 0 · 11 / 4.6 · 34 | 60 · 17 · 0 · 11 / 4.6 · 52 | 60 · 17 · 0 · 11 / 4.6 · 70 |
| board idle (early) | 60 · 17 · 0 · 4 / 4.2 · 36 | 59 · 17 · 0 · 22 / 8.0 · 283 | 60 · 17 · 0 · 4 / 4.2 · 102 |
| moves (one every 0.5 s) | 55 · 33 · 0 · 5 / 4.2 · 247 | 55 · 33 · 0 · 10 / 5.3 · 357 | 52 · 50 · 1 (59 ms) · 5 / 4.2 · 333 |
| a board won | 60 · 17 · 0 · 5 / 4.2 · 126 | 58 · 17 · 0 · 8 / 5.1 · 279 | 59 · 17 · 0 · 5 / 4.2 · 338 |
| board idle (late, 45 moves) | 60 · 17 · 0 · 5 / 4.2 · 43 | 59 · 17 · 0 · 13 / 5.6 · 121 | 60 · 17 · 0 · 5 / 4.2 · 69 |
| hard computer thinking | 57 · 33 · 0 · 5 / 4.2 · 513 | 57 · 33 · 0 · 7 / 4.8 · 512 | 59 · 17 · 0 · 17 / 5.7 · 574 |
| infinite 3 × 3: the oldest blinking (1.1) | 60 · 17 · 0 · 5 / 4.2 · 112 | | |
| infinite 3 × 3: a mark vanishes (1.1) | 58 · 17 · 0 · 9 / 6.9 · 281 | | |

The machine is shared with other jobs, so single runs are noisy (the one long task of «min» in the moves row did not
come back in the low runs, where the CPU per second is lower); layers / MP are steady. The computer's CPU while
thinking is its budgeted search (≈ 345 ms/s of script at 6 × throttling); frames keep
coming (no long task). Reading the TV: the game posts its record to its own hub about every 45 s —
`curl http://<TV IP>:8822/perf` (`?game=ultimate`). The fps overlay: 0 0 0 (or Blue three times) on the remote.

## Not verified / known issues

- Nothing was run on a real TV or real phones; all checks are Playwright (Chromium) with the Python hub, the C# hub
  of the shell and the LG service hub on localhost, and the LG smoke test with the Luna shim. The frame times are
  from headless Chromium only; the hard computer's strength on a TV depends on how many iterations its 700 ms buy.
- The handwriting font (`Segoe Print`, `Comic Sans MS`…) is usually missing on a TV; the headings then use the kit's
  sans font.
- The cloud hub serves its own copy of the phone page: until it is updated, phones through it see the plain 9 × 9
  board (see above), and a classic game is not drawn right there.
- No «won boards count» tiebreak for a draw, and no variant where a player sent to a closed board may only play in
  boards next to it.
