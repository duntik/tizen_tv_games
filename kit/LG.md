# LG webOS — how the games run on an LG TV

Research notes for the kit's webOS target (December 2026). The owner's step-by-step guide in Russian is
`LG-INSTALL.md`. Nothing here has been run on a real LG TV yet; the kit is tested in Chromium with a webOS shim
(`tests/test_webos.py`).

## 1. Packaging (what `build.py --target webos` makes)

A webOS web app is a folder with `appinfo.json` + the web files, packed into an `.ipk`
([appinfo.json reference](https://webostv.developer.lge.com/develop/references/appinfo-json)).

`appinfo.json` written by the build:

| field | value | why |
|---|---|---|
| `id` | `com.duntik.<folder without ->` (or game.json `"webos_id"`) | lowercase letters, digits, `-` and `.` only; must not start with `com.palm`, `com.webos`, `com.lge`, `com.palmdts`; never changes later (an update = same id) |
| `version` | game.json version, padded to `X.Y.Z` | three numbers, no leading zeroes, each up to 9 digits |
| `type` / `main` | `web` / `index.html` | only `web` is allowed |
| `title`, `vendor` | game name (Russian), `duntik` | shown in the launcher |
| `icon` / `largeIcon` | `webos-icon-80.png` 80×80 / `webos-icon-130.png` 130×130 | resized from `src/icon.png` (Pillow) |
| `resolution` | `1920x1080` | web apps have no UHD; the kit's stage is 1920×1080 |
| `disableBackHistoryAPI` | `true` | the app receives Back (461) itself instead of the platform doing `history.back()` ([Back button guide](https://webostv.developer.lge.com/develop/guides/back-button)) |
| `handlesRelaunch` | `false` | launching the running app just shows it |
| `iconColor` | `#101114` | launcher tile background |
| `requiredACG` | `[]` | the games call no Luna services; `ares-package` 3.2.6 warns when the field is missing |
| `screenSaverProperties` | `{"preferredType": 2}` | kit 1.2: the only documented screensaver control for web apps ([Screensaver guide](https://webostv.developer.lge.com/develop/guides/screensaver)): OLED + webOS 5.0+ → 30-minute timeout, OSD dimmed. game.json `"keep_awake": false` leaves it out |

The `.ipk` is an `ar` archive with `debian-binary` (`2.0\n`), `control.tar.gz` (one `control` file) and
`data.tar.gz` (`usr/palm/applications/<id>/…` + `usr/palm/packages/<id>/packageinfo.json`). `build.py`
writes it in pure Python (no Node needed). Checked against `ares-package` 3.2.6 from `@webos-tools/cli`
(npm): same `ar` members in the same order, same `data.tar.gz` member list and identical file bytes, ustar
headers like ares; the only differences are cosmetic `control` fields (`Installed-Size`, `Maintainer`,
`Description`, `webOS-Packager-Version`). `ares-package` also accepted our `appinfo.json`. `ares-package`
minifies JS by default; we do not (the TV engines are fine with the plain ES5 sources).

## 2. Web engine

[Web API and web engine](https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine):
webOS TV 3.x (2016–17) Chromium 38, 4.x (2018–19) Chromium 53, 5.x (2020) 68, 6.x (2021) 79, 22: 87,
23: 94, 24: 108, 25: 120, 26: 132. (1.x/2.x are WebKit.) The kit's ES5 rule works everywhere; on Chromium 38
`event.isTrusted` does not exist, so the kit tells its own clicks from user clicks with a flag, not with
`isTrusted`.

## 3. Keys and remote

[Magic Remote guide](https://webostv.developer.lge.com/develop/guides/magic-remote):

| key | keyCode | kit |
|---|---|---|
| arrows / OK | 37–40 / 13 | same as Samsung |
| Back | 461 | `TV.KEY.BACK` (normalised) |
| Red / Green / Yellow / Blue | 403 / 404 / 405 / 406 | same codes as Samsung (colour keys only on some remotes, e.g. MR26GB; the standard IR remote has them) |
| Play / Pause / Stop / Rewind / Fast-forward | 415 / 19 / 413 / 412 / 417 | `TV.KEY.PLAY/PAUSE/STOP/REWIND/FASTFWD` (conventional remote only) |
| digits | 48–57 | same as Samsung (not listed by LG; standard DOM codes) |

No key registration is needed on webOS (Samsung's `tizen.tvinputdevice.registerKey` is skipped).
There is no Exit key event (the Home key leaves the app; the app is suspended, `visibilitychange` fires —
[app lifecycle](https://webostv.developer.lge.com/develop/guides/app-lifecycle-management)).

**Magic Remote modes.** Pointer mode works like a mouse (a cursor); pressing an arrow switches to 5-way
mode and hides the cursor; shaking the remote brings the cursor back; "all apps MUST also support 5-way
mode". `cursorStateChange` on `document` with `event.detail.visibility` (true/false) reports the cursor
([System UI visibility](https://webostv.developer.lge.com/develop/guides/system-ui-visibility); webOS 1.x
uses keyCodes 1536/1537 instead). The wheel scrolls in both modes.

What the kit does (`tvkit.js`, pointer layer, on when `TV.platform === 'webos'`):
- hover (a real `mousemove` with changed coordinates) focuses the focusable under the cursor — silently, and
  without auto-scrolling the list under the cursor; the first `mousemove` after load and events with
  unchanged coordinates (the engine's synthetic events after a DOM change) are ignored, so the cursor never
  steals the focus from the arrows;
- the focus stays on the last hovered element when the cursor moves to empty space; arrows continue from it;
- OK: LG does not document whether one OK press in pointer mode produces a `keydown 13`, a `click`, or both.
  The kit handles all three: in pointer mode the `keydown` activates the hovered element and the `click` that
  may follow within 1.5 s is swallowed; a `click` without a `keydown` activates normally. With the cursor over
  nothing, OK goes only to the screen's `onKey` (so «OK — дальше» screens still work) and the kit activates
  nothing;
- wheel → scrolls the `.tv-scroll` / `[data-scroll]` box under the cursor;
- `.tv-stage.tv-pointer` while the cursor is in use (hand cursor over focusables).

## 4. Back and exit

LG: on the first page Back should show an exit popup (webOS 6+) or go Home (≤5). An app with its own exit
popup must not call `webOS.platformBack()` but close itself with `window.close()`
([Back button guide](https://webostv.developer.lge.com/develop/guides/back-button)). The kit already has
«Выйти из игры?», so `TV.exit()` calls `window.close()`; if the page is still alive 0.4 s later it falls back
to `webOS.platformBack()` (only if webOSTV.js is present — we do not bundle it) or
`PalmSystem.platformBack()` / `webOSSystem.platformBack()`. LG's store rule "no own close button" applies to
store apps, not Developer Mode installs.

## 5. Storage

`localStorage` of a packaged app persists across restarts. When an app is removed — including the automatic
removal when Developer Mode expires — its data (records, statistics, saved hub address) is gone. Whether an
update installed over the same id keeps `localStorage` is not documented; Samsung keeps it, and webOS is
expected to (same id → same app data), but this is **unverified**.

## 6. Developer Mode — the facts

Official: [App Testing with Developer Mode App](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app).

- Needs a free **LG Developer account** (email ID) — it can be the owner's account on a friend's TV.
- Install **Developer Mode** from LG Content Store (search "Developer Mode"), sign in, switch **Dev Mode
  Status** on → the TV reboots. Turn **Key Server** on when adding the TV to a PC; the 6-character
  passphrase (case-sensitive) is shown in the app. The PC and the TV must be on the same network.
- **Session length: 1000 hours** (≈ 41 days). The old figure of 50 hours is outdated: LG staff on the
  official forum: "The maximum Developer Mode session time is now 1000 hours" and `ares-extend-dev` was
  removed in webOS CLI 3.0.0 ([forum](https://forum.webostv.developer.lge.com/t/whats-the-way-to-extend-dev-time-with-webos-cli/28033));
  webosbrew: "Developer Mode has a time limit of 1000 hours" ([webosbrew.org/devmode](https://www.webosbrew.org/devmode/)).
  The "50 hours" in older posts (e.g. [elis.nu, 2022](https://elis.nu/blog/2022/07/keeping-webos-developer-mode-alive-with-home-assistant/))
  is the old limit. The timer counts wall-clock time, not powered-on time (same blog).
- **Extending**: the **EXTEND** button in the Developer Mode app (TV on the network), only *before* it runs
  out: "If the session time runs out, you cannot extend the session time." From a PC on the same network:
  `ares-launch com.palmdts.devmode -p extend=true -d tv` (LG forum, above), or the **Renew session**
  button of webOS Dev Manager, which does exactly that Luna launch.
- **Expiry**: Developer Mode is switched off after the TV reboots with no time left (also after ten reboots
  without network), and then "the installed apps that you were using on Developer Mode are uninstalled". You
  are back at the Developer Mode login: sign in, switch it on again, reinstall the `.ipk` files (records are
  lost).

### Extending remotely, from the owner's home server (not on the friend's network)

webOS Dev Manager's **Info → Renew automatically… → Manual Setup** shows a URL
`https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=<token>`; the token is the content of
`/var/luna/preferences/devmode_enabled` on the TV ([dev-manager-desktop source](https://github.com/webosbrew/dev-manager-desktop):
`src/app/info/renew-script/`, `src-tauri/src/plugins/devmode.rs`). Calling it is LG-server-side only — the TV
need not be reachable or even on — so a home server anywhere can do it. Dev Manager's own generated renewal
script (current master, Dec 2026) is just: read the token over SSH (or from a cached copy), `curl` that URL,
expect `{"result":"success",…}`. `https://developer.lge.com/secure/CheckDevModeSession.dev?sessionToken=<token>`
returns the remaining time (`"errorMsg":"999:58:40"`).

Caveat, honestly: users reported that the URL answered success but the timer shown on the TV kept counting
down ([dev-manager-desktop #256](https://github.com/webosbrew/dev-manager-desktop/issues/256), and the 2022
blog above). Dev Manager now notes "Remaining time displaying on your TV will only update on boot", i.e. the
server-side session is reset and the TV picks it up at the next boot. So: use the URL weekly, check it with
`CheckDevModeSession`, and when visiting the friend press EXTEND anyway. The token probably changes when Dev
Mode is switched off and on again — re-copy it then (unverified).

Weekly job for the home server (cron, Proxmox LXC or anything with curl):

```sh
# /etc/cron.d/lg-devmode   — every Monday 04:17
17 4 * * 1  nobody  curl -fsS --max-time 20 "https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=PASTE_TOKEN" | grep -q '"success"' || echo "LG dev mode renewal failed" | logger -t lg-devmode
```

Check by hand: `curl -s "https://developer.lge.com/secure/CheckDevModeSession.dev?sessionToken=PASTE_TOKEN"`.
Keep the token private: anyone with it can keep — and see — that session.

Other options: the webosbrew homebrew app "Auto Dev Token Refresh" ([repo.webosbrew.org](https://repo.webosbrew.org/apps/com.pirate.refresh/))
renews from the TV itself (not evaluated here).

## 7. Installing from Windows

[webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) (webosbrew; Windows 10+ MSI from
[releases/latest](https://github.com/webosbrew/dev-manager-desktop/releases/latest)): add the TV without the
command line (IP + Key Server passphrase), **Apps → Install** picks one `.ipk` at a time (the file dialog does
not allow several), shows installed apps, remove/update; **Info** shows the remaining Dev Mode time,
**Renew session** and **Renew automatically…** (the URL above).

Alternative with Node.js: `npm install -g @webos-tools/cli`, then `ares-setup-device` (add the TV, user
`prisoner`, port 9922), `ares-novacom --device tv --getkey` (passphrase from the app), and
`for %f in (*.ipk) do ares-install -d tv "%f"` to install all at once.
