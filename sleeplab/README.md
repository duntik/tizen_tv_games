# Sleep Lab («Сон-тест»): what keeps the screensaver away

A **test app**, not a game, and not for publishing. On Samsung OLED TVs the screensaver comes about 2 minutes
after the last remote key press, and the TV settings cannot turn it off. In our party games people play on
their phones, so the TV thinks nobody is there. Web apps (.wgt) can call
`webapis.appcommon.setScreenSaver(SCREEN_SAVER_OFF)`, but our C# (NUI + WebView) games cannot. This app tries
every other technique, one at a time, under the same conditions as the games: a full-screen NUI window with
a WebView showing a page with a ticking clock.

- Package `org.duntik.sleeplab`, "Sleep Lab" / «Сон-тест» in the app list. Tizen 10, .NET 8.
- Built by `.github/workflows/sleeplab-build.yml` into `sleeplab/dist/SleepLab.tpk`.

## Variants

| # | What it does |
|---|---|
| 1 | Nothing: the baseline. It measures when the screensaver comes and checks that the app can see it. |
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
2. The first time, the TV asks whether to allow a remote-control connection. Choose **Разрешить** (Allow).
   The app then wakes the TV by itself after each screensaver, so the whole run needs nobody at the TV.
3. Choose **▶ Авто: начать** and press OK (or press the green key). Then do not touch the remote.
   - The baseline runs first (up to 4 min). Then come steps of about 2.5 min each: switch on, wait, and note
     whether the screensaver came. A step that holds is followed by a control wait with everything off.
   - With nothing holding, the whole run takes about 30 minutes. Each variant that holds adds about 5 minutes.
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
