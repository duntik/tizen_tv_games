# LG webOS port

Work in progress. LG TVs (webOS) cannot run the C# shell of the Samsung builds, so every LG package is a web app
plus its own **JS service** (Node.js, started by the TV over the Luna bus) that runs the same Party Hub as the
Samsung shell (`lg/service`, a port of `shell/src/Hub.cs` / `party/server.py`, same API, same phone page).

| Folder | What |
|---|---|
| `service/` | the hub service: `hub.js` (rooms, views, events, drawings), `server.js` (HTTP, SSE, phone page, packs), `main.js` (Luna methods, or standalone with `--port`) |
| `common/lgbridge.js` | Luna calls without webOSTV.js, device info, launch params, screensaver (tvpower) |
| `lab/` | **LG Lab**, the test app: which ways of connecting phones work on this TV |
| `build.py` | builds `build/lg/<app id>/{app,service}` and packs them with `ares-package` into `lg/dist/` |
| `dist/` | the packages (committed by `.github/workflows/lg-build.yml`) |
| `tests/` | `lab_smoke.py` (Lab in desktop Chromium with a Luna shim); the party suites run against the service with `PARTY_SERVER_CMD` |

## Install (Developer Mode)

1. On the TV: LG Content Store → **Developer Mode** → sign in with an LG developer account → **Dev Mode Status** on
   (the TV restarts) → **Key Server** on; note the IP and the passphrase.
2. On the computer (same network), once: `npm install -g @webos-tools/cli`, then
   `ares-setup-device --add tv --info "{'host':'TV_IP','port':'9922','username':'prisoner'}"` and
   `ares-novacom --device tv --getkey` (enter the passphrase).
3. `ares-install -d tv lg/dist/com.duntik.lg.lab.ipk`, `ares-launch -d tv com.duntik.lg.lab`.
   With a cloud hub and a log receiver: `ares-launch -d tv com.duntik.lg.lab -p '{"cloud":"https://…","log":"http://MAC_IP:8765"}'`.
   Debug: `ares-inspect -d tv --app com.duntik.lg.lab --open` (web page), `ares-inspect -d tv --service com.duntik.lg.lab.hub` (Node).
   Logs: `curl http://TV_IP:8890/lab/log`, state `curl http://TV_IP:8890/lab/state`, keys `curl 'http://TV_IP:8890/lab/key?k=Red'`.
   webOS Dev Manager (GUI) installs the same `.ipk`.
