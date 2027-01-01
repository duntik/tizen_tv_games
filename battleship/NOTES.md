# «Морской бой» / Battleship — notes

The TV shows both seas and every shot; each player's phone (party hub) holds their own fleet, the placement and the
aiming. Exactly 2 players, phones required; anyone else watches. `id` BattleshTV, package `org.duntik.tvbattleship`,
LG `com.duntik.lg.battleship`, shell port 8818, test hub ports 8992 (en) / 8993 (ru).

```
game.json            id, names (ru/en), version 1.1.0, descriptions, repo
src/index.html       kit skeleton
src/engine.js        pure rules (global Sea, also a Node module): ship cells, the no-touching check, encode/decode
                     of a fleet, random fleets, the game (setFleet, begin, fire, the marks around a sunk ship, «fire
                     again»), the timer's shot (seeded, state kept in E.rs), a player leaving, the owner's view, words
src/art.js           the pictures as SVG (global Art, also a Node module): the ships from above (4 battleship,
                     3 cruiser, 2 destroyer, 1 patrol boat) and their wrecks, the battleship from the side, fire /
                     splash / smoke marks, two tiles of light on the water, a compass rose; the phone sheet
src/ui.js            app state (global Bs), game rules (settings), the pictures as classes of one style sheet
                     (A.art), the side-view ship with smoke, the fleet legend, sounds, the harbour scene, home / how
                     to play / settings / hub address / game rules
src/play.js          room, the step machine, phone views, host and spectators, lobby / battle / kick / final screens
src/main.js, lang.js (EN/RU shim, as in Perudo), party.js (copy of ../party/party.js, 1.7.0), tvkit.*, game.css,
                     icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_art.js, test_ui.py, test_party.py, common.py,
                     screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

No content pack and nothing fetched at runtime except the hub.

The phone side needs the party **1.7.0** phone page (`party/phone/index.html`, the `grid` view: placement, aiming,
boards); the ship pictures need the page from battleship 1.1 (the optional `art` / `ships` of the `grid` view, below).
The `.tpk` and the `.ipk` ship it; a separate home hub needs updating — a 1.7.0 page draws the plain boards, and an
older one shows only the view's title and text.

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
a muzzle flash at the shooter's sea, the shell flies on a parabola to the cell (0.95 s) over a crosshair, leaving
14 smoke puffs placed along the same parabola in JS (each appears as the shell passes); then a splash (a water column
and two smaller ones, three ripples, foam, drops) or an explosion (a flash, the fireball, a shock wave, sparks, six
spinning bits of debris, three smoke puffs) and the target sea shakes; a sunk ship appears over its cells (the
picture from above, a little larger than its cells, a flame on each section), cross-fades into its wreck, lists and
settles while an oil slick spreads and bubbles rise (1.5 s); then the board draws the wreck under the cells (awash,
in its slick, smoking), the cells outlined, the water around marked; the caption «Miss / Hit! / Sunk!» sits in the half of the sea away from the cell. A miss takes 1.9 s, a hit
2.1 s, a sinking 2.9 s, the last ship 1.6 s more; «Next» on the remote skips it. Burning cells flicker.

The marks of the target sea change on the TV at the impact (`shownMarks`: before it, the marks from before the shot;
a sunk ship burns until it has gone down). All animations are CSS keyframes with a negative `animation-delay`
computed from the step's start, so a repaint (a phone joining, a reaction) never restarts them; the shell's arc is
two nested elements (x and y linear to the cell; the height on the inner one, up with ease-out-quad and down with
ease-in-quad, i.e. a parabola) with the distances in CSS variables. Endless animations (the light on the water, the
flames, smoke, a ship rocking) get a delay from the clock (`loopDelay`), so a repaint never makes them jump.

What a sea draws, bottom to top (`boardEl`): the water (a gradient, one layer of light with two tiles drifting
diagonally and glinting, a compass rose) — wrecks and, on the final screen, the winner's ships (`bs-hull`, a grid
area over the ship's cells, the picture turned for a ship going down; `hullsOf` takes only ships whose every cell
shows `#` and that are really sunk, or the owner's fleet after the battle) — the labels on parchment margins — the
cells (grid lines, a miss's splash ring, a hit's flame + wisp over scorched water, marked water darker).

The final screen: the winner, the score table (wins tonight, hits / shots, accuracy, ships sunk), the evening's
accuracy after more than one game, the winner's surviving fleet; «Rematch» / «New players» / «Menu» also from the
players' phones (`room.voteButtons`, players only — spectators get no vote).

## Phones and secrecy

- Pictures on the phones (`grid` views, optional since battleship 1.1): `art` = `Art.phone()` — `{key: 'bs-1.1.0',
  sheet: one data:image/svg+xml URI (400 × 400, the four ships and the hit / miss / sunk marks, ~13 KB), size,
  ship: {1..4: [x, y, w, h]}, x, o, k: [x, y, w, h]}`; the phone keeps it (memory + localStorage `party:art:<key>`),
  so the TV sends the whole set during the placement and the first time per game and phone (again after the phone
  rejoins), and only the key otherwise (`artSent`). `ships: ['RCdN' + 's' if sunk]` for the big board and
  `mini.ships` for the small one: the owner's whole fleet, or only the sunk ships of the enemy sea (`shipsOf`). The
  phone draws one box per ship over its cells (a grid area, the piece as its background, turned for 'v'), makes
  those cells transparent, puts the fire / splash / smoke pieces in the `x` / `o` / `#` cells and moving light on the
  water; a placing phone draws its own ships (the selected one outlined, the dragged one dimmed) and the ships to
  place as small pictures. No `art`, an unknown key or a sheet that isn't a `data:image/…` URI: the plain board.
  Tested in test_party (placement, own fleet, fire in a hit cell, the sunk ship on the target board, the API cases).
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

A harbour at dusk: a navy sky with a warm glow over the horizon that breathes slowly, two bands of slow waves, two
ship silhouettes drifting on the horizon, a lighthouse whose beam sweeps (all transform / opacity), a vignette; teak
panels with a brass line; the seas as old sea charts — a wooden frame (border-image) with brass lines and corner
bolts, parchment margins with serif ink letters and numbers, blue water with moving light and a compass rose; ships
from above in grey and teak, wrecks in rust and soot; warm orange fire. All pictures are SVG from art.js used as
images (data: URIs in one style sheet, or the phone sheet), so gradient ids never clash between copies.

Performance (weak TVs: LG webOS ~Chromium 132, Samsung Tizen): only transform and opacity animate; one moving layer
of light per sea (840 × 840, clipped to the 600 × 600 sea), and it is the topmost thing of the sea — anything drawn
above an animated layer that overlaps it must become a layer too, and with the light under the cells Chromium made
~20 more layers for the rows of cells; no CSS filter on anything that moves (the horizon ships are baked dark
silhouettes); no blur. Idle battle screen, measured in headless Chromium: 17 composited layers drawing 8.9 MP
(1.0.0: 9 layers, 7.3 MP); the display compositor's CPU time (software compositing, so only relative, and noisy on
a busy machine) ~410–450 ms per second against ~350–380 for 1.0.0; the renderer's main thread unchanged (~3 ms/s
idle; ~55 → ~80 ms/s during a hit, the repaints of the two seas). Not measured on a TV. Sounds are synthesised: the shell's whistle, a splash and an explosion from filtered noise,
a sinking with a gurgle, a sonar ping for a new shooter, a horn for the start, a tick for the last 5 s of the timer,
a fanfare for the winner.

## Not verified / known issues

- Nothing was run on a real TV or real phones; all checks are Playwright (Chromium) with the Python hub, the C# hub
  of the shell and the LG service hub on localhost, and the LG smoke test with the Luna shim. Dragging was tested
  with mouse pointer events, not real touch.
- The shell's arc uses CSS variables inside keyframes; an old TV browser without that support would show the shell
  jump straight to the impact (the rest of the game is unaffected).
- Serif headings depend on the TV having a serif font (Tizen falls back to its sans font).
- The ship pictures use `<use xlink:href>` inside SVG images and percentage background positions on a sheet; an old
  TV browser is expected to cope, but this was only seen in desktop Chromium.
- Only the classic fleet and a 10 × 10 sea; no «salvo» variant.
