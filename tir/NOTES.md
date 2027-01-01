# «Тир» / Shooting Gallery — notes

A fairground shooting gallery: each player aims a crosshair on the TV from their phone (party hub, the `aim` view of
party 1.8). 1–4 shooters (plus, optionally, one on the TV remote), anyone else watches. `id` TirGallery, package
`org.duntik.tvtir`, LG `com.duntik.lg.tir`, shell port 8819, test hub ports 8994 (en) / 8995 (ru), the screenshot
sessions 8998 / 8999.

```
game.json            id, names (ru/en), version 1.1.0, descriptions, repo
src/index.html       kit skeleton
src/engine.js        pure rules (global Tir, also a Node module): the field, target kinds, seeded schedules per scene,
                     paths (Tir.pos), the hit test, scoring / streaks / penalties, standings, the TV's crosshair
                     interpolation (Tir.Track), words
src/art.js           every picture as inline SVG: the targets, the crosshair, the revolver, the star, scenery
src/draw.js          the field on one canvas (global Draw): sprites rasterised once from art.js, the birds' wing frames,
                     the hit animations and effects as keyframes evaluated in JS, the effect pool, the crosshairs
src/ui.js            app state (global Tr), game rules (settings), sounds, the booth and the scene backdrops, home /
                     how to play / settings / hub address / game rules
src/play.js          room, the step machine, shots, the phone views, host and spectators, the crosshairs (Scope), the
                     remote's crosshair, lobby / the gallery / kick / final screens
src/main.js, lang.js (EN/RU shim), party.js (copy of ../party/party.js, 1.8.0), gfx.js (copy of ../kit/gfx.js: the
                     graphics level, the frame monitor, the fps overlay, the telemetry), tvkit.*, game.css, icon.svg/png
tests/               run_all.sh, test_engine.js, test_es5.js, test_ui.py, test_party.py, common.py, screenshots.py,
                     perf.py (the frame-time harness, ../tools/perfkit.py)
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
menus). The field (1.1): one canvas over the backdrop (`Draw.Field`, draw.js), drawn by one requestAnimationFrame
loop (`Scope` in play.js, which also draws the crosshairs in the lobby): the targets where `Tir.posInto` puts them
on the round clock; hits play the animation of their kind (ducks fall, clays burst, bottles smash with shards, tin
folds back, the dove flees, the cat jumps off, the lady wobbles — the keyframes, offsets and timing functions of
1.0's CSS, evaluated in JS); effects at the spot from a pool of 72 (the muzzle flash in the shooter's colour, a
bullet hole, feathers / chips / shards / sparks, «+300 ×2», «×3 STREAK!», «Wrong one!»; the words drawn once into a
pool of 24 same-size canvases); the crosshairs with their name tags. Nothing is redrawn while nothing moves.
Plates per shooter: name, mode (pad / gyro / remote), score, streak, the cylinder; the timer sign in the middle.
Sounds are synthesised (shot, quack, clay crack, glass, tin, golden chime, penalty buzz, meow, combo, reload, bell,
whistle, ticks, fanfare).

The lobby shows the crosshairs too (a warm-up: move, shoot → a flash); «Just watch» on the phone makes a spectator.

## Performance (1.1)

1.0 lagged badly on the owner's LG OLED65B6ELC (webOS 26, Chromium 132, a weak SoC). What the harness found:

- **A compositor layer per target and per crosshair** (`will-change: transform`), each an inline SVG with a CSS
  drop-shadow filter; the effects, the plates and a full-screen reactions box above them became layers too (overlap):
  60–100 layers, 9.5–12.7 MP to composite every frame (the screen is 2.07 MP).
- **The birds' wings and the cat's tail were CSS animations inside the SVG** — not compositable, so every bird's
  layer was repainted with its filter every frame (7–27 layer repaints a second).
- **Endless decorative CSS animations**: 50 blinking bulbs (awning + garland), the fair's wheel and glow, the clouds,
  the rails — each one a style update on the main thread every frame and a layer (the idle home screen: 65 layers,
  11 MP, 270–480 ms/s of an 8×-throttled main thread).
- **Every effect a DOM node with its own CSS animation** (10–15 per hit), created and removed per shot; the plates'
  bump a CSS animation with a forced layout — with four shooters, running almost all the time.

What 1.1 does:

- The field is one canvas (draw.js) drawn by one rAF loop, at 1280 × 720 (high), 960 × 540 (low) or 768 × 432 (min),
  scaled up by the browser; sprites rasterised once (shadows baked, 8 / 6 / 1 wing frames by level); the hit
  animations and the effects are 1.0's keyframes evaluated in JS; effects from a fixed pool of 72, words in a pool of
  24 same-size canvases; positions written into reused objects (`Tir.posInto`, `Track.into`) — no allocation per
  frame; aim samples are only pushed into their Track (one interpolated read per crosshair per frame); nothing is
  redrawn while nothing moves (an idle lobby). At min the field is drawn 30 times a second, with about half the
  particles and no puff.
- The bulbs blink from one timer (twice a second, four groups, `data-lit` on the booth) at high only; below high
  nothing in the background moves; the rails' stripes move on the canvas (still at min); below high a plate's bump /
  shake is a few timed steps; the reactions box has no size of its own (it was a full-screen layer over the canvas).
- Auto (kit `gfx.js`) starts at low on LG / Samsung, steps down after two slow windows (~1.5 s, < 38 fps or p90 > 45
  ms) of the same scene (`menus`, `lobby`, `cards`, `ducks`, `clay`, `bottles`, `tin`), fed by the game's own loop.

Measured with `tests/perf.py` (headless Chromium, the renderer's CPU throttled 8×, no GPU — software raster,
compositing and canvas; four shooters joined over the hub's API streaming aim events at 30 Hz each and shooting every
0.4 s, late in each round; a 2-core machine shared with other jobs, so fps is noisy). Each cell: fps · p90 frame
(ms) · long tasks · layers / MP · main-thread CPU (ms per s, throttled):

| scene | 1.0.0 | 1.1.0 low (TV default) | 1.1.0 min | 1.1.0 high |
|---|---|---|---|---|
| home (idle) | 55 · 17 · 0 · 65 / 11.0 · 484 | 60 · 17 · 0 · 7 / 4.7 · 58 | 60 · 17 · 0 · 7 / 4.7 · 64 | 59 · 17 · 0 · 12 / 8.6 · 306 |
| lobby, 4 aiming | 23 · 50 · 0 · 71 / 12.7 · 517 | 52 · 33 · 0 · 11 / 6.4 · 658 | 58 · 17 · 0 · 11 / 6.4 · 442 | 25 · 50 · 1 · 15 / 12.3 · 667 |
| ducks | 24 · 67 · 1 · 97 / 9.6 · 834 | 39 · 33 · 0 · 7 / 6.7 · 886 | 38 · 50 · 0 · 7 / 6.7 · 758 | 21 · 67 · 2 · 9 / 6.8 · 880 |
| clay | 27 · 67 · 1 · 57 / 12.3 · 875 | 36 · 33 · 0 · 7 / 6.7 · 852 | 48 · 33 · 0 · 7 / 6.7 · 706 | 22 · 67 · 2 · 12 / 9.6 · 877 |
| bottles | 39 · 33 · 0 · 61 / 9.6 · 827 | 34 · 50 · 1 · 7 / 6.7 · 874 | 48 · 33 · 0 · 7 / 6.7 · 685 | 30 · 50 · 0 · 9 / 6.8 · 923 |
| tin | 28 · 67 · 2 · 60 / 11.8 · 819 | 34 · 50 · 0 · 7 / 6.7 · 881 | 33 · 50 · 1 · 11 / 8.9 · 747 | 22 · 67 · 7 · 9 / 6.8 · 927 |

With an emulated GPU (SwiftShader, `PK_GPU=swgpu`; an accelerated canvas, as on the TV), 1.0.0 → 1.1.0 low:
ducks 19 fps (p90 67, 8 long tasks, 104 layers / 9.5 MP) → 30 (p90 50, 1, 7 / 6.7); clay 32 → 39; bottles 28 → 32;
tin 28 (5 long tasks) → 34 (2); the lobby 22 → 59; home 42 → 59. In the rounds the throttled main thread stays
busy (~850 ms/s) in both versions: most of it is the shared cost of the harness (120 aim events a second through
the hub's stream, a shot every 0.4 s from four players) and, in 1.1, the canvas's commit — in software mode the
whole canvas is copied every frame (drawing nothing but clearing it: 47 fps; not touching it: 57), which a TV's GPU
canvas does not pay. What the TV chokes on — layers, their area, repainted SVG layers with filters, per-frame style
updates — fell to 7 layers, 6.7 MP (4.1 of it the page's two static full-screen layers), no repaints, style updates
~8 a second. «high» is for desktop browsers (in software mode it is slower than 1.0: a 1280 × 720 canvas plus the
decorative animations).

Reading the TV: the game posts its record to its own hub about every 45 s — `curl http://<TV IP>:8819/perf`
(`?game=tir`): per scene frames, fps, p50 / p90 / p99 / worst, the level, the level changes and why. The fps overlay:
0 0 0 (or Blue three times) on the remote.

## Not verified / known issues

- Nothing was run on a real TV or real phones. The gyro maths is tested with synthetic sensor events (flat and upright
  holds, rotationRate and orientation-only) and unit checks; real sensors differ (iOS/Android sign conventions of
  `rotationRate` are as the spec says; a phone that reports radians would feel 57× too slow). Drags were tested with
  mouse pointer events, not real touch.
- Over the LAN hub the gyro is not available (http) unless the phone's browser is told to treat the TV's address as
  secure (Chrome Android flag); the cloud hub gives https but must be redeployed with the `aim` change.
- The frame times are measured only in headless Chromium (below); the real TV's figures come from its telemetry
  (`GET http://<TV>:8819/perf`) once it has been played.
- Serif headings depend on the TV having a serif font (Tizen falls back to its sans font).
