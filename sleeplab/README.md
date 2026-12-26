# Sleep Lab («Сон-тест»): what keeps the screensaver away

A **test app**, not a game, and not for publishing. On Samsung OLED TVs the screensaver comes about 2 minutes
after the last remote key press, and the TV settings cannot turn it off. In our party games people play on
their phones, so the TV thinks nobody is there. Web apps (.wgt) can call
`webapis.appcommon.setScreenSaver(SCREEN_SAVER_OFF)`, but our C# (NUI + WebView) games cannot. This app tries
every other technique, one at a time, under the same conditions as the games: a full-screen NUI window with
a WebView showing a page with a ticking clock.

- Package `org.duntik.sleeplab`, "Sleep Lab" / «Сон-тест» in the app list. Tizen 10, .NET 8.
- Built by `.github/workflows/sleeplab-build.yml` into `sleeplab/dist/SleepLab.tpk`.

## Version 1.1.0 (v2)

What v1 found on the TV (QE65S99H, Tizen 10, 32-bit):

- The screensaver comes 121 s after the last key. The app sees it reliably as a window focus-out.
- Two things keep it away: **5** (system player) and **6** (ESPlayer). Variants 2, 3, 4, 5b and 9 do not.
- The TV has its own screensaver library, `/usr/lib/libcapi-screensaver.so` (capi-screensaver 0.0.45).
  The web player (`libwebapis_avplay.so`) calls `screensaver_reset_timeout()` "on every 30 sec" while it plays.
  The TV's .NET wrapper `Tizen.TV.Application.Window.Screensaver` gives the prototypes:
  `int screensaver_reset_timeout(void)`, `int screensaver_always_on(unsigned char)`,
  `int screensaver_override_reset(unsigned char)`, `int screensaver_init(void)`, `void screensaver_fini(void)`.
  There is no getter for the timeout.
- The window manager supports the hints `wm.screensaver.exception`, `wm.screensaver.reset.allowed` and
  `wm.screensaver.reset.timeout.exception.hint`.

What is new in v2:

- New variants: **S1** (`screensaver_reset_timeout()` every 30 s), **S2** (`screensaver_always_on(1)`) and
  **H1–H3, H\*** (the window manager's screensaver hints).
- Manual only: **S1m/S2m** (the same calls through the TV's .NET wrapper) and **S3** (read-only).
- **Auto runs unattended.** After each screensaver the app closes it itself. It tries, in order: `Screensaver.Reset()`,
  `screensaver_reset_timeout()`, `override_reset` + reset, then window Raise/Activate plus relaunching itself.
  The log says which one worked. Before every step, `screensaver_reset_timeout()` restarts the TV's timer,
  so every step starts equal. A screensaver less than 30 s into a step gives no verdict, and that step runs
  again at the end.
- Auto order: 1, 1r (a second baseline after a screensaver the app closed itself), S1, H1, H2, H3, H\*, S2, 7, 8a+8b,
  and 5 last as the known-good control. The others stay in manual mode.
- During Auto, OK only works on «Заставка была», and only from 20 s into a wait. Back stops the run.
- `/file?path=/usr/lib/…` (read-only, /usr/lib only) and `/ls?path=…`, to copy a TV library off for study.
- The remote service: v2 tries an ASCII name, the LAN address, port 8001 and no name. If all of these fail,
  the screen names the TV setting to change.

## Variants

| # | What it does |
|---|---|
| 1 | Nothing: the baseline. It measures when the screensaver comes and checks that the app can see it. |
| 1r | The baseline again, after a screensaver that the app closed itself. |
| S1 | `screensaver_reset_timeout()` every 30 s (libcapi-screensaver, what the web player does). |
| S1m | `Tizen.TV.Application.Window.Screensaver.ResetTimeout()` every 30 s (the TV's .NET wrapper, by reflection). |
| S2 | `screensaver_always_on(1)`, set back with `(0)`. |
| S2m | `Screensaver.AlwaysOn(true)` through the .NET wrapper. |
| S3 | Read-only: what can be read about the timeout. It changes nothing. |
| H1 / H2 / H3 / H\* | The window hints `wm.screensaver.exception`, `wm.screensaver.reset.allowed` and `wm.screensaver.reset.timeout.exception.hint`, each set to 1, then all three together. |
| 2 | `Window.SetScreenOffMode(Never)` and `KeepRendering`, set again every 20 s (DALi sends the Wayland `tizen_policy` screen-mode request). |
| 3 | Window auxiliary hints: all supported hints are logged, and any that mention screen/idle/saver/dpms/… are set to 1. |
| 3e | `efl_util_set_window_screen_mode(ALWAYS_ON)` with the NUI window's Ecore_Wl2 handle. efl_util expects an Elementary window, so this one is risky. It runs near the end. |
| 4 | `Power.RequestLock(DisplayNormal)`, the native `device_power_request_lock(DISPLAY)` and `Display.State = Normal` every 20 s. |
| 5 | `Tizen.Multimedia.Player`: a black, muted, looping 10-second video on the video plane. |
| 5b | `Tizen.Multimedia.Player`: silent looping audio, with no display. |
| 6 | Samsung's ESPlayer (`libesplusplayer.so`), the way OmegaTube plays video. It feeds a black H.264 stream in a loop. |
| 7 | A muted, looping HTML5 `<video>` in the page. |
| 8a | The TV's remote-control service (`wss://127.0.0.1:8002`, the one phone remote apps use) presses Left every 60 s. The app ignores the key. |
| 8b | The same service sends a pointer move every 60 s. |
| 8c | Key input from inside the TV: the efl_util input generator and Tizen.TV `VirtualInputDevice`, found by reflection. |
| 9v | vconf keys that mention "saver" (found by the discovery). Each one is read first. Only an on/off key is set to off, and it is put back when the variant is switched off. |
| 9 | Calls of the "set screensaver" functions found by the discovery: C exports, D-Bus methods and .NET methods. Risky, so it runs last. |

**Discovery** runs at start, in the background, and only reads. It looks at the dynamic symbols and strings of
libraries named like appcommon/screensaver/webapis/ss/power/display/avoc, at D-Bus service names and their
introspection, at the TV's .NET assemblies and at vconf keys. Everything it finds is logged.

## How to use

1. Install `sleeplab/dist/SleepLab.tpk` and start **Сон-тест**.
2. You can walk away: the app closes the screensaver itself.
   If the TV asks whether to allow a remote-control connection, choose **Разрешить** (Allow).
3. Choose **▶ Авто: начать** and press OK (or press the green key). Then do not touch the remote.
   - Each step that fails takes about 2.2 min. A step that holds takes about 4.7 min (151 s, then a control wait
     with everything off until the screensaver comes back).
   - The whole v2 run takes about 25–30 minutes.
   - If the app crashes in a step, start it again and choose **Авто: продолжить**. That step is marked
     «упало» and the run goes on with the next one.
4. Manual mode: ▲▼ chooses a variant, OK switches it on or off, and the red key (or the
   «Заставка была» row) marks that the screensaver came.
5. Results are shown on the screen, kept in the app's data folder (`results.txt`, `results.json`,
   `sleeplab-log.txt`) and served at `http://<TV>:8830/log` and `/state`.
   `http://<TV>:8830/key?k=Down` presses a key in the app from a computer.

## Development

```sh
dotnet run --project sleeplab/test/SleepTest.csproj          # offline tests (ELF reader, H.264, runner, HTTP)
dotnet build sleeplab/test/stubs/StubCheck.csproj            # type-check the whole app against Tizen stubs
```
A debug build that sends the log to a receiver on the home network: run the workflow with the input `log_url`.
The receiver can be `dance/tools/beacon_server.py`. That package is only a workflow artifact and is never committed.
