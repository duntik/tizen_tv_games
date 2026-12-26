// «Сон-тест» (Sleep Lab): a test app, not a game and never published. It finds out which technique keeps a
// Samsung OLED TV from showing its screensaver while a C# NUI + WebView app (like our party games) runs with
// nobody touching the remote. Same conditions as the games' shell: a full-screen NUI window with a WebView
// showing a local page (with a ticking clock). The variants (Variants.cs) can be switched on one by one with
// the remote, or run unattended ("Авто", Runner.cs). Every signal that could mean "the screensaver came" is
// logged and used for automatic detection: window focus/visibility, app pause/resume, the page's
// visibilitychange and heartbeat, Display.State, the foreground application.
//
// Log: data/sleeplab-log.txt and http://<TV>:8830/log. Results: data/results.json / results.txt, /state.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;
using Path = System.IO.Path;

namespace SleepLab
{
    public class App : NUIApplication, IHost
    {
        public const string Id = "org.duntik.sleeplab";
        public const string AppVersion = "1.1.0";
        public const int HttpPort = 8830;

        WebView web;
        TextLabel status;
        Window win;
        Variants vars;
        Runner runner;
        Remote remote;
        string dataDir, resDir, lanIp;
        float W = 1920, H = 1080;
        Tizen.NUI.Timer tick;
        bool changed = true, pageReady;
        long lastRender, lastSave, lastKeyMs, lastHeartbeatMs = -1, lastFgPoll, lastTvApiPoll;
        bool pageStalled;
        int sel;
        long backPressedMs = -99999;
        readonly List<(string key, long until)> expected = new List<(string, long)>();
        WebView.JavaScriptMessageHandler onMessage;
        static readonly object QLock = new object();
        static readonly Queue<Action> mainQ = new Queue<Action>();

        static void PostMain(Action a) { lock (QLock) mainQ.Enqueue(a); }

        // ---------------------------------------------------------------- start
        protected override void OnCreate()
        {
            base.OnCreate();
            dataDir = DirectoryInfo.Data;
            resDir = DirectoryInfo.Resource;
            Log.Init(dataDir);
            Log.W("start " + Id + " " + AppVersion + ", .NET " + Environment.Version + ", " + (IntPtr.Size * 8) + "-bit");
            Log.Try("config", () =>
            {
                var f = Path.Combine(resDir, "config.json");
                if (!File.Exists(f)) return;
                var cfg = JsonNode.Parse(File.ReadAllText(f));
                Beacon.Start((string)cfg?["log_url"]);
            });
            lanIp = FindLanIp();

            win = Window.Instance;
            win.BackgroundColor = new Color(0.04f, 0.05f, 0.07f, 1f);
            Size2D ws = win.WindowSize;
            if (ws.Width > 0) { W = ws.Width; H = ws.Height; }
            Log.W("window " + W + "x" + H + ", native id " + Safe(() => win.GetNativeId().ToString()));

            runner = new Runner(this);
            Log.Try("results", () =>
            {
                var f = Path.Combine(dataDir, "results.json");
                if (File.Exists(f)) runner.Load(JsonNode.Parse(File.ReadAllText(f)) as JsonObject);
            });

            Http.ResDir = resDir;
            Http.State = () => stateJson;
            Http.OnKey = k => PostMain(() => { Log.W("key from the web page: " + k); OnKeyName(k, true); });
            if (Http.Start(HttpPort, 5)) Log.W("http: http://" + (lanIp ?? "?") + ":" + Http.Port + "/ (log: /log, results: /state)");
            else Log.W("http failed: " + Http.Error);

            Log.Try("webview", CreateWeb);
            status = new TextLabel("Сон-тест")
            {
                TextColor = new Color(1f, 1f, 1f, 0.55f), PixelSize = 22 * H / 1080f,
                Position = new Position(24, H - 40 * H / 1080f), Size = new Size(W - 48, 36 * H / 1080f),
            };
            win.Add(status);

            win.KeyEvent += OnKey;
            Log.Try("focus event", () => win.FocusChanged += (s, e) => Signal(e.FocusGained ? "back" : "away", "window-focus-" + (e.FocusGained ? "in" : "out")));
            Log.Try("visibility event", () => win.VisibilityChanged += (s, e) => Signal(e.Visibility ? "back" : "away", "window-" + (e.Visibility ? "shown" : "hidden")));
            Log.Try("touch event", () => win.TouchEvent += (s, e) => Log.W("window touch/pointer event"));
            Log.Try("wheel event", () => win.WheelEvent += (s, e) => Log.W("window wheel event"));
            Log.Try("display event", () => Tizen.System.Display.StateChanged += (s, e) =>
                Signal(e.State == Tizen.System.DisplayState.Normal ? "back" : "away", "display-" + e.State));
            Log.Try("display state", () => Log.W("display state now " + Tizen.System.Display.State));
            Log.Try("app events", () =>
            {
                Tizen.Applications.ApplicationManager.ApplicationLaunched += (s, e) => Log.W("app launched: " + Ctx(e.ApplicationRunningContext));
                Tizen.Applications.ApplicationManager.ApplicationTerminated += (s, e) => Log.W("app terminated: " + Ctx(e.ApplicationRunningContext));
            });
            Log.Try("screen off mode", () => Log.W("window screen off mode now " + win.GetScreenOffMode()));
            Log.Try("aux hints", () => Log.W("window auxiliary hints: " + string.Join(", ", Variants.SupportedHints(win))));

            IntPtr ecore = IntPtr.Zero;
            Log.Try("ecore window", () =>
            {
                var m = typeof(Window).GetMethod("GetNativeWindowHandler", BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);
                if (m != null) ecore = (IntPtr)m.Invoke(win, null);
                Log.W("ecore window " + ecore);
            });
            // Red = «заставка была», Green = Авто: colour keys must be grabbed by a native app (shared mode)
            if (ecore != IntPtr.Zero)
                foreach (var k in new[] { "XF86Red", "XF86Green", "XF86Yellow", "XF86Blue" })
                    Log.Try("grab " + k, () => Log.W("key grab " + k + ": " + Native.WindowKeygrabSet(ecore, k, 0, 0, 0, 2)));

            remote = new Remote(dataDir, "Сон-тест") { LanIp = () => lanIp };
            vars = new Variants
            {
                Win = win, EcoreWindow = ecore, ResDir = resDir, AppId = Id, Remote = remote,
                Js = js => { if (web != null) Log.Try("js", () => web.EvaluateJavaScript(js)); },
                ExpectKey = (k, ms) => { lock (expected) expected.Add((k, Log.Ms + ms)); },
                InputSent = () => runner.InputSent(Log.Ms),
            };
            remote.Start();
            Discovery.Start();
            Log.Try("tv screensaver wrapper", () => Log.W("tvsaver: wrapper " + (TvSaver.Type != null ? "loaded" : "missing")));
            StartTvApiPoll();

            tick = new Tizen.NUI.Timer(250);
            tick.Tick += (s, e) => OnTick();
            tick.Start();
            Log.W("ready; results so far: " + runner.Summary());
        }

        static string Safe(Func<string> f) { try { return f(); } catch (Exception e) { return e.GetType().Name; } }

        static string Ctx(Tizen.Applications.ApplicationRunningContext c)
        {
            if (c == null) return "?";
            return Safe(() => c.ApplicationId) + " pid " + Safe(() => c.ProcessId.ToString()) + " " + Safe(() => c.State.ToString());
        }

        void CreateWeb()
        {
            var args = new[] { "sleeplab", "--autoplay-policy=no-user-gesture-required" };
            try { web = new WebView(args); } catch (Exception e) { Log.W("WebView(args): " + e.Message); web = new WebView(); }
            web.Position = new Position(0, 0);
            web.Size = new Size(W, H);
            web.Focusable = false;   // keys go to the window (our handler), as nothing in the page needs them
            SetProp(web.Settings, "JavaScriptEnabled", true);
            SetProp(web.Settings, "AutomaticImageLoadingAllowed", true);
            onMessage = OnPageMessage;
            Log.Try("bridge", () => web.AddJavaScriptMessageHandler("sleeplab", onMessage));
            web.PageLoadFinished += (s, e) => { pageReady = true; changed = true; Log.W("page loaded " + e.PageUrl); };
            Log.Try("console", () => web.ConsoleMessageReceived += (s, e) => Log.W("page console: " + e.ConsoleMessage.Text));
            win.Add(web);
            web.LoadUrl("http://127.0.0.1:" + (Http.Port > 0 ? Http.Port : HttpPort) + "/page.html");
        }

        static void SetProp(object o, string name, object value)
        {
            try
            {
                var p = o?.GetType().GetProperty(name);
                if (p != null && p.CanWrite) p.SetValue(o, value);
            }
            catch (Exception e) { Log.W("WebSettings." + name + ": " + e.Message); }
        }

        // ---------------------------------------------------------------- signals
        string lastAway = "";
        void Signal(string kind, string what)
        {
            long now = Log.Ms;
            Log.W("SIGNAL " + what + " (" + ((now - lastKeyMs) / 1000.0).ToString("0") + " s after the last key)");
            if (kind == "away") { lastAway = what; runner.Away(what, now); }
            else runner.Back(what, now);
            changed = true;
        }

        void OnPageMessage(string msg)
        {
            if (string.IsNullOrEmpty(msg)) return;
            if (msg.StartsWith("hb:"))
            {
                lastHeartbeatMs = Log.Ms;
                if (pageStalled) { pageStalled = false; Signal("back", "page-heartbeat-back"); }
                return;
            }
            if (msg == "vis:hidden") { Signal("away", "page-hidden"); return; }
            if (msg == "vis:visible") { Signal("back", "page-visible"); return; }
            if (msg.StartsWith("blur") || msg.StartsWith("focus")) { Log.W("page " + msg); return; }
            if (msg.StartsWith("v7:")) { lock (v7Lock) v7 = msg.Substring(3); Log.W("7: " + msg.Substring(3)); changed = true; return; }
            if (msg == "ready") { pageReady = true; changed = true; Log.W("page ready"); return; }
            Log.W("page: " + msg);
        }
        readonly object v7Lock = new object();
        string v7 = "";

        protected override void OnAppControlReceived(Tizen.Applications.AppControlReceivedEventArgs e)
        {
            Log.W("app control received (launched again, e.g. by our own dismiss attempt)");
            Signal("back", "app-control");
            base.OnAppControlReceived(e);
        }

        protected override void OnPause() { Log.W("app paused"); Signal("away", "app-paused"); base.OnPause(); }
        protected override void OnResume() { Log.W("app resumed"); Signal("back", "app-resumed"); base.OnResume(); }
        protected override void OnTerminate()
        {
            Log.W("terminate");
            SaveResults();
            Log.Try("variants off", () => vars.DisableAll());
            remote?.Stop();
            base.OnTerminate();
        }

        // which app is in front (every 3 s, off the UI thread)
        string lastFg = "";
        bool fgSeen;
        int fgBusy;
        void PollForeground()
        {
            if (Interlocked.Exchange(ref fgBusy, 1) == 1) return;
            Task.Run(async () =>
            {
                try
                {
                    var list = await Tizen.Applications.ApplicationManager.GetRunningApplicationsAsync();
                    var fg = list.Where(c => Safe(() => c.State.ToString()) == "Foreground").Select(c => Safe(() => c.ApplicationId)).OrderBy(x => x).ToList();
                    string s = string.Join(",", fg);
                    if (s != lastFg)
                    {
                        string was = lastFg;
                        var prev = was == "" ? new List<string>() : was.Split(',').ToList();
                        bool first = !fgSeen;
                        fgSeen = true;
                        lastFg = s;
                        PostMain(() =>
                        {
                            Log.W("foreground apps: [" + s + "] (was [" + was + "])");
                            if (first) return;
                            bool self = fg.Contains(Id), selfBefore = prev.Contains(Id);
                            var appeared = fg.Where(x => x != Id && !prev.Contains(x)).ToList();
                            if (!self && selfBefore) Signal("away", "foreground-lost" + (appeared.Count > 0 ? ":" + string.Join("+", appeared) : ""));
                            // another app in front while we stay in front: a popup or a service, not proof of a screensaver
                            else if (appeared.Count > 0) Log.W("SIGNAL (weak, not used) foreground+" + string.Join("+", appeared));
                            else if (self && !selfBefore) Signal("back", "foreground-self");
                            else if (self && prev.Count > fg.Count) Signal("back", "foreground-others-gone");
                        });
                    }
                }
                catch (Exception e) { PostMain(() => Log.W("foreground poll: " + e.GetType().Name + ": " + e.Message)); }
                finally { Interlocked.Exchange(ref fgBusy, 0); }
            });
        }

        // the TV's own device info (http://127.0.0.1:8001/api/v2/): logged when it changes (PowerState etc.)
        void StartTvApiPoll()
        {
            new Thread(() =>
            {
                var http = new HttpClient { Timeout = TimeSpan.FromSeconds(3) };
                string last = null;
                int fails = 0;
                while (true)
                {
                    try
                    {
                        var s = http.GetStringAsync("http://127.0.0.1:8001/api/v2/").GetAwaiter().GetResult();
                        string power = null;
                        try { power = (string)JsonNode.Parse(s)?["device"]?["PowerState"]; } catch { }
                        string key = power ?? s;
                        if (last == null) Log.W("tv api: " + (s.Length > 1500 ? s.Substring(0, 1500) : s));
                        else if (key != last) Log.W("tv api: PowerState " + last + " -> " + key);
                        last = key;
                    }
                    catch (Exception e) { if (fails++ < 3) Log.W("tv api: " + e.GetType().Name + ": " + e.Message); }
                    Thread.Sleep(10000);
                }
            }) { IsBackground = true, Name = "tvapi" }.Start();
        }

        // ---------------------------------------------------------------- keys
        void OnKey(object s, Window.KeyEventArgs e)
        {
            if (e.Key.State != Key.StateType.Down) return;
            OnKeyName(e.Key.KeyPressedName ?? "", false);
        }

        void OnKeyName(string name, bool fromWeb)
        {
            long now = Log.Ms;
            // keys we sent ourselves (remote service / input generator) are logged, not acted on
            if (!fromWeb)
                lock (expected)
                {
                    expected.RemoveAll(x => x.until < now);
                    int i = expected.FindIndex(x => x.key == name);
                    if (i >= 0)
                    {
                        Log.W("our own key " + name + " arrived in the app (" + (expected[i].until - now) + " ms before its time-out)");
                        expected.RemoveAt(i);
                        runner.Back("own-key-arrived", now);
                        return;
                    }
                }
            long sinceLast = now - lastKeyMs;
            lastKeyMs = now;
            Log.W("KEY " + name + (fromWeb ? " (web)" : "") + ", " + (sinceLast / 1000.0).ToString("0") + " s since the previous key");
            changed = true;
            if (!fromWeb && name != "XF86Red") runner.RealKey(name, now);
            var rows = Rows();
            switch (name)
            {
                case "Up": sel = (sel + rows.Count - 1) % rows.Count; break;
                case "Down": sel = (sel + 1) % rows.Count; break;
                case "Left": sel = (sel + rows.Count - 1) % rows.Count; break;
                case "Right": sel = (sel + 1) % rows.Count; break;
                case "Return": case "KP_Enter": case "Select":
                    var row = rows[Math.Min(sel, rows.Count - 1)];
                    // during Auto, OK only marks (the key that wakes the TV must not stop the run or switch things)
                    if (runner.Running && row.Kind != "mark") { Toast("Идёт Авто. Стоп — кнопка Назад"); break; }
                    Activate(row, now, sinceLast);
                    break;
                case "XF86Red": Mark(now, sinceLast); break;
                case "XF86Green": ToggleAuto(now, false); break;
                case "XF86Back": case "Escape": case "Back":
                    if (runner.Running) { runner.StopAuto(now, "Back key"); break; }
                    if (now - backPressedMs < 2500) { Quit(); break; }
                    backPressedMs = now;
                    Toast("Назад ещё раз — выход");
                    break;
            }
        }

        string toast = ""; long toastUntil;
        void Toast(string t) { toast = t; toastUntil = Log.Ms + 3000; changed = true; }

        class Row { public string Kind, Id, Label; }

        List<Row> Rows()
        {
            var r = new List<Row>
            {
                new Row { Kind = "auto", Label = runner.Running ? "■ Авто: остановить" : (runner.Queue.Count > 0 && runner.Ph != Runner.Phase.Done && runner.StepNo > 0 ? "▶ Авто: продолжить" : "▶ Авто: начать") },
                new Row { Kind = "mark", Label = "Заставка была (отметить)" },
            };
            foreach (var v in Runner.Variants) r.Add(new Row { Kind = "var", Id = v.Id, Label = v.Id + ". " + v.Title });
            if (runner.StepNo > 0 && !runner.Running) r.Add(new Row { Kind = "fresh", Label = "Авто заново (сбросить результаты)" });
            r.Add(new Row { Kind = "remote", Label = "Пульт ТВ: подключить заново" });
            r.Add(new Row { Kind = "exit", Label = "Выход" });
            return r;
        }

        void Activate(Row row, long now, long sinceLast)
        {
            switch (row.Kind)
            {
                case "auto": ToggleAuto(now, false); break;
                case "fresh": ToggleAuto(now, true); break;
                case "mark": Mark(now, sinceLast); break;
                case "remote": remote.Stop(); remote.Start(); Toast("Подключаюсь к пульту ТВ…"); break;
                case "exit": Quit(); break;
                case "var":
                    if (runner.Running) { Toast("Сначала остановите Авто"); break; }
                    if (vars.On.Contains(row.Id)) vars.Disable(row.Id);
                    else if (!vars.Enable(row.Id)) Toast("Не включился: " + vars.Get(row.Id));
                    manualSince = now;
                    break;
            }
        }
        long manualSince;

        void ToggleAuto(long now, bool fresh)
        {
            if (runner.Running) { runner.StopAuto(now, "user"); return; }
            vars.DisableAll();
            bool cont = !fresh && runner.Queue.Count > 0 && runner.StepNo > 0 && runner.Ph != Runner.Phase.Done;
            if (!cont) { runner.StepNo = 0; runner.Queue.Clear(); }
            runner.StartAuto(now, !cont);
            sel = 0;
        }

        void Mark(long now, long sinceLast)
        {
            if (runner.Running) { runner.Mark(now); return; }
            // manual mode: the screensaver came, measured from the key before this one
            double t = sinceLast / 1000.0;
            var on = vars.On.ToList();
            Log.W("MANUAL MARK: screensaver came, " + t.ToString("0") + " s after the previous key; on: " + (on.Count == 0 ? "nothing" : string.Join(",", on)) + "; last signal: " + (lastAway == "" ? "none" : lastAway));
            foreach (var id in on.Count == 0 ? new List<string> { "1" } : on)
            {
                var r = runner.R(id);
                r.Status = id == "1" ? "base" : "fail";
                r.Text = "заставка (вручную) ~" + t.ToString("0") + " с";
                r.Seconds = t;
            }
            Toast("Отмечено");
            changed = true;
        }

        void Quit()
        {
            Log.W("exit");
            Log.Try("variants off", () => vars.DisableAll());
            SaveResults();
            Exit();
        }

        // ---------------------------------------------------------------- IHost (the runner)
        public bool Enable(string id) => vars.Enable(id);
        public void Disable(string id) => vars.Disable(id);
        // v2: the app closes the screensaver itself (nobody needs to be at the TV). Each attempt is logged; the
        // runner logs which one brought the "back" signal.
        public bool CanDismiss => true;
        public int DismissAttempts => 4;
        public string Dismiss(int attempt)
        {
            string what;
            switch (attempt)
            {
                case 0:
                    what = "Screensaver.Reset() (.NET ТВ) → " + TvSaver.Call("Reset");
                    break;
                case 1:
                    {
                        int rc = Variants.ResetTimeout();
                        what = "screensaver_reset_timeout() → " + rc;
                        break;
                    }
                case 2:
                    {
                        int a = -999, b = -999, c = -999;
                        Log.Try("dismiss override", () => { a = Native.ScreensaverOverrideReset(1); b = Variants.ResetTimeout(); c = Native.ScreensaverOverrideReset(0); });
                        what = "override_reset(1) → " + a + ", reset_timeout → " + b + ", override_reset(0) → " + c;
                        break;
                    }
                default:
                    {
                        var parts = new List<string>();
                        Log.Try("dismiss raise", () => { win.Raise(); parts.Add("Raise"); });
                        Log.Try("dismiss activate", () => { win.Activate(); parts.Add("Activate"); });
                        Log.Try("dismiss appcontrol", () =>
                        {
                            var ac = new Tizen.Applications.AppControl { ApplicationId = Id, Operation = Tizen.Applications.AppControlOperations.Default };
                            Tizen.Applications.AppControl.SendLaunchRequest(ac);
                            parts.Add("AppControl");
                        });
                        what = "окно/запуск себя: " + string.Join("+", parts);
                        break;
                    }
            }
            if (remote != null && remote.IsReady)
            {
                vars.ExpectKey("Left", 6000);
                remote.SendKey("KEY_LEFT");
                what += " + пульт KEY_LEFT";
            }
            Log.W("dismiss attempt " + (attempt + 1) + ": " + what);
            return what;
        }

        /// <summary>Before every step: restart the TV's idle timer the way the web player does, so every step starts equal.</summary>
        public void StepStarting()
        {
            int rc = Variants.ResetTimeout();
            Log.W("step start: screensaver_reset_timeout() -> " + rc + " (timer restart for an equal start)");
            runner.InputSent(Log.Ms);
        }
        public void Changed() { changed = true; SaveResults(); }

        // ---------------------------------------------------------------- tick
        bool OnTick()
        {
            long now = Log.Ms;
            while (true)
            {
                Action a;
                lock (QLock) { if (mainQ.Count == 0) break; a = mainQ.Dequeue(); }
                try { a(); } catch (Exception e) { Log.W("queue: " + e.GetType().Name + ": " + e.Message); }
            }
            try { runner.Tick(now); } catch (Exception e) { Log.W("runner tick: " + e.GetType().Name + ": " + e.Message); }
            try { vars.Tick(now); } catch (Exception e) { Log.W("variants tick: " + e.GetType().Name + ": " + e.Message); }

            if (now - lastFgPoll > 3000) { lastFgPoll = now; PollForeground(); }
            // the page's heartbeat stopped: it is not being run (hidden / throttled)
            if (lastHeartbeatMs > 0 && !pageStalled && now - lastHeartbeatMs > 6000) { pageStalled = true; Signal("away", "page-heartbeat-stopped"); }

            if (now - lastRender > (changed ? 200 : 1000)) { lastRender = now; Render(now); changed = false; }
            if (now - lastSave > 30000) { lastSave = now; SaveResults(); }
            return true;
        }

        string stateJson = "{}";

        void Render(long now)
        {
            var rows = Rows();
            if (sel >= rows.Count) sel = rows.Count - 1;
            var jr = new JsonArray();
            for (int i = 0; i < rows.Count; i++)
            {
                var row = rows[i];
                var o = new JsonObject { ["label"] = row.Label, ["kind"] = row.Kind, ["sel"] = i == sel };
                if (row.Kind == "var")
                {
                    var r = runner.Results.TryGetValue(row.Id, out var rr) ? rr : null;
                    bool inStep = runner.Step != null && runner.Step.Contains(row.Id);
                    o["on"] = vars.On.Contains(row.Id);
                    o["running"] = inStep;
                    o["status"] = r?.Status ?? "";
                    o["result"] = r?.Text ?? "";
                    string info = vars.Get(row.Id);
                    if (row.Id == "7") lock (v7Lock) if (v7 != "" && vars.On.Contains("7")) info = v7;
                    o["info"] = info;
                    o["note"] = r?.Note ?? "";
                }
                jr.Add(o);
            }
            int left = runner.SecondsLeft(now);
            string remoteText = remote.State switch
            {
                Remote.St.Ready => "пульт ТВ: подключён",
                Remote.St.WaitingAllow => "пульт ТВ: нажмите «Разрешить» на экране телевизора",
                Remote.St.Connecting => "пульт ТВ: подключаюсь…",
                Remote.St.Denied => "пульт ТВ: запрещено (Настройки → Подключения → Диспетчер устройств)",
                Remote.St.Failed => remote.TimeOuts > 0
                    ? "пульт ТВ: телевизор сразу отклоняет. Настройки → Подключение → Диспетчер внешних устройств → Диспетчер подключения устройств: «Уведомление о доступе» включить, в «Список устройств» удалить «Сон-тест»/SleepLab, затем «Пульт ТВ: подключить заново»"
                    : "пульт ТВ: нет связи",
                _ => "пульт ТВ: выкл",
            };
            string line = runner.Running || runner.Ph == Runner.Phase.Done ? runner.Line : (vars.On.Count > 0 ? "Вручную: включено " + string.Join(", ", vars.On) + " · без клавиш " + ((now - lastKeyMs) / 1000) + " с" : "Выберите вариант или «Авто»");
            var st = new JsonObject
            {
                ["rows"] = jr,
                ["line"] = line,
                ["left"] = left,
                ["phase"] = runner.Ph.ToString(),
                ["step"] = Runner.StepName(runner.Step),
                ["remote"] = remoteText,
                ["remoteAsk"] = remote.State == Remote.St.WaitingAllow,
                ["discovery"] = Discovery.Status,
                ["addr"] = "http://" + (lanIp ?? "TV") + ":" + Http.Port + "/log",
                ["idle"] = (now - lastKeyMs) / 1000,
                ["toast"] = now < toastUntil ? toast : "",
                ["waitSec"] = runner.WaitSec,
                ["version"] = AppVersion,
            };
            stateJson = new JsonObject
            {
                ["ui"] = JsonNode.Parse(st.ToJsonString()),
                ["results"] = runner.Save(),
                ["discovery"] = Discovery.Status,
                ["remote"] = remote.State.ToString() + " " + remote.Detail,
                ["lastSignal"] = lastAway,
            }.ToJsonString();
            if (web != null && pageReady) Log.Try("render", () => web.EvaluateJavaScript("window.render&&render(" + st.ToJsonString() + ")"));
            status.Text = "Сон-тест " + AppVersion + " · " + line + (left >= 0 ? " · " + left + " с" : "") + " · " + remoteText + " · журнал: " + st["addr"];
        }

        void SaveResults()
        {
            try
            {
                var o = runner.Save();
                File.WriteAllText(Path.Combine(dataDir, "results.json"), o.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
                var sb = new StringBuilder();
                sb.AppendLine("Sleep Lab results " + DateTime.Now.ToString("yyyy-MM-dd HH:mm") + ", wait " + runner.WaitSec + " s");
                foreach (var v in Runner.Variants)
                {
                    var r = runner.Results.TryGetValue(v.Id, out var rr) ? rr : null;
                    sb.AppendLine(v.Id.PadRight(3) + " " + (r?.Status ?? "").PadRight(6) + " " + (r?.Text ?? "") + (string.IsNullOrEmpty(r?.Note) ? "" : "  [" + r.Note + "]") + "  — " + v.Note);
                }
                File.WriteAllText(Path.Combine(dataDir, "results.txt"), sb.ToString());
            }
            catch (Exception e) { Log.W("save results: " + e.Message); }
        }

        static string FindLanIp()
        {
            string best = null;
            try
            {
                foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up && ni.OperationalStatus != OperationalStatus.Unknown) continue;
                    foreach (var a in ni.GetIPProperties().UnicastAddresses)
                    {
                        if (a.Address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork || System.Net.IPAddress.IsLoopback(a.Address)) continue;
                        var ip = a.Address.ToString();
                        if (ip.StartsWith("169.254.")) continue;
                        if (best == null || ni.Name.StartsWith("eth") || ni.Name.StartsWith("wlan")) best = ip;
                    }
                }
            }
            catch { }
            return best;
        }

        static void Main(string[] args) => new App().Run(args);
    }
}
