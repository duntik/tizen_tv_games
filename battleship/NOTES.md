# «Морской бой» / Battleship — notes

The TV shows both seas and every shot; each player's phone (party hub) holds their own fleet, the placement and the
aiming. Exactly 2 players, phones required; anyone else watches. `id` BattleshTV, package `org.duntik.tvbattleship`,
LG `com.duntik.lg.battleship`, shell port 8818, test hub ports 8992 (en) / 8993 (ru).

```
game.json            id, names (ru/en), version 1.0.0, descriptions, repo
src/index.html       kit skeleton
src/engine.js        pure rules (global Sea, also a Node module): ship cells, the no-touching check, encode/decode
                     of a fleet, random fleets, the game (setFleet, begin, fire, the marks around a sunk ship, «fire
                     again»), the timer's shot (seeded, state kept in E.rs), a player leaving, the owner's view, words
src/ui.js            app state (global Bs), game rules (settings), the ship SVG, the fleet legend, sounds, the
                     harbour scene, home / how to play / settings / hub address / game rules
src/play.js          room, the step machine, phone views, host and spectators, lobby / battle / kick / final screens
src/main.js, lang.js (EN/RU shim, as in Perudo), party.js (copy of ../party/party.js, 1.7.0), tvkit.*, game.css,
                     icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, common.py, screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

No content pack and nothing fetched at runtime except the hub.

The phone side needs the party **1.7.0** phone page (`party/phone/index.html`, the `grid` view: placement, aiming,
boards). The `.tpk` and the `.ipk` ship it; a separate home hub needs updating, and an older phone page shows only
the view's title and text.

## Rules as implemented

- **The sea** is 10 × 10, cells `i = row × 10 + column`; columns А Б В Г Д Е Ж З И К (no Й) / A–J, rows 1–10.
- **The fleet**: 4, 3, 3, 2, 2, 2, 1, 1, 1, 1 — straight, across or down. `Sea.check(ships, gap)` refuses a wrong
  set of ships (`count`), a ship over the edge (`bounds`), two ships in one cell (`overlap`) and, with the
  no-touching rule (`gap`, on by default), ships that touch, diagonals included (`touch`). The phone checks as it
  goes and the TV checks again when the fleet arrives (a refused fleet gets a new placement view with the reason).
- **A shot** at a cell nobody has shot: `miss` («Мимо») — the turn passes; `hit` («Ранил»); `sunk` («Убил») when
  it was the last cell of the ship. With «hit — fire again» (`again`, on by default) a hit or a sinking keeps the
  turn; off, the players fire strictly in turns.
- **Marks around a sunk ship** (`auto`, on by default, only with `gap`): every free cell around it becomes `*` and
  can't be shot. Without the no-touching rule those cells may hold a ship, so nothing is marked.
- **The winner** sinks the whole enemy fleet. **The first shooter** is random; in a rematch of the same two, the
  loser of the last game fires first.
- **Shot timer** (option, off by default; 20/30/45/60 s): when it runs out the TV fires for the player — at a free
  cell next to a wounded ship if there is one (across or down), otherwise at a random free cell. The pause stops it
  (the phone then gets a fresh timer on resume).
- **Leaving.** A player who leaves for good or is removed from the TV menu loses; the other one wins.
- Marks of a sea as the enemy sees it (a 100-character string, also what the phone's `grid` view gets): `.` unknown,
  `o` miss, `x` hit, `#` sunk, `*` marked water; the owner's view adds `S` for an untouched ship cell.

## The game on the TV

`place` (the phones place; the TV shows two fogged seas and «Placing the fleet…» / «Ready!», the fleet legend and
the rules) → `start` (2.6 s, «To battle!», who fires first) → `turn` (the shooter's plate glows, an arrow points at
the target sea, whose frame glows; the last shot of each sea is ringed) → a shot → `shot`:
the shell flies in an arc from the shooter's sea to the cell (0.95 s) over a crosshair; then a splash (water column,
ripples, drops) or an explosion (blast, sparks, smoke) and the target sea shakes; a sunk ship's silhouette appears
over its cells and goes down with bubbles (1.5 s) before the cells turn to outlined wrecks and the water around is
marked; the caption «Miss / Hit! / Sunk!» sits in the half of the sea away from the cell. A miss takes 1.9 s, a hit
2.1 s, a sinking 2.9 s, the last ship 1.6 s more; «Next» on the remote skips it. Burning cells flicker.

The marks of the target sea change on the TV at the impact (`shownMarks`: before it, the marks from before the shot;
a sunk ship burns until it has gone down). All animations are CSS keyframes with a negative `animation-delay`
computed from the step's start, so a repaint (a phone joining, a reaction) never restarts them; the shell's arc is
two nested elements (x linear, y up then down) with the distances in CSS variables.

The final screen: the winner, the score table (wins tonight, hits / shots, accuracy, ships sunk), the evening's
accuracy after more than one game, the winner's surviving fleet; «Rematch» / «New players» / «Menu» also from the
players' phones (`room.voteButtons`, players only — spectators get no vote).

## Phones and secrecy

- Placement (`grid`, mode `place`): the board, the ships still to place as chips (one per length, «▮▮ ×3»), Rotate /
  Random / Remove or Clear, «Ready!». The placement is local to the phone (no round trip per tap; kept in the phone's
  localStorage per view), only the finished fleet is sent (`submit`, «00h4,05h3,…»). A ready player sees their fleet
  and «Change my fleet» (back to the placement with the same fleet) until both are ready. Fits a 390 × 664 phone
  without scrolling (tested on the iPhone 13 profile, both languages; cells are ≥ 33 px).
- Own turn (`grid`, mode `target`): the enemy sea (cells ≥ 33 px), tap to aim (a crosshair), tap again or «Fire! · E7»;
  a shot cell says «already fired there»; the own fleet as a small board with the enemy's last shot ringed; «A hit —
  fire again!» with the result as a coloured tag. The view keeps its id for the whole turn, so a timer tick or a
  pause updates it in place (the aim stays). The pause locks it.
- Off turn (`grid`, mode `show`): the own fleet big with the damage and the enemy's last shot ringed and named, the
  own shots as the small board. During a shot: «The shell is flying to E7…» until the impact (so the phones don't
  spoil the TV), then the result.
- The TV DOM never shows a ship that hasn't been sunk: tested by moving every untouched ship in memory and comparing
  the repainted TV, during the placement and the battle. The winner's surviving fleet is shown only on the final
  screen.
- Host: `room.hostRole` (party 1.5), in the lobby only (the rules as short buttons and «Start game»).
- A third phone, late joiners and players who switch themselves are spectators: six reactions (one every 2 s per
  phone, at most 8 on screen).
- The activity window of the shell / LG wrapper (10 minutes after the last phone action or remote key) needs nothing
  from the game: every shot and button press is a phone event. A placement longer than 10 minutes with no other
  activity could let the screensaver in (the placement taps stay on the phone).

## Visual identity

A harbour at dusk: a navy sky with a warm glow over the horizon that breathes slowly, two bands of slow waves
(transform only), a vignette; teak panels with a brass line; the seas as old sea charts — blue water, a brass frame,
serif letters and numbers; ivory-outlined wrecks; warm orange fire; a grey warship silhouette (inline SVG, its own
gradient ids per copy). Sounds are synthesised: the shell's whistle, a splash and an explosion from filtered noise,
a sinking with a gurgle, a sonar ping for a new shooter, a horn for the start, a tick for the last 5 s of the timer,
a fanfare for the winner.

## Not verified / known issues

- Nothing was run on a real TV or real phones; all checks are Playwright (Chromium) with the Python hub, the C# hub
  of the shell and the LG service hub on localhost, and the LG smoke test with the Luna shim. Dragging was tested
  with mouse pointer events, not real touch.
- The shell's arc uses CSS variables inside keyframes; an old TV browser without that support would show the shell
  jump straight to the impact (the rest of the game is unaffected).
- Serif headings depend on the TV having a serif font (Tizen falls back to its sans font).
- Only the classic fleet and a 10 × 10 sea; no «salvo» variant.
