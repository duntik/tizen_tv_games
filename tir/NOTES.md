# «Тир» / Shooting Gallery — notes

A fairground shooting gallery: each player aims a crosshair on the TV from their phone (party hub, the `aim` view of
party 1.8). 1–4 shooters (plus, optionally, one on the TV remote), anyone else watches. `id` TirGallery, package
`org.duntik.tvtir`, LG `com.duntik.lg.tir`, shell port 8819, test hub ports 8994 (en) / 8995 (ru), the screenshot
sessions 8998 / 8999.

```
game.json            id, names (ru/en), version 1.0.0, descriptions, repo
src/index.html       kit skeleton
src/engine.js        pure rules (global Tir, also a Node module): the field, target kinds, seeded schedules per scene,
                     paths (Tir.pos), the hit test, scoring / streaks / penalties, standings, the TV's crosshair
                     interpolation (Tir.Track), words
src/art.js           every picture as inline SVG: the targets, the crosshair, the revolver, the star, scenery
src/ui.js            app state (global Tr), game rules (settings), sounds, the booth and the scene backdrops, home /
                     how to play / settings / hub address / game rules
src/play.js          room, the step machine, shots, the phone views, host and spectators, the crosshairs (Scope), the
                     remote's crosshair, lobby / the gallery / kick / final screens
src/main.js, lang.js (EN/RU shim), party.js (copy of ../party/party.js, 1.8.0), tvkit.*, game.css, icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, common.py, screenshots.py
docs/, catalog/      README pictures + preview; Apps2Samsung manifest + PR text (not submitted)
```

No content pack and nothing fetched at runtime except the hub. The phones need the party **1.8.0** phone page and a
hub with `aim` events (hub 1.4.0: `party/server.py`, the C# hub of the shell, the LG service hub, the cloud worker).
The `.tpk` and the `.ipk` ship both; a separate home hub and the cloud hub need updating (an older phone page shows
only the view's title and text; a 1.8 phone page on an older hub falls back to positions as `action` events, ~8/s).

## Aiming

- **The field** is 1000 × 563 units (16:9; `Tir.W`, `Tir.H`), the phone's coordinates too; on the TV 1 unit = 1.92 px.
- **Touchpad** (always available): relative, gain 1.35 units/px × an acceleration curve (1 up to 3.2 with the finger's
  speed) × the speed setting (0.6 / 1 / 1.6, kept on the phone). A tap (< 260 ms, < 10 px) or a second finger shoots.
- **Gyro** ("air mouse", relative): the rotation rate (`devicemotion.rotationRate`, or the change of
  `deviceorientation` when a phone gives no rate) is projected on the world's vertical (yaw, from beta/gamma) and on
  the screen's horizontal right axis (pitch, the page's `screen.orientation.angle` included), 22 units per degree,
  a dead zone of 0.7°/s, a One Euro filter on the position. So it works held flat like a remote or upright like a
  camera. First «Point the phone at the middle of the TV» + «Done»; «Centre» re-centres at any time (relative mode
  drifts slowly and clamps at the edges, as a mouse does).
- **Availability**: motion sensors exist only in a secure context. LAN hub (http) → `insecure`, the gyro is crossed
  out with the reason; https (cloud hub) → listen 1.6 s: events → `on` (auto mode switches to the gyro once);
  nothing and a `requestPermission` API (iOS 13+, recent Chromium) → `ask`, a «Turn on the gyro» button (only a tap may
  ask); otherwise `none`. The player's choice is kept on the phone; the game rule «touchpad only» sends `mode: 'pad'`.
- **Sending**: `aim` events `{x, y, n}` at most 30/s (20/s on the cloud's WebSocket), one request in flight, only when
  the crosshair moved. The hub relays them at once and stores nothing (no seq, log, replay, done, state write); it
  counts them as a person at the phone at most every 2 s (screensaver window). Shots (`fire:x,y`), `reload`, `mode:*`
  are ordinary queued `action` events. Measured on localhost: phone round trip 3 ms (C#, LG, Python with
  TCP_NODELAY, the cloud dev worker), hub → TV ~2 ms; ~30 positions/s.
- **On the TV**: each crosshair is drawn 45 ms in the past, interpolated between samples (`Tir.Track`), extrapolated
  up to 40 ms past the newest sample and then eased back onto it (a phone that stops sends nothing more). A shot is
  judged at the round time when it arrived minus `Tir.LAG` (80 ms: the trip + that drawing delay) — target paths are
  functions of the round time, so the past is exact. The shot's own position (in the event) is used, not the drawn one.

## Rules as implemented

- **Rounds**: 2/3/4/6 (default 4 — each scene once, in a seeded shuffled order; 6 cycles again), 45 or 60 s. Steps:
  `intro` (4.2 s: the scene card, what to shoot and what not, 3-2-1; the phones have `safe: true` — aim, no shots)
  → `round` (the round clock runs; it stops in the pause and is kept in G, so a TV restart continues) → `rend`
  (8 s or «Next»: the round's table; the phones get their round, total and place) → the next intro … → the final.
- **Schedules** (`Tir.schedule(scene, seed, ms, players)`): a spawn rate per scene × (1 + 0.32 per extra player),
  rising to ×1.65 by the end; 6 % golden, 11 % penalty; at least 1 golden and 2 penalty per round. Bottles take a
  free place on 3 shelves × 11 (the cat two), tin targets a rail whose last target has moved on.
- **Scoring**: duck 100, clay 150, bottle 100, tin 80; golden 500 / 750 / 500 / 400; × the streak multiplier
  (1 + ⌊streak/3⌋, at most 5: ×2 from the 3rd hit in a row). Penalty: dove / pigeon −250, cat / lady −300, the streak
  ends, the total never goes below 0. A shot that hits nothing ends the streak. The nearest target under the
  crosshair (box + 8 units of assist) is hit; a bottle counts only once it has popped up. Reaction = hit time − the
  moment the target came on screen. Standings: score, then hits, accuracy, fewer penalties; ties share a place.
- **Ammo** (option, on): 6 rounds; the phone counts them (the TV mirrors it for the plates); empty → the trigger
  reloads, or «Reload», or a shake (two jolts > 19 m/s² within 0.7 s, where sensors work); 0.9 s.
- **The remote's shooter** (option): seat `tv`, purple; the Magic Remote pointer (mouse) aims, OK / click fires; on
  Samsung the arrows move it (accelerating while held). During a round with it, OK fires and Back opens the menu.
- **Leaving**: a shooter who leaves for good or is removed loses the seat; with no phone shooters left, the game ends.

## The game on the TV

The booth (striped awning with bulbs, posts, the counter) stays; the backdrop changes per scene (the fair for the
menus). The field: targets are DOM nodes (inline SVG) moved with `transform` every animation frame from `Tir.pos`;
hits run CSS keyframes per kind (ducks fall, clays burst, bottles smash with shards, tin folds back, the dove flees,
the cat jumps off, the lady wobbles), with effects at the spot (the muzzle flash in the shooter's colour, a bullet
hole, feathers / chips / shards / sparks, «+300 ×2», «×3 STREAK!», «Wrong one!»). Plates per shooter: name, mode
(pad / gyro / remote), score, streak, the cylinder; the timer sign in the middle. Sounds are synthesised (shot, quack,
clay crack, glass, tin, golden chime, penalty buzz, meow, combo, reload, bell, whistle, ticks, fanfare).

The lobby shows the crosshairs too (a warm-up: move, shoot → a flash); «Just watch» on the phone makes a spectator.

## Not verified / known issues

- Nothing was run on a real TV or real phones. The gyro maths is tested with synthetic sensor events (flat and upright
  holds, rotationRate and orientation-only) and unit checks; real sensors differ (iOS/Android sign conventions of
  `rotationRate` are as the spec says; a phone that reports radians would feel 57× too slow). Drags were tested with
  mouse pointer events, not real touch.
- Over the LAN hub the gyro is not available (http) unless the phone's browser is told to treat the TV's address as
  secure (Chrome Android flag); the cloud hub gives https but must be redeployed with the `aim` change.
- The TV renders up to ~20 targets plus effects as DOM nodes per frame; not measured on a TV's browser.
- Serif headings depend on the TV having a serif font (Tizen falls back to its sans font).
