// The variants: each can be switched on and off on its own, everything it does is logged with return codes,
// and nothing here may throw into the caller (one broken variant must not stop the run).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Tizen.NUI;
using Path = System.IO.Path;

namespace SleepLab
{
    class Variants
    {
        public readonly HashSet<string> On = new HashSet<string>();
        public readonly Dictionary<string, string> Info = new Dictionary<string, string>();   // short status per variant

        public Window Win;
        public IntPtr EcoreWindow;
        public string ResDir, AppId;
        public Remote Remote;
        public Action<string> Js = s => { };
        public Action<string, long> ExpectKey = (k, ms) => { };   // a key we send ourselves will arrive: do not treat it as the user's
        public Action InputSent = () => { };

        static bool initTried;
        /// <summary>screensaver_reset_timeout(); if it fails the first time, screensaver_init() once and again
        /// (the web player calls it without init, so init should not be needed). -999 = exception.</summary>
        public static int ResetTimeout()
        {
            int rc = -999;
            Log.Try("screensaver_reset_timeout", () => rc = Native.ScreensaverResetTimeout());
            if (rc != 0 && rc != -999 && !initTried)
            {
                initTried = true;
                int irc = -999;
                Log.Try("screensaver_init", () => irc = Native.ScreensaverInit());
                Log.W("screensaver_reset_timeout() -> " + rc + ": tried screensaver_init() -> " + irc);
                Log.Try("screensaver_reset_timeout", () => rc = Native.ScreensaverResetTimeout());
                Log.W("screensaver_reset_timeout() after init -> " + rc);
            }
            return rc;
        }

        long next2, next4, next8a, next8b, next8c, nextS1, nextS1m;
        const long EveryS = 30000;

        // ---------------------------------------------------------------- S: libcapi-screensaver (the TV's own screensaver library)
        bool OnS2()
        {
            int rc = -999;
            Log.Try("S2: screensaver_always_on", () => rc = Native.ScreensaverAlwaysOn(1));
            Log.W("S2: screensaver_always_on(1) -> " + Err(rc));
            Set("S2", "always_on(1) → " + Err(rc));
            return rc != -999;
        }

        /// <summary>Read-only: there is no getter for the timeout in libcapi-screensaver (only set_timeout), so
        /// nothing is changed; this logs what the TV's wrapper knows (its constants) and the auto-protection vconf key.</summary>
        void S3()
        {
            var t = TvSaver.Type;
            Log.W("S3: no getter for the screensaver timeout exists (capi: set_timeout only; the TV wrapper: SetTimeout only); nothing is changed");
            Log.W("S3: vconf db/menu/system/auto_protection_time -> " + Discovery.ReadKey("db/menu/system/auto_protection_time"));
            string def = "?";
            if (t != null) Log.Try("S3 fields", () => { var f = t.GetField("TargetDefaultTimeout", System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic); if (f != null) def = Convert.ToString(f.GetValue(null)); });
            Set("S3", "только чтение; TargetDefaultTimeout=" + def + ", auto_protection_time " + Discovery.ReadKey("db/menu/system/auto_protection_time"));
        }

        // ---------------------------------------------------------------- H: the window manager's screensaver hints
        readonly Dictionary<string, List<uint>> hintIds = new Dictionary<string, List<uint>>();
        bool OnHints(string id, params string[] hints)
        {
            var ids = new List<uint>();
            var notes = new List<string>();
            var supported = SupportedHints(Win);
            foreach (var h in hints)
            {
                uint hid = Win.AddAuxiliaryHint(h, "1");
                string v = "";
                Log.Try(id + ": read back", () => v = Win.GetAuxiliaryHintValue(hid));
                Log.W(id + ": AddAuxiliaryHint(" + h + ", 1) -> id " + hid + ", value now \"" + v + "\"" + (supported.Contains(h) ? "" : " (not in the supported list)"));
                if (hid != 0) ids.Add(hid);
                notes.Add(hid != 0 ? "id " + hid : "отказ");
            }
            hintIds[id] = ids;
            Set(id, string.Join(", ", notes));
            return ids.Count > 0;
        }

        void OffHints(string id)
        {
            if (!hintIds.TryGetValue(id, out var ids)) return;
            foreach (var hid in ids) Log.W(id + ": RemoveAuxiliaryHint(" + hid + ") -> " + Win.RemoveAuxiliaryHint(hid));
            hintIds.Remove(id);
        }
        const long Every8 = 60000, Every2 = 20000;

        void Set(string id, string s) { lock (Info) Info[id] = s; }
        public string Get(string id) { lock (Info) return Info.TryGetValue(id, out var s) ? s : ""; }

        public bool Enable(string id)
        {
            if (On.Contains(id)) return true;
            bool ok = false;
            Log.W("VARIANT " + id + " ON");
            try
            {
                switch (id)
                {
                    case "1": case "1r": ok = true; Set(id, "ничего не делаю"); break;
                    case "S1": nextS1 = 0; ok = true; break;
                    case "S1m": nextS1m = 0; ok = TvSaver.Type != null; if (!ok) Set(id, "нет обёртки ТВ"); break;
                    case "S2": ok = OnS2(); break;
                    case "S2m": { var r = TvSaver.Call("AlwaysOn", true); Set(id, "AlwaysOn(true): " + r); ok = TvSaver.Type != null; break; }
                    case "S3": S3(); ok = false; break;
                    case "H1": ok = OnHints(id, "wm.screensaver.exception"); break;
                    case "H2": ok = OnHints(id, "wm.screensaver.reset.allowed"); break;
                    case "H3": ok = OnHints(id, "wm.screensaver.reset.timeout.exception.hint"); break;
                    case "H*": ok = OnHints(id, "wm.screensaver.exception", "wm.screensaver.reset.allowed", "wm.screensaver.reset.timeout.exception.hint"); break;
                    case "2": ok = On2(); break;
                    case "3": ok = On3(); break;
                    case "3e": ok = On3e(); break;
                    case "4": ok = On4(); break;
                    case "5": ok = OnPlayer(id, "media/black.mp4", true); break;
                    case "5b": ok = OnPlayer(id, "media/silent.m4a", false); break;
                    case "6": ok = On6(); break;
                    case "7": Js("window.v7&&v7(true)"); Set(id, "видео в странице"); ok = true; break;
                    case "8a": ok = On8(id); break;
                    case "8b": ok = On8(id); break;
                    case "8c": ok = On8c(); break;
                    case "9v": ok = On9v(); break;
                    case "9": ok = On9(); break;
                }
            }
            catch (Exception e) { Log.W("VARIANT " + id + " ON failed: " + e.GetType().Name + ": " + e.Message); Set(id, "ошибка: " + e.GetType().Name); ok = false; }
            if (ok) On.Add(id);
            else Log.W("VARIANT " + id + ": nothing could be switched on");
            return ok;
        }

        public void Disable(string id)
        {
            if (!On.Remove(id)) return;
            Log.W("VARIANT " + id + " OFF");
            try
            {
                switch (id)
                {
                    case "2": Off2(); break;
                    case "S2": Log.Try("S2 off", () => Log.W("S2: screensaver_always_on(0) -> " + Err(Native.ScreensaverAlwaysOn(0)))); break;
                    case "S2m": TvSaver.Call("AlwaysOn", false); break;
                    case "H1": case "H2": case "H3": case "H*": OffHints(id); break;
                    case "3": Off3(); break;
                    case "3e": Log.W("3e: efl_util_set_window_screen_mode(DEFAULT) -> " + Native.EflUtilSetWindowScreenMode(EcoreWindow, Native.EFL_UTIL_SCREEN_MODE_DEFAULT)); break;
                    case "4": Off4(); break;
                    case "5": case "5b": OffPlayer(id); break;
                    case "6": es?.Dispose(); es = null; break;
                    case "7": Js("window.v7&&v7(false)"); break;
                    case "8c": Off8c(); break;
                    case "9v": Off9v(); break;
                    case "9": Off9(); break;
                }
            }
            catch (Exception e) { Log.W("VARIANT " + id + " OFF failed: " + e.GetType().Name + ": " + e.Message); }
            Set(id, "");
        }

        public void DisableAll() { foreach (var id in On.ToList()) Disable(id); }

        /// <summary>Periodic work of the variants that are on (UI thread, every 250 ms).</summary>
        public void Tick(long now)
        {
            if (On.Contains("2") && now >= next2)
            {
                next2 = now + Every2;
                Log.Try("2: keep rendering", () => Win.KeepRendering(30f));
                Log.Try("2: screen off mode", () => { if (Win.GetScreenOffMode() != ScreenOffMode.Never) Log.W("2: mode was reset to " + Win.GetScreenOffMode() + ", set again: " + Win.SetScreenOffMode(ScreenOffMode.Never)); });
            }
            if (On.Contains("4") && now >= next4)
            {
                next4 = now + Every2;
                Log.Try("4: display normal", () => Tizen.System.Display.State = Tizen.System.DisplayState.Normal);
                Log.Try("4: device_display_change_state", () => { int rc = Native.DeviceDisplayChangeState(0); if (rc != 0) Log.W("4: device_display_change_state(NORMAL) -> " + rc); });
            }
            if (On.Contains("8a") && now >= next8a) { next8a = now + Every8; SendKeyRemote("KEY_LEFT", "8a"); }
            if (On.Contains("8b") && now >= next8b)
            {
                next8b = now + Every8;
                bool ok = Remote.SendMove(moveSign, 0);
                moveSign = -moveSign;
                if (ok) InputSent();
                Set("8b", ok ? "мышь: отправлено " + DateTime.Now.ToString("HH:mm:ss") : "пульт не готов");
            }
            if (On.Contains("8c") && now >= next8c) { next8c = now + Every8; Generate8c(); }
            if (On.Contains("S1") && now >= nextS1)
            {
                nextS1 = now + EveryS;
                int rc = ResetTimeout();
                Log.W("S1: screensaver_reset_timeout() -> " + Err(rc));
                Set("S1", "reset_timeout → " + Err(rc) + " в " + DateTime.Now.ToString("HH:mm:ss"));
            }
            if (On.Contains("S1m") && now >= nextS1m)
            {
                nextS1m = now + EveryS;
                Set("S1m", "ResetTimeout → " + TvSaver.Call("ResetTimeout") + " в " + DateTime.Now.ToString("HH:mm:ss"));
            }
        }
        int moveSign = 1;

        // ---------------------------------------------------------------- 2: NUI window screen-off mode
        bool On2()
        {
            var before = Win.GetScreenOffMode();
            bool r = Win.SetScreenOffMode(ScreenOffMode.Never);
            var after = Win.GetScreenOffMode();
            Log.W("2: SetScreenOffMode(Never) -> " + r + " (mode " + before + " -> " + after + ")");
            Log.Try("2: KeepRendering", () => Win.KeepRendering(30f));
            next2 = Log.Ms + Every2;
            Set("2", "режим " + after + (r ? "" : " (ошибка)"));
            return true;
        }

        void Off2() => Log.W("2: SetScreenOffMode(Timout) -> " + Win.SetScreenOffMode(ScreenOffMode.Timout) + ", mode " + Win.GetScreenOffMode());

        // ---------------------------------------------------------------- 3: window auxiliary hints
        readonly List<uint> auxIds = new List<uint>();
        public static List<string> SupportedHints(Window w)
        {
            var list = new List<string>();
            uint n = w.GetSupportedAuxiliaryHintCount();
            for (uint i = 0; i < n; i++) list.Add(w.GetSupportedAuxiliaryHint(i));
            return list;
        }

        bool On3()
        {
            var hints = SupportedHints(Win);
            Log.W("3: supported auxiliary hints (" + hints.Count + "): " + string.Join(", ", hints));
            var pick = hints.Where(h => Regex.IsMatch(h, "idle|dpms|lcd|wake|sleep|awake", RegexOptions.IgnoreCase)).ToList();   // the screensaver hints are H1-H3 now
            foreach (var h in pick)
            {
                uint id = Win.AddAuxiliaryHint(h, "1");
                Log.W("3: AddAuxiliaryHint(" + h + ", 1) -> id " + id);
                if (id != 0) auxIds.Add(id);
            }
            Set("3", pick.Count == 0 ? "подходящих нет (" + hints.Count + ")" : "добавлено " + auxIds.Count + ": " + string.Join(",", pick));
            return auxIds.Count > 0;
        }

        void Off3()
        {
            foreach (var id in auxIds) Log.W("3: RemoveAuxiliaryHint(" + id + ") -> " + Win.RemoveAuxiliaryHint(id));
            auxIds.Clear();
        }

        // ---------------------------------------------------------------- 3e: efl_util screen mode on the native window
        bool On3e()
        {
            if (EcoreWindow == IntPtr.Zero) { Set("3e", "нет окна"); Log.W("3e: no native window handle"); return false; }
            // efl_util expects an Elementary (Evas) window; NUI has none, so this hands it the Ecore_Wl2 window. EFL
            // checks object ids, so the expected outcome is INVALID_PARAMETER; it is the last chance to reach the same
            // tizen_policy request through efl_util. Variant 2 makes that request through DALi.
            int rc = Native.EflUtilSetWindowScreenMode(EcoreWindow, Native.EFL_UTIL_SCREEN_MODE_ALWAYS_ON);
            int mode = -1, grc = -1;
            Log.Try("3e: get mode", () => grc = Native.EflUtilGetWindowScreenMode(EcoreWindow, out mode));
            Log.W("3e: efl_util_set_window_screen_mode(ALWAYS_ON) -> " + Err(rc) + "; get -> " + Err(grc) + " mode " + mode);
            Set("3e", "код " + Err(rc));
            return rc == 0;
        }

        // ---------------------------------------------------------------- 4: power locks
        bool lock4a, lock4b;
        bool On4()
        {
            lock4a = Log.Try("4: Power.RequestLock(DisplayNormal)", () => Tizen.System.Power.RequestLock(Tizen.System.PowerLock.DisplayNormal, 0));
            if (lock4a) Log.W("4: Power.RequestLock(DisplayNormal, 0) ok");
            int rc = -999;
            Log.Try("4: device_power_request_lock", () => rc = Native.DevicePowerRequestLock(Native.POWER_LOCK_DISPLAY, 0));
            Log.W("4: device_power_request_lock(DISPLAY, 0) -> " + Err(rc));
            lock4b = rc == 0;
            bool st = Log.Try("4: Display.State=Normal", () => { Log.W("4: display state " + Tizen.System.Display.State); Tizen.System.Display.State = Tizen.System.DisplayState.Normal; });
            int drc = -999;
            Log.Try("4: device_display_change_state", () => drc = Native.DeviceDisplayChangeState(0));
            Log.W("4: device_display_change_state(NORMAL) -> " + Err(drc));
            next4 = Log.Ms + Every2;
            Set("4", "lock " + (lock4a ? "ok" : "нет") + ", native " + Err(rc) + ", display " + Err(drc));
            return lock4a || lock4b || drc == 0 || st;
        }

        void Off4()
        {
            if (lock4a) Log.Try("4: ReleaseLock", () => Tizen.System.Power.ReleaseLock(Tizen.System.PowerLock.DisplayNormal));
            if (lock4b) Log.Try("4: device_power_release_lock", () => Log.W("4: device_power_release_lock -> " + Native.DevicePowerReleaseLock(Native.POWER_LOCK_DISPLAY)));
            lock4a = lock4b = false;
        }

        // ---------------------------------------------------------------- 5/5b: system player
        readonly Dictionary<string, Tizen.Multimedia.Player> players = new Dictionary<string, Tizen.Multimedia.Player>();

        bool OnPlayer(string id, string file, bool video)
        {
            string path = Path.Combine(ResDir, file);
            if (!File.Exists(path)) { Set(id, "нет файла"); Log.W(id + ": missing " + path); return false; }
            var p = new Tizen.Multimedia.Player();
            players[id] = p;
            p.ErrorOccurred += (s, e) => Log.W(id + ": player ERROR " + e.Error);
            p.PlaybackInterrupted += (s, e) => Log.W(id + ": player interrupted: " + e.Reason);
            p.PlaybackCompleted += (s, e) => Log.W(id + ": playback completed (looping should prevent this)");
            p.SetSource(new Tizen.Multimedia.MediaUriSource(path));
            if (video)
                Log.Try(id + ": display", () => { p.Display = new Tizen.Multimedia.Display(Win); Log.W(id + ": display on the NUI window"); });
            Log.Try(id + ": looping", () => p.IsLooping = true);
            Log.Try(id + ": muted", () => p.Muted = true);
            Set(id, "готовлю…");
            _ = Prepare(id, p);
            return true;
        }

        async Task Prepare(string id, Tizen.Multimedia.Player p)
        {
            try
            {
                long t0 = Log.Ms;
                await p.PrepareAsync();
                Log.W(id + ": prepared in " + (Log.Ms - t0) + " ms, state " + p.State);
                if (!players.ContainsValue(p)) { Log.W(id + ": switched off meanwhile"); return; }
                p.Start();
                Log.W(id + ": started, state " + p.State);
                Set(id, "играет");
            }
            catch (Exception e) { Log.W(id + ": " + e.GetType().Name + ": " + e.Message); Set(id, "ошибка: " + e.GetType().Name); }
        }

        void OffPlayer(string id)
        {
            if (!players.TryGetValue(id, out var p)) return;
            players.Remove(id);
            Log.Try(id + ": stop", () => { if (p.State == Tizen.Multimedia.PlayerState.Playing || p.State == Tizen.Multimedia.PlayerState.Paused) p.Stop(); });
            Log.Try(id + ": unprepare", () => { if (p.State != Tizen.Multimedia.PlayerState.Idle) p.Unprepare(); });
            Log.Try(id + ": dispose", () => p.Dispose());
            Log.W(id + ": player released");
        }

        // ---------------------------------------------------------------- 6: ESPlayer
        EsPlayer es;
        bool On6()
        {
            var sz = Win.WindowSize;
            es = new EsPlayer();
            bool ok = es.Start(Path.Combine(ResDir, "media/black.h264"), EcoreWindow, sz.Width > 0 ? sz.Width : 1920, sz.Height > 0 ? sz.Height : 1080, AppId);
            Set("6", ok ? "запущен" : "ошибка: " + es.Status);
            if (!ok) { es.Dispose(); es = null; }
            return ok;
        }
        public string EsStatus => es?.Status;

        // ---------------------------------------------------------------- 8a/8b: the TV's remote service
        bool On8(string id)
        {
            if (Remote == null || !Remote.IsReady) { Set(id, "пульт ТВ не разрешён"); Log.W(id + ": remote service not ready (" + Remote?.State + ")"); return false; }
            if (id == "8a") next8a = 0; else next8b = 0;   // the first one now
            return true;
        }

        void SendKeyRemote(string key, string id)
        {
            ExpectKey(KeyName(key), 4000);
            bool ok = Remote.SendKey(key);
            if (ok) InputSent();
            Set(id, ok ? "клавиша " + DateTime.Now.ToString("HH:mm:ss") : "пульт не готов");
        }

        public static string KeyName(string remoteKey)
        {
            switch (remoteKey)
            {
                case "KEY_LEFT": return "Left";
                case "KEY_RIGHT": return "Right";
                case "KEY_UP": return "Up";
                case "KEY_DOWN": return "Down";
                case "KEY_ENTER": return "Return";
                default: return remoteKey;
            }
        }

        // ---------------------------------------------------------------- 8c: input from inside the TV
        IntPtr gen = IntPtr.Zero;
        object vid;          // Tizen.TV.Application.Window.VirtualInputDevice, if it exists
        MethodInfo vidSend;
        object[] vidArgsDown, vidArgsUp;

        bool On8c()
        {
            var notes = new List<string>();
            Log.Try("8c: efl_util input generator", () =>
            {
                gen = Native.EflUtilInputInitializeGenerator(Native.EFL_UTIL_INPUT_DEVTYPE_KEYBOARD);
                int lr = -1;
                Log.Try("8c: get_last_result", () => lr = Native.GetLastResult());
                Log.W("8c: efl_util_input_initialize_generator(KEYBOARD) -> " + gen + ", last result " + Err(lr));
                notes.Add(gen != IntPtr.Zero ? "efl ok" : "efl " + Err(lr));
            });
            Log.Try("8c: VirtualInputDevice", () => { FindVirtualInput(); notes.Add(vidSend != null ? "VID ok" : "VID нет"); });
            next8c = 0;
            Set("8c", string.Join(", ", notes));
            return gen != IntPtr.Zero || vidSend != null;
        }

        void Generate8c()
        {
            if (gen != IntPtr.Zero)
            {
                ExpectKey("Left", 3000);
                int a = Native.EflUtilInputGenerateKey(gen, "Left", 1), b = Native.EflUtilInputGenerateKey(gen, "Left", 0);
                Log.W("8c: efl_util_input_generate_key(Left) -> " + Err(a) + "/" + Err(b));
                InputSent();
            }
            if (vidSend != null)
            {
                Log.Try("8c: VirtualInputDevice." + vidSend.Name, () =>
                {
                    ExpectKey("Left", 3000);
                    var r1 = vidSend.Invoke(vidSend.IsStatic ? null : vid, vidArgsDown);
                    object r2 = null;
                    if (vidArgsUp != null) r2 = vidSend.Invoke(vidSend.IsStatic ? null : vid, vidArgsUp);
                    Log.W("8c: VirtualInputDevice." + vidSend.Name + " -> " + r1 + (vidArgsUp != null ? " / " + r2 : ""));
                    InputSent();
                });
            }
            Set("8c", "отправлено " + DateTime.Now.ToString("HH:mm:ss"));
        }

        void FindVirtualInput()
        {
            Assembly asm = null;
            try { asm = Assembly.Load(new AssemblyName("Tizen.TV.Application.Window")); }
            catch (Exception e) { Log.W("8c: Assembly.Load(Tizen.TV.Application.Window): " + e.GetType().Name); }
            if (asm == null)
            {
                string f;
                lock (Discovery.TvAssemblies) f = Discovery.TvAssemblies.FirstOrDefault(p => Path.GetFileName(p).StartsWith("Tizen.TV.Application.Window", StringComparison.OrdinalIgnoreCase));
                if (f == null) { foreach (var root in new[] { "/usr/share/dotnet.tizen/framework", "/usr/share/dotnet.tizen/lib" }) { var c = Path.Combine(root, "Tizen.TV.Application.Window.dll"); if (File.Exists(c)) f = c; } }
                if (f != null) { Log.W("8c: loading " + f); asm = Assembly.LoadFrom(f); }
            }
            if (asm == null) { Log.W("8c: no Tizen.TV.Application.Window on this TV"); return; }
            Type[] types;
            try { types = asm.GetTypes(); } catch (ReflectionTypeLoadException e) { types = e.Types.Where(t => t != null).ToArray(); }
            foreach (var t in types)
            {
                Log.W("8c: type " + t.FullName + (t.IsEnum ? " = " + string.Join(",", Enum.GetNames(t).Take(400)) : ""));
                if (!t.IsEnum)
                    foreach (var m in t.GetMembers(BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static | BindingFlags.DeclaredOnly))
                        Log.W("8c:   " + Discovery.Describe(m));
            }
            var vt = types.FirstOrDefault(t => t.Name == "VirtualInputDevice");
            if (vt == null) { Log.W("8c: no VirtualInputDevice type"); return; }
            // construct: no arguments, or one string (a name), or one enum (a device class: keyboard if there is one)
            foreach (var ci in vt.GetConstructors())
            {
                var ps = ci.GetParameters();
                object[] args = null;
                if (ps.Length == 0) args = new object[0];
                else if (ps.Length == 1 && ps[0].ParameterType == typeof(string)) args = new object[] { "SleepLab" };
                else if (ps.Length == 1 && ps[0].ParameterType.IsEnum) args = new object[] { PickEnum(ps[0].ParameterType, "Keyboard", "Key", "Remote") };
                else if (ps.Length == 2 && ps[0].ParameterType == typeof(string) && ps[1].ParameterType.IsEnum) args = new object[] { "SleepLab", PickEnum(ps[1].ParameterType, "Keyboard", "Key", "Remote") };
                if (args == null) continue;
                try { vid = ci.Invoke(args); Log.W("8c: VirtualInputDevice created with " + Discovery.Describe(ci)); break; }
                catch (Exception e) { Log.W("8c: ctor " + Discovery.Describe(ci) + ": " + (e.InnerException ?? e).GetType().Name + ": " + (e.InnerException ?? e).Message); }
            }
            if (vid == null) { Log.W("8c: could not create VirtualInputDevice"); return; }
            // a method that sends a key: (KeyCode|string|int [, bool|int pressed])
            foreach (var m in vt.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static))
            {
                if (!Regex.IsMatch(m.Name, "send|key|generate|press|inject", RegexOptions.IgnoreCase)) continue;
                var ps = m.GetParameters();
                if (ps.Length < 1 || ps.Length > 2) continue;
                object key = null;
                var kt = ps[0].ParameterType;
                if (kt == typeof(string)) key = "Left";
                else if (kt.IsEnum) key = PickEnum(kt, "Left", "KeyLeft", "KEY_LEFT", "ArrowLeft");
                else if (kt == typeof(int)) key = 113;   // evdev code of Left (KEY_LEFT = 105 on Linux; X keycode 113)
                if (key == null) continue;
                if (ps.Length == 1) { vidSend = m; vidArgsDown = new[] { key }; vidArgsUp = null; }
                else if (ps[1].ParameterType == typeof(bool)) { vidSend = m; vidArgsDown = new[] { key, (object)true }; vidArgsUp = new[] { key, (object)false }; }
                else if (ps[1].ParameterType == typeof(int)) { vidSend = m; vidArgsDown = new[] { key, (object)1 }; vidArgsUp = new[] { key, (object)0 }; }
                else if (ps[1].ParameterType.IsEnum)
                {
                    vidSend = m;
                    vidArgsDown = new[] { key, PickEnum(ps[1].ParameterType, "Down", "Press", "Pressed") };
                    vidArgsUp = new[] { key, PickEnum(ps[1].ParameterType, "Up", "Release", "Released") };
                }
                if (vidSend != null) { Log.W("8c: will use " + Discovery.Describe(m)); break; }
            }
            if (vidSend == null) Log.W("8c: no usable send method on VirtualInputDevice");
        }

        static object PickEnum(Type t, params string[] names)
        {
            foreach (var n in names)
                foreach (var v in Enum.GetNames(t))
                    if (string.Equals(v, n, StringComparison.OrdinalIgnoreCase)) return Enum.Parse(t, v);
            foreach (var n in names)
                foreach (var v in Enum.GetNames(t))
                    if (v.IndexOf(n, StringComparison.OrdinalIgnoreCase) >= 0) return Enum.Parse(t, v);
            var all = Enum.GetValues(t);
            return all.Length > 0 ? all.GetValue(0) : null;
        }

        void Off8c()
        {
            if (gen != IntPtr.Zero) { Log.Try("8c: deinit", () => Log.W("8c: deinitialize -> " + Native.EflUtilInputDeinitializeGenerator(gen))); gen = IntPtr.Zero; }
            if (vid is IDisposable d) Log.Try("8c: dispose", d.Dispose);
            vid = null; vidSend = null;
        }

        // ---------------------------------------------------------------- 9v: vconf keys
        readonly List<(string key, bool isBool, int old)> vconfChanged = new List<(string, bool, int)>();
        static readonly Regex TimeWords = new Regex("time|delay|interval|min|sec|count|period", RegexOptions.IgnoreCase);

        bool On9v()
        {
            if (!Discovery.Done) { Set("9v", "поиск ещё идёт"); Log.W("9v: discovery not finished yet"); return false; }
            foreach (var key in Discovery.VconfKeys.ToList())
            {
                if (key.IndexOf("saver", StringComparison.OrdinalIgnoreCase) < 0) continue;
                Log.W("9v: " + key + " = " + Discovery.ReadKey(key));
                if (TimeWords.IsMatch(key)) { Log.W("9v: " + key + " looks like a time setting: not changed"); continue; }
                int v;
                if (Native.VconfGetInt(key, out v) == 0 && v == 1)
                {
                    int rc = Native.VconfSetInt(key, 0);
                    Log.W("9v: vconf_set_int(" + key + ", 0) -> " + rc + ", now " + Discovery.ReadKey(key));
                    if (rc == 0) vconfChanged.Add((key, false, v));
                }
                else if (Native.VconfGetBool(key, out v) == 0 && v != 0)
                {
                    int rc = Native.VconfSetBool(key, 0);
                    Log.W("9v: vconf_set_bool(" + key + ", false) -> " + rc + ", now " + Discovery.ReadKey(key));
                    if (rc == 0) vconfChanged.Add((key, true, v));
                }
            }
            Set("9v", vconfChanged.Count == 0 ? "нечего менять" : "изменено " + vconfChanged.Count);
            return vconfChanged.Count > 0;
        }

        void Off9v()
        {
            foreach (var (key, isBool, old) in vconfChanged)
                Log.Try("9v: restore " + key, () => Log.W("9v: restore " + key + " -> " + (isBool ? Native.VconfSetBool(key, old) : Native.VconfSetInt(key, old)) + ", now " + Discovery.ReadKey(key)));
            vconfChanged.Clear();
        }

        // ---------------------------------------------------------------- 9: calls of discovered functions
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int IntFn(int v);
        readonly List<Action> undo9 = new List<Action>();

        bool On9()
        {
            if (!Discovery.Done) { Set("9", "поиск ещё идёт"); Log.W("9: discovery not finished yet"); return false; }
            int calls = 0;
            foreach (var c in Discovery.CCandidates.ToList())
            {
                Log.Try("9: " + c.Name, () =>
                {
                    var lib = NativeLibrary.Load(c.Lib);
                    var fn = Marshal.GetDelegateForFunctionPointer<IntFn>(NativeLibrary.GetExport(lib, c.Name));
                    // webapis: SCREEN_SAVER_OFF = 0, SCREEN_SAVER_ON = 1; "disable…" functions get 1 (= yes, disable)
                    bool isSet = c.Name.IndexOf("set", StringComparison.OrdinalIgnoreCase) >= 0;
                    int arg = isSet ? 0 : 1;
                    Log.W("9: calling " + c.Name + "(" + arg + ") from " + c.Lib);
                    int r = fn(arg);
                    Log.W("9: " + c.Name + "(" + arg + ") -> " + r);
                    calls++;
                    if (isSet) undo9.Add(() => Log.W("9: undo " + c.Name + "(1) -> " + fn(1)));
                });
            }
            foreach (var m in Discovery.DbusCandidates.ToList())
            {
                Log.Try("9: dbus " + m.Name, () =>
                {
                    var conn = Native.GBusGetSync(m.Bus, IntPtr.Zero, out var err);
                    if (conn == IntPtr.Zero) { Log.W("9: bus: " + Native.TakeError(err)); return; }
                    bool negative = Regex.IsMatch(m.Name, "disable|inhibit|lock|off", RegexOptions.IgnoreCase);
                    string text = Args(m, negative ? "on" : "off");
                    string reply = Native.DbusCall(conn, m.Dest, m.Path, m.Iface, m.Name, m.InSig.Length > 0 ? "(" + m.InSig + ")" : null, text, 3000, out var cerr);
                    Log.W("9: dbus " + m.Dest + " " + m.Path + " " + m.Iface + "." + m.Name + text + " -> " + (reply ?? "ERROR " + cerr));
                    calls++;
                    if (!negative && m.InSig.Length > 0)
                        undo9.Add(() =>
                        {
                            string t2 = Args(m, "on");
                            Log.W("9: undo dbus " + m.Name + t2 + " -> " + (Native.DbusCall(conn, m.Dest, m.Path, m.Iface, m.Name, "(" + m.InSig + ")", t2, 3000, out var e2) ?? "ERROR " + e2));
                        });
                });
            }
            foreach (var mi in Discovery.ManagedCandidates.ToList())
            {
                Log.Try("9: .NET " + mi.Name, () =>
                {
                    var args = mi.GetParameters().Select(p => ManagedArg(p.ParameterType, false)).ToArray();
                    Log.W("9: calling " + mi.DeclaringType?.FullName + "." + mi.Name + "(" + string.Join(", ", args) + ")");
                    var r = mi.Invoke(null, args);
                    Log.W("9: -> " + (r ?? "void"));
                    calls++;
                    undo9.Add(() =>
                    {
                        var a2 = mi.GetParameters().Select(p => ManagedArg(p.ParameterType, true)).ToArray();
                        Log.W("9: undo " + mi.Name + "(" + string.Join(", ", a2) + ") -> " + (mi.Invoke(null, a2) ?? "void"));
                    });
                });
            }
            Set("9", calls == 0 ? "кандидатов нет" : "вызовов " + calls);
            return calls > 0;
        }

        static string Args(DbusMethod m, string want)
        {
            var parts = new List<string>();
            foreach (char t in m.InSig)
            {
                switch (t)
                {
                    case 'i': case 'u': parts.Add(want == "off" ? "0" : "1"); break;        // SCREEN_SAVER_OFF = 0
                    case 'b': parts.Add(want == "off" ? "false" : "true"); break;
                    case 's': parts.Add("'org.duntik.sleeplab'"); break;
                }
            }
            return parts.Count == 0 ? "()" : "(" + string.Join(", ", parts) + (parts.Count == 1 ? "," : "") + ")";
        }

        static object ManagedArg(Type t, bool on)
        {
            if (t == typeof(bool)) return on;
            if (t == typeof(int)) return on ? 1 : 0;
            if (t.IsEnum) return PickEnum(t, on ? "On" : "Off", on ? "Enable" : "Disable", on ? "ScreenSaverOn" : "ScreenSaverOff");
            return null;
        }

        void Off9()
        {
            foreach (var u in undo9) Log.Try("9: undo", u);
            undo9.Clear();
        }

        static string Err(int rc) => rc == 0 ? "0" : rc == -999 ? "исключение" : "0x" + rc.ToString("x");
    }
}
