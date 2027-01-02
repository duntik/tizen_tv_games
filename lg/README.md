# LG webOS port

LG TVs (webOS) cannot run the C# shell of the Samsung builds. Here every game is a webOS web app, and every game
with phones also carries its own **JS service**. The TV runs that service with Node.js over the Luna bus. It is
the same Party Hub as the Samsung shell (`lg/service`, a port of `shell/src/Hub.cs` / `party/server.py`), with the
same API and the same phone page. Phones join by QR code at `http://<TV>:<port>/`, the same as on Samsung.

Target: webOS TV 22–26 (Chromium 87–132; Node 12, 16 and 20 in services). The code is plain ES5 for the page and
ES5 with Node core modules only for the service, so webOS 5/6 (Node 8.12) and even 3/4 (Node 0.12) work too.

| Path | What |
|---|---|
| `service/hub.js` | rooms, players, views, events, drawings: the relay (same rules and limits as `Hub.cs`) |
| `service/server.js` | HTTP: `/api/…`, SSE streams, `/health`, the phone page, `/party.js`, `/packs/…` (shipped, else from the cloud hub), `/lab/…`, `/perf` (the frame-time records the game page posts, kit `gfx.js`; kept in `<data dir>/perf.json`; `curl http://<TV>:<port>/perf`) |
| `service/packs.js`, `service/packs/` | content packs built on the TV (port of the hub's pack runner): «Кадр» builds `kadr_films` from TMDB with the owner's key (`lg-service.json` `builders`, set per game in `build.py` BUILDERS) |
| `service/main.js` | the service: Luna methods `start`, `info`, `heartbeat` (subscription), `keepAlive`, `screensaver`, `awake`, `selftest`, `log`, `stop`; standalone with `--port` for tests |
| `common/lgbridge.js` | Luna calls without webOSTV.js (`PalmServiceBridge`), device info, launch params, the screensaver client (tvpower) |
| `common/lgawake.js`, `common/lg-awake.mp4`/`.webm` | keeping the TV awake while people play: the 10-minute window (page and service) and the media keep-alive clip (page) |
| `wrapper/` | the game wrapper: `loader.js` (starts the service, chooses the hub), `lg.js` (first script of every game page), `build_game.py` |
| `lab/` | **LG Lab**, the test app (below), and `phone.html`, its phone page |
| `build.py` | `build/lg/<app id>/{app,service}` → `ares-package` → `lg/dist/<app id>.ipk` |
| `BUILD_LIST`, `dist/` | what `.github/workflows/lg-build.yml` builds and commits |
| `tests/` | `lab_smoke.py`, `games_smoke.py` (desktop Chromium with the Luna shim `shim.js`), `kadr_pack.py` (the TV's `kadr_films` builder against a fake TMDB) |
| `tools/build_kadr_private.sh` | «Кадр» with your own TMDB key: a private `.ipk` outside the repository (`kadr/packs/README.md`) |

App ids are `com.duntik.lg.<folder without ->`, for example `com.duntik.lg.fiveletters`. The service is
`<app id>.hub`. Its port is the game's Samsung port (`tools/build_shell.py` PORTS, 8801–8825; LG Lab uses 8890). If
that port is taken, the service tries the next ones.

## How a game starts

- **No phones** (Five Letters): the package is the game page only, with no service.
- **With phones**: `index.html` is a loader. It shows the game's colour and calls `luna://<app id>.hub/start`. If the
  service answers with a LAN address, it opens `game/index.html` with `PARTY_URL = http://<TV IP>:<port>`.
  Otherwise it uses the cloud hub (`--cloud URL` at build time, or the launch parameter `{"cloud": "…"}`), and
  otherwise no hub (the remote-only modes still work). The launch parameter `{"hub": "auto|tv|cloud|off"}` forces
  the choice and is stored.
- `lg.js` holds a heartbeat subscription. Without one, `webos-service` exits about 5 s after its last call, so the
  subscription keeps the hub alive while the game is open. `lg.js` restarts the hub if it dies.
- **Keeping the TV awake** (as `shell/src/Awake.cs` on Samsung): every human action — a phone answer, button, vote,
  typing or aim, a new player (counted by the hub), a remote key or the Magic Remote — opens a 10-minute window
  (`common/lgawake.js`). Game events (a new screen on the phones), open phone streams and reconnects do not. Inside
  the window:
  1. **tvpower veto**: the page (client name = app id) and the service (`<app id>.hub`) are registered with
     `luna://com.webos.service.tvpower/power/registerScreenSaverRequest` (the calls of Kodi's webOS port, SDL-webOS,
     RetroArch and the YouTube ports). When the TV is about to start its screensaver it asks, and both answer
     `responseScreenSaverRequest {ack: false}`. Outside the window, or while the app is in the background, `ack: true`.
  2. **media keep-alive**: a muted, silent 320×180 black H.264 clip (`lg-awake.mp4`, 23 KB; WebM fallback for desktop
     tests) loops in a `<video>` over the whole window at opacity 0.01 under the page (LG: no screensaver during
     full-screen video). Started when the window opens, removed (decoder freed) when it closes or the app goes to the
     background. Off with the launch parameter `{"awakeMedia": false}` (stored; `true` or `""` undoes it) or
     `"keep_awake_media": false` in game.json.
  3. best effort: a screen Wake Lock where the engine has one, and a phone action while the TV's screensaver app is in
     front (`getForegroundAppInfo`) brings the game back with `webOSSystem.activate()` (another app is left alone).
  Ten minutes after the last human action all of it stops and the screensaver comes as usual. `appinfo.json` of the
  games has `screenSaverProperties.preferredType: 2` (OLED: 30-minute timeout, the OSD dimmed; `--ss-type 0` leaves it
  out); LG Lab has none. Every request, answer and state change is in the service log (`/lab/log`), and
  `curl http://<TV>:<port>/awake` shows the window, the humans by kind, the tvpower counters of the service and the
  page, and the clip. `game.json` `"keep_awake": false` turns it all off.
- Keys and the Magic Remote are handled by tvkit (`TV.platform === 'webos'`): Back 461, colour keys 403–406, the
  pointer, `cursorStateChange`. Exit uses `window.close()`.
- Titles: English in `appinfo.json`, Russian in `resources/ru/appinfo.json`.

## LG Lab (`com.duntik.lg.lab`)

LG Lab checks, on the real TV, which ways of connecting phones work. It shows a table on screen, writes a log, and
serves both at `http://<TV>:8890/lab/log` and `/lab/state`.

| Row | What it checks |
|---|---|
| Luna bridge, TV / webOS / Chromium | platform objects, model, webOS and firmware version, Chromium version |
| Service start (Node) | first call to the service: time, Node version, pid, uid, writable data folder |
| Hub listens on a LAN port, LAN IP | `0.0.0.0:8890`; the service's IP compared with the connection manager's |
| App → hub (127.0.0.1 / LAN IP) | round trips from the app page to its own service |
| Room + host stream on the TV hub | a room and the SSE stream; shows **QR A** |
| **A: phone → TV hub** | a phone on the Wi-Fi scans QR A (`/lab?r=CODE`): can it reach a port opened by a Developer Mode service? Measures TV→phone→TV, phone→TV→phone and a bare HTTP echo |
| Service stays alive | heartbeat messages, pid, restarts |
| Keep-alive without the app (Yellow) | 15 s without the subscription, then 15 s with an ActivityManager `keepAlive`: does the pid change? |
| Service self-test | binds on 0.0.0.0, 127.0.0.1, the LAN IP, ports 80 and 1023, an ephemeral port; outbound HTTP from Node |
| B: cloud hub (3 rows) | `/health` from the TV, a room on the cloud (**QR B** → `https://<cloud>/lab.html`), phone round trips |
| C: WebRTC | an RTCPeerConnection data channel inside the TV (loopback): open time, RTT, ICE candidate types |
| 17 Screensaver A: tvpower veto | OK starts a timed idle test (5 min; `{"ssmin": N}`): the app and the service answer every request `ack: false`, no clip |
| 18 Screensaver B: media keep-alive | OK starts the same test with tvpower answering `ack: true` and the invisible full-screen clip playing (frame rate and WebAudio checked) |
| control (Green) | nothing keeps the TV awake: when does its screensaver come by itself (the TV's timeout)? |
| localStorage, keys / pointer | storage survives restarts; every key code seen, pointer moves and clicks |

Keys: ▲▼ choose, OK runs a row again, Red runs everything again, Green runs the screensaver control test, Yellow runs
the keep-alive test, Blue shows the full log, Back twice exits. From a computer:
`curl 'http://<TV>:8890/lab/key?k=Red'` (Up, Down, OK, Back, Red, Green, Yellow, Blue; `TestA`, `TestB`, `TestC`,
`TestBtiny` (a 16 px clip, for comparison), `TestEnd` start and end the screensaver tests without touching the TV's timer;
`Min10` sets their length, stored).

Screensaver tests: a big box shows the countdown and then the verdict. A real remote key ends a test (it restarts the
TV's own timer). The app looks for the signs of a screensaver over it (focus lost, page hidden or not drawn, the
foreground app, the power state, the TV's requests); what you see counts too: if the screensaver came in test A or B,
that method does not work on this TV. Order: control first (expect the screensaver after ~2 min), then A, then B.

The log can also be read without approach A:
- `ares-launch … -p '{"log":"http://<computer>:8765"}'` with `python3 dance/tools/beacon_server.py --port 8765`;
- through the cloud room, with `python3 lg/lab/tools/cloud_log.py`.

## Install with ares-cli (Developer Mode)

1. On the TV: LG Content Store → **Developer Mode** → sign in with an LG developer account → **Dev Mode Status**
   on (the TV restarts) → **Key Server** on. Note the IP and the passphrase.
2. On the computer, on the same network:
   ```sh
   npm install -g @webos-tools/cli
   ares-setup-device --add tv --info "{'host':'TV_IP','port':'9922','username':'prisoner'}"
   ares-novacom --device tv --getkey          # enter the passphrase from the Developer Mode app
   ares-device -i -d tv                       # check: model, webOS version
   ```
3. Install and run:
   ```sh
   ares-install -d tv lg/dist/com.duntik.lg.lab.ipk
   ares-launch  -d tv com.duntik.lg.lab
   ares-launch  -d tv com.duntik.lg.lab -p '{"cloud":"https://party-hub.NAME.workers.dev","log":"http://MAC_IP:8765"}'
   for f in lg/dist/com.duntik.lg.*.ipk; do ares-install -d tv "$f"; done      # all games
   ares-inspect -d tv --app com.duntik.lg.lab --open                         # DevTools of the page
   ares-inspect -d tv --service com.duntik.lg.lab.hub --open                 # the Node service
   curl http://TV_IP:8890/lab/log
   ares-install -d tv --remove com.duntik.lg.lab
   ```
   webOS Dev Manager (GUI) installs the same `.ipk` files. Developer Mode lasts 1000 hours; see `kit/LG.md`.

## «Кадр» with frames (TMDB key)

The public `lg/dist/com.duntik.lg.kadr.ipk` has no key: the game works without frames and its setup screen says how
to add them. With your key (`{"api_key": "…"}` in a `kadr_config.json`):
```sh
lg/tools/build_kadr_private.sh ~/kadr_config.json     # -> ../lg-private/com.duntik.lg.kadr.ipk (outside the repository)
ares-install -d tv ../lg-private/com.duntik.lg.kadr.ipk
```
The service then builds the pack on the TV (about 15 minutes the first time, while the game is open; progress on the
setup screen), keeps it in its data folder and refreshes it daily. `lg/build.py --kadr-config` refuses other games,
`--no-package` and an `--out` inside the repository, and builds in a temporary folder that it removes.

## Build and test

```sh
python3 lg/build.py --all                 # needs ares-package (npm i -g @webos-tools/cli) and Pillow
python3 lg/build.py quiz --cloud https://party-hub.NAME.workers.dev --packs packs
python3 lg/build.py --all --no-package && python3 lg/tests/games_smoke.py && python3 lg/tests/lab_smoke.py
python3 lg/tests/kadr_pack.py              # «Кадр»: the TV's pack builder = kadr/packs/kadr_films.py (fake TMDB)
node lg/tests/awake_unit.js                # the keep-awake window and the clip (fake clock)
python3 lg/tests/awake_shim.py             # lg.js + service: simulated tvpower requests, acks, the clip, GET /awake
# the Party Hub suites against the service, under any Node:
cd party && PARTY_SERVER_CMD="node ../lg/service/main.js --port {port} --res . --state {state}" python3 tests/e2e.py
```
The service passes `party/tests/e2e.py` (169), `draw_test.py` (62), `next_test.py` (113) and `host_test.py` (64)
under Node 22, Node 8.12 and Node 0.12. The CI workflow starts the service under Node 8, 12 and 16 before building.

## Open questions (answered by LG Lab on the TV)

- Can a phone reach a port opened by a Developer Mode service (row *A: phone*)? LG staff on the forum: "webOS TV
  cannot be used as a server". If it cannot, build with `--cloud` and launch with `{"hub":"cloud"}`.
- Does a web app get `tvpower` screensaver requests, and does `ack: false` hold the screensaver off (LG Lab row 17)?
  Does the invisible full-screen clip hold it off (row 18)? SDL-webOS apps (ack: false) were reported to keep it
  away on C2/webOS 25 and C6/webOS 26; LG staff: the screensaver always runs except during full-screen video.
- How long does the service stay alive with the heartbeat, and is `keepAlive` honoured?
- ACG: `requiredACG` lists `activity.operation`, `network.query`, `systemconfig.query` and `deviceinfo.query`.
  It is enforced from webOS 27; on webOS 26 only when enforcement is switched on.
