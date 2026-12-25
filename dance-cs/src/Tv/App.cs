// «Let's Dance» / «Танцуем»: justdancenow.com full screen on a Samsung TV (Tizen 10, .NET 8, NUI WebView).
//
// Why a C# app instead of the .wgt: the site is loaded straight into the WebView as the real page of
// https://justdancenow.com (its own origin, cookies and WebSocket Origin), with the user agent set in
// the engine (HTTP header and scripts agree). The .wgt had to rebuild the page with XHR +
// document.write in a window of the app's own origin, which is the likely cause of both the slow start
// and the "Dance Room is having trouble connecting to the server" / "song failed to start" errors.
//
// Order of work in OnCreate is chosen for speed: the WebView is created and starts loading the site
// before anything else is built; the start screen is drawn above it while it loads.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;
using Path = System.IO.Path;

namespace TvDance
{
    public class App : NUIApplication
    {
        WebView web;
        Overlay ui;
        Settings st;
        string settingsPath, resDir, dataDir, helperTpl;
        string engineUa = "", appliedUa;
        float W = 1920, H = 1080;
        Tizen.NUI.Timer tick;
        readonly BackKey back = new BackKey();

        // page state
        bool pageFinished, siteLoadedOnce, diagMode, jsBridgeSeen, keysForwardedNote;
        long loadStartMs, finishedAtMs = -1, lastInjectMs = -99999, lastPollMs, backAskedMs = -1, firstProgressMs = -1, highProgressMs = -1;
        bool slowShown;
        int injectCount, consoleCount, loadNo;
        string roomCode, lastUrl;
        bool playing;
        string stateJson = "{}";
        long lastStateMs;

        // delegates handed to native code are kept here so the GC cannot collect them
        WebView.JavaScriptMessageHandler onMessage, onInjected, onBack, onPoll, onReport, onSiteErrReport;
        WebView.JavaScriptAlertCallback onAlert;
        WebView.JavaScriptConfirmCallback onConfirm;
        WebView.JavaScriptPromptCallback onPrompt;
        EventHandler<EventArgs> onFirstFrame;

        static bool Try(string what, Action a)
        {
            try { a(); return true; }
            catch (Exception e) { Log.W(what + ": " + e.GetType().Name + ": " + e.Message); return false; }
        }

        protected override void OnCreate()
        {
            base.OnCreate();
            dataDir = DirectoryInfo.Data;
            resDir = DirectoryInfo.Resource;
            Log.Init(dataDir);
            Log.W("start " + AppInfo.Id + " " + AppInfo.Version + ", .NET " + Environment.Version);
            settingsPath = Path.Combine(dataDir, "settings.json");
            st = Settings.Load(settingsPath);
            Strings.Lang = st.Lang;
            Log.W("settings " + st.ToJson().Replace("\n", " "));
            try { helperTpl = File.ReadAllText(Path.Combine(resDir, "tvd.js")); }
            catch (Exception e) { Log.W("tvd.js missing: " + e.Message); }

            Window win = Window.Instance;
            win.BackgroundColor = new Color(0.05f, 0.04f, 0.08f, 1f);
            Size2D ws = win.WindowSize;
            if (ws.Width > 0) { W = ws.Width; H = ws.Height; }

            // 1. the site starts loading first
            Try("webview", () => CreateWeb(win));
            // 2. our screens above it
            ui = new Overlay(win, W, H);
            ui.ShowSplash();
            if (web == null)
                ShowError("WebView: not created");

            // the WebView needs the focus for the remote, but not NUI's blue focus frame around it
            Try("focus frame", () => FocusManager.Instance.FocusIndicator = new View());
            if (web != null) Try("focus", () => FocusManager.Instance.SetCurrentFocusView(web));

            // keys: intercept (can keep Back away from the site); plain key events as a fallback
            if (!Try("intercept keys", () => win.InterceptKeyEvent += OnInterceptKey))
            {
                win.KeyEvent += OnKeyEvent;
                Log.W("keys: window key events (no intercept)");
            }

            Try("power lock", () => { Tizen.System.Power.RequestLock(Tizen.System.PowerLock.DisplayNormal, 0); Log.W("power lock: ok"); });

            if (st.LogServer) StartLogServer();

            tick = new Tizen.NUI.Timer(100);
            tick.Tick += (s, e) => OnTick();
            tick.Start();
            Log.W("create done in " + Log.Ms + " ms");
        }

        // ---------------------------------------------------------------- WebView
        void CreateWeb(Window win)
        {
            long t0 = Log.Ms;
            if (st.AutoplayFlag)
            {
                // the arguments reach the engine only if this is the first WebView of the process (it is)
                var args = new[] { "tvdance", "--autoplay-policy=no-user-gesture-required" };
                try { web = new WebView(args); Log.W("engine flags: " + string.Join(" ", args.Skip(1))); }
                catch (Exception e) { Log.W("WebView(args): " + e.GetType().Name + ": " + e.Message); web = null; }
            }
            if (web == null) web = new WebView();
            web.Position = new Position(0, 0);
            web.Size = new Size(W, H);
            web.Focusable = true;
            Log.W("webview created in " + (Log.Ms - t0) + " ms");

            Try("video hole", () =>
            {
                if (web.VideoHoleEnabled != st.VideoHole) web.VideoHoleEnabled = st.VideoHole;
                Log.W("video hole: " + web.VideoHoleEnabled);
            });
            ConfigureSettings();
            Try("context", () =>
            {
                var ctx = web.Context;
                ctx.CacheModel = WebContext.CacheModelType.PrimaryWebBrowser;
                ctx.CacheEnabled = true;
                Log.W("context: cache " + ctx.CacheModel + " enabled=" + ctx.CacheEnabled + ", app type " + ctx.AppType + ", proxy " + (ctx.ProxyUrl ?? "-"));
            });
            Try("cookies", () =>
            {
                // keep the site's cookies between starts (consent choice, session): no banner every time
                web.CookieManager.SetPersistentStorage(Path.Combine(dataDir, "cookies.db"), WebCookieManager.CookiePersistentStorageType.SqlLite);
                Log.W("cookies: persistent, policy " + web.CookieManager.CookieAcceptPolicy);
            });
            Try("user agent", () => { engineUa = web.UserAgent ?? ""; Log.W("engine UA: " + engineUa); ApplyAgent(); });
            Try("language header", ApplyLangHeader);

            onMessage = OnPageMessage;
            Try("bridge", () => web.AddJavaScriptMessageHandler("tvd", onMessage));
            Try("dialogs", RegisterDialogs);

            web.PageLoadStarted += OnLoadStarted;
            web.PageLoading += OnLoading;
            web.PageLoadFinished += OnLoadFinished;
            web.PageLoadError += OnLoadError;
            Try("url event", () => web.UrlChanged += OnUrlChanged);
            Try("console event", () => web.ConsoleMessageReceived += OnConsole);
            onFirstFrame = (s, e) =>
            {
                Log.W("first frame drawn, " + (Log.Ms - loadStartMs) + " ms after load start");
                Try("frame event off", () => web.FrameRendered -= onFirstFrame);
            };
            Try("frame event", () => web.FrameRendered += onFirstFrame);

            win.Add(web);
            if (!NetworkUp()) Log.W("network: no interface is up (loading anyway)");
            LoadSite("start");
        }

        static bool NetworkUp()
        {
            try { return NetworkInterface.GetIsNetworkAvailable(); } catch { return true; }
        }

        // WebView.Settings properties differ between Tizen versions: set them by name, log what exists.
        void ConfigureSettings()
        {
            object s = null;
            Try("settings", () => s = web.Settings);
            if (s == null) return;
            var props = s.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance);
            Log.W("WebSettings: " + string.Join(", ", props.Select(p =>
            {
                string v = "?";
                try { if (p.CanRead && p.GetIndexParameters().Length == 0) v = Convert.ToString(p.GetValue(s)); } catch { }
                return p.Name + "=" + v;
            })));
            SetProp(s, "JavaScriptEnabled", true);
            SetProp(s, "AutomaticImageLoadingAllowed", true);
            SetProp(s, "MixedContentsAllowed", true);
            SetProp(s, "TextAutosizingEnabled", false);      // desktop layout as designed, no font inflation
            SetProp(s, "KeypadWithoutUserActionUsed", false); // no on-screen keyboard when a script focuses a field
            SetProp(s, "ZoomForced", false);
            SetProp(s, "SpatialNavigationEnabled", st.Remote == "site");
        }

        static void SetProp(object o, string name, object value)
        {
            try
            {
                var p = o.GetType().GetProperty(name);
                if (p == null || !p.CanWrite) { Log.W("WebSettings." + name + ": not here"); return; }
                p.SetValue(o, value);
            }
            catch (Exception e) { Log.W("WebSettings." + name + ": " + e.GetType().Name + " " + e.Message); }
        }

        void ApplyAgent()
        {
            var ua = Agents.For(st.Agent, engineUa);
            if (ua != null) web.UserAgent = ua;
            else if (appliedUa != null && !string.IsNullOrEmpty(engineUa)) web.UserAgent = engineUa;
            appliedUa = ua;
            Log.W("site sees (" + st.Agent + "): " + (web.UserAgent ?? "?"));
        }

        void ApplyLangHeader()
        {
            try { web.RemoveCustomHeader("Accept-Language"); } catch { }
            string v = st.Lang == "ru" ? "ru-RU,ru;q=0.9,en;q=0.7" : "en-US,en;q=0.9";
            Log.W("Accept-Language " + v + ": " + web.AddCustomHeader("Accept-Language", v));
        }

        void RegisterDialogs()
        {
            // a site alert()/confirm() must be answered or its scripts wait; answer on the next tick
            onAlert = m => { Log.W("site alert: " + m); MainQueue.Post(() => { ui.Toast(m, 6000, Log.Ms); Try("alert reply", () => web.JavaScriptAlertReply()); }); };
            onConfirm = m => { Log.W("site confirm (answered OK): " + m); MainQueue.Post(() => Try("confirm reply", () => web.JavaScriptConfirmReply(true))); };
            onPrompt = (m, d) => { Log.W("site prompt: " + m); MainQueue.Post(() => Try("prompt reply", () => web.JavaScriptPromptReply(d ?? ""))); };
            web.RegisterJavaScriptAlertCallback(onAlert);
            web.RegisterJavaScriptConfirmCallback(onConfirm);
            web.RegisterJavaScriptPromptCallback(onPrompt);
        }

        void LoadSite(string why)
        {
            if (web == null) return;
            loadNo++;
            diagMode = false;
            pageFinished = false;
            finishedAtMs = -1; firstProgressMs = -1; highProgressMs = -1;
            slowShown = false;
            injectCount = 0; consoleCount = 0;
            roomCode = null; playing = false;
            loadStartMs = Log.Ms;
            if (ui != null) { ui.HideError(); ui.HideRoom(); ui.ShowSplash(); }
            Log.W("load #" + loadNo + " " + AppInfo.Site + " (" + why + ")");
            web.LoadUrl(AppInfo.Site);
        }

        void LoadDiag()
        {
            if (LogServer.Port == 0) { ui.Toast("Log server is off / журнал выключен", 4000, Log.Ms); return; }
            diagMode = true;
            ui.HideRoom();
            string url = "http://127.0.0.1:" + LogServer.Port + "/diag.html?lang=" + st.Lang + "&v=" + AppInfo.Version +
                         "&flag=" + st.AutoplayFlag + "&hole=" + st.VideoHole + "&agent=" + st.Agent;
            Log.W("browser check: " + url);
            web.LoadUrl(url);
        }

        static bool IsSite(string url)
        {
            try { var h = new Uri(url).Host; return h == "justdancenow.com" || h.EndsWith(".justdancenow.com"); } catch { return false; }
        }

        // ---------------------------------------------------------------- page events
        void OnLoadStarted(object s, WebViewPageLoadEventArgs e)
        {
            Log.W("page load started " + e.PageUrl + " (+" + (Log.Ms - loadStartMs) + " ms)");
        }

        void OnLoading(object s, WebViewPageLoadEventArgs e)
        {
            if (firstProgressMs < 0) { firstProgressMs = Log.Ms; Log.W("first progress +" + (Log.Ms - loadStartMs) + " ms"); }
            // inject as early as the new document exists; repeated calls are no-ops in the page
            if (Log.Ms - lastInjectMs > 400) Inject("progress");
        }

        void OnLoadFinished(object s, WebViewPageLoadEventArgs e)
        {
            Log.W("page load finished " + e.PageUrl + " (+" + (Log.Ms - loadStartMs) + " ms), title \"" + SafeTitle() + "\"");
            pageFinished = true;
            if (finishedAtMs < 0) finishedAtMs = Log.Ms;
            if (IsSite(e.PageUrl ?? web.Url)) siteLoadedOnce = true;
            Inject("finished");
        }

        void OnLoadError(object s, WebViewPageLoadErrorEventArgs e)
        {
            string url = "?", desc = "?"; string code = "?", type = "?";
            bool canceled = false;
            Try("load error args", () =>
            {
                var er = e.PageLoadError;
                url = er.Url; desc = er.Description; code = er.Code.ToString(); type = er.Type.ToString();
                canceled = er.Code == WebPageLoadError.ErrorCode.Canceled;
            });
            Log.W("page load ERROR " + code + " (" + type + ") " + desc + " " + url);
            if (canceled) return;
            // only the page itself (not an ad or a picture) and only before it was shown
            if (!pageFinished && (diagMode || IsSite(url) || url == AppInfo.Site))
                ShowError(code + " " + desc);
        }

        void OnUrlChanged(object s, WebViewUrlChangedEventArgs e)
        {
            if (e.NewPageUrl == lastUrl) return;
            lastUrl = e.NewPageUrl;
            Log.W("url " + e.NewPageUrl);
            Inject("url");
        }

        void OnConsole(object s, WebViewConsoleMessageReceivedEventArgs e)
        {
            Try("console", () =>
            {
                var m = e.ConsoleMessage;
                if (m.Level != WebConsoleMessage.SeverityLevel.Error && m.Level != WebConsoleMessage.SeverityLevel.Warning) return;
                if (consoleCount++ > 300) return;
                Log.W("console " + m.Level + ": " + m.Text + " @" + m.Source + ":" + m.Line);
            });
        }

        string SafeTitle() { try { return web.Title; } catch { return "?"; } }

        void Inject(string why)
        {
            if (web == null || helperTpl == null || diagMode) return;
            lastInjectMs = Log.Ms;
            var cfg = new JsonObject
            {
                ["lang"] = st.Lang, ["remote"] = st.Remote, ["agent"] = st.Agent,
                ["platform"] = Agents.Platform(st.Agent), ["version"] = AppInfo.Version,
            };
            string js = helperTpl.Replace("__CFG__", cfg.ToJsonString());
            if (onInjected == null)
                onInjected = r =>
                {
                    if (Unq(r) == "new") { injectCount++; Log.W("helper injected (" + injectCount + ") +" + (Log.Ms - loadStartMs) + " ms"); }
                };
            Try("inject " + why, () => web.EvaluateJavaScript(js, onInjected));
        }

        /// <summary>EvaluateJavaScript results may come quoted (JSON) or bare.</summary>
        static string Unq(string r)
        {
            if (r == null) return "";
            r = r.Trim();
            if (r.Length >= 2 && r[0] == '"')
            {
                try { return JsonSerializer.Deserialize<string>(r); } catch { return r.Trim('"'); }
            }
            return r;
        }

        // ---------------------------------------------------------------- messages from the page
        void OnPageMessage(string msg)
        {
            jsBridgeSeen = true;
            Handle(msg);
        }

        void Handle(string msg)
        {
            if (string.IsNullOrEmpty(msg)) return;
            int i = msg.IndexOf(':');
            string kind = i > 0 ? msg.Substring(0, i) : msg, rest = i > 0 ? msg.Substring(i + 1) : "";
            switch (kind)
            {
                case "log": Log.W("page: " + rest); break;
                case "room":
                    if (rest != roomCode)
                    {
                        roomCode = rest;
                        Log.W("room number " + rest + " (+" + (Log.Ms - loadStartMs) + " ms after load start)");
                        if (!playing && !ui.MenuUp && !ui.ErrorUp) ui.ShowRoom(rest, 15000, Log.Ms);
                    }
                    break;
                case "playing":
                    playing = rest == "1";
                    Log.W(playing ? "video playing" : "video stopped");
                    if (playing) ui.HideRoom();
                    break;
                case "sound":
                    Log.W("sound " + rest);
                    ui.Toast(Strings.Get(rest == "on" ? "t.soundOn" : "t.sound"), rest == "on" ? 2500 : 9000, Log.Ms);
                    break;
                case "ext": ui.Toast(Strings.Get("t.external"), 4000, Log.Ms); break;
                case "keys":
                    if (!keysForwardedNote) { keysForwardedNote = true; Log.W("the page did not get a remote key itself; forwarded keys are used (no user gesture for sound)"); }
                    break;
                case "siteerr":
                    Log.W("SITE TEXT: " + rest);
                    if (onSiteErrReport == null) onSiteErrReport = r => Log.W("report at site text: " + Unq(r));
                    Try("report", () => web.EvaluateJavaScript("window.__tvd?__tvd.report():'{}'", onSiteErrReport));
                    break;
                case "diag":
                    LogServer.LastDiag = rest;
                    Log.W("browser check: " + rest);
                    break;
                default: Log.W("page says " + msg); break;
            }
        }

        // ---------------------------------------------------------------- keys
        bool OnInterceptKey(object s, Window.KeyEventArgs e) => HandleKey(e.Key);
        void OnKeyEvent(object s, Window.KeyEventArgs e) => HandleKey(e.Key);

        /// <returns>true = used here, the WebView does not get it</returns>
        bool HandleKey(Key key)
        {
            string name = key.KeyPressedName ?? "";
            bool down = key.State == Key.StateType.Down, up = key.State == Key.StateType.Up;
            if (name == "XF86Back" || name == "Escape")
            {
                var act = down ? back.Down(Log.Ms) : up ? back.Up(Log.Ms) : BackKey.Act.None;
                DoBack(act);
                return true;
            }
            if (name == "XF86Exit") return false;
            if (ui.ErrorUp) { if (down) ErrorKey(name); return true; }
            if (ui.MenuUp) { if (down) MenuKey(name); return true; }
            if (ui.SplashUp) return true;     // nothing to drive yet
            if (down) Forward(name);
            return false;
        }

        void Forward(string name)
        {
            if (web == null || diagMode) return;
            if (name != "Left" && name != "Right" && name != "Up" && name != "Down" && name != "Return" && name != "KP_Enter" && name != "Select") return;
            Try("forward key", () => web.EvaluateJavaScript("window.__tvd&&__tvd.fwd(" + JsonSerializer.Serialize(name) + ")"));
        }

        void SimKey(string name)
        {
            Log.W("key from the log page: " + name);
            if (name == "XF86Back" || name == "Back") { DoBack(BackKey.Act.Short); return; }
            if (ui.ErrorUp) { ErrorKey(name); return; }
            if (ui.MenuUp) { MenuKey(name); return; }
            Forward(name);
        }

        void DoBack(BackKey.Act act)
        {
            if (act == BackKey.Act.None) return;
            if (act == BackKey.Act.Long) { Log.W("Back held: exit"); Quit(); return; }
            if (ui.ErrorUp) { Log.W("Back on the error screen: exit"); Quit(); return; }
            if (ui.MenuUp) { CloseMenu(); return; }
            if (ui.SplashUp || web == null) { OpenMenu(); return; }
            if (diagMode) { LoadSite("back from the browser check"); return; }
            // let the page close its own things first; nothing to close = our menu
            backAskedMs = Log.Ms;
            if (onBack == null)
                onBack = r =>
                {
                    if (backAskedMs < 0) return;
                    backAskedMs = -1;
                    var v = Unq(r);
                    if (v == "ui" || v == "dialog") Log.W("Back closed: " + v);
                    else OpenMenu();
                };
            if (!Try("back", () => web.EvaluateJavaScript("window.__tvd?__tvd.back():'none'", onBack))) { backAskedMs = -1; OpenMenu(); }
        }

        void Quit()
        {
            Log.W("exit");
            Try("power unlock", () => Tizen.System.Power.ReleaseLock(Tizen.System.PowerLock.DisplayNormal));
            Exit();
        }

        // ---------------------------------------------------------------- menu
        string OnOff(bool v) => Strings.Get(v ? "on" : "off");

        List<MenuItem> BuildMenu()
        {
            bool canBack = false;
            Try("can go back", () => canBack = web != null && web.CanGoBack());
            return new List<MenuItem>
            {
                new MenuItem { Text = Strings.Get("m.continue"), Do = CloseMenu },
                new MenuItem { Text = Strings.Get("m.room") + (roomCode != null ? " · " + Strings.Spaced(roomCode) : ""), Do = () => { CloseMenu(); ui.ShowRoom(roomCode, 20000, Log.Ms); } },
                new MenuItem { Text = Strings.Get("m.back"), Enabled = canBack && !diagMode, Do = () => { CloseMenu(); Log.W("history back"); web.GoBack(); } },
                new MenuItem { Text = Strings.Get("m.reload"), Do = () => { CloseMenu(); LoadSite("menu"); } },
                new MenuItem { Text = Strings.Get("m.remote", Strings.Get("r." + st.Remote)), Do = () =>
                    {
                        st.Remote = Settings.Next(st.Remote, Settings.Remotes); st.Save(settingsPath);
                        Try("remote mode", () => { SetProp(web.Settings, "SpatialNavigationEnabled", st.Remote == "site"); web.EvaluateJavaScript("window.__tvd&&__tvd.setMode('" + st.Remote + "')"); });
                        Log.W("remote mode " + st.Remote); OpenMenu();
                    } },
                new MenuItem { Text = Strings.Get("m.lang"), Do = () =>
                    {
                        st.Lang = st.Lang == "ru" ? "en" : "ru"; Strings.Lang = st.Lang; st.Save(settingsPath);
                        Try("language header", ApplyLangHeader);
                        Log.W("language " + st.Lang); OpenMenu(); ui.Toast(Strings.Get("t.langSite"), 4000, Log.Ms);
                    } },
                new MenuItem { Text = Strings.Get("m.agent", Strings.Get("a." + st.Agent)), Do = () =>
                    {
                        st.Agent = Settings.Next(st.Agent, Agents.Modes); st.Save(settingsPath);
                        Try("user agent", ApplyAgent);
                        CloseMenu(); LoadSite("site sees " + st.Agent);
                    } },
                new MenuItem { Text = Strings.Get("m.advanced"), Header = true },
                new MenuItem { Text = Strings.Get("m.autoplay", OnOff(st.AutoplayFlag)), Do = () =>
                    { st.AutoplayFlag = !st.AutoplayFlag; st.Save(settingsPath); Log.W("autoplay flag next start: " + st.AutoplayFlag); OpenMenu(); ui.Toast(Strings.Get("t.restart"), 4000, Log.Ms); } },
                new MenuItem { Text = Strings.Get("m.hole", OnOff(st.VideoHole)), Do = () =>
                    { st.VideoHole = !st.VideoHole; st.Save(settingsPath); Log.W("video hole next start: " + st.VideoHole); OpenMenu(); ui.Toast(Strings.Get("t.restart"), 4000, Log.Ms); } },
                new MenuItem { Text = Strings.Get("m.diag"), Do = () => { CloseMenu(); LoadDiag(); } },
                new MenuItem { Text = Strings.Get("m.exit"), Do = Quit },
            };
        }

        string LogAddress() => LogServer.Port > 0 ? "http://" + (LanIp() ?? "TV") + ":" + LogServer.Port + "/" : Strings.Get("off");

        void OpenMenu()
        {
            int keep = ui.MenuUp ? ui.MenuSel : 0;
            ui.ShowMenu(BuildMenu(), keep, Strings.Get("menuHint", LogAddress()));
            Try("keys off for the site", () => web.KeyEventsEnabled = false);
            Log.W("menu open");
        }

        void CloseMenu()
        {
            ui.HideMenu();
            Try("keys on for the site", () => web.KeyEventsEnabled = true);
            Try("focus", () => FocusManager.Instance.SetCurrentFocusView(web));
        }

        void MenuKey(string name)
        {
            switch (name)
            {
                case "Up": ui.MoveMenu(-1); break;
                case "Down": ui.MoveMenu(1); break;
                case "Return": case "KP_Enter": case "Select":
                    var it = ui.Selected;
                    if (it != null && it.Enabled && it.Do != null) Try("menu " + it.Text, () => it.Do());
                    break;
            }
        }

        // ---------------------------------------------------------------- error screen
        void ShowError(string details)
        {
            ui.HideSplash();
            ui.HideMenu();
            string body = Strings.Get("e.body") + (NetworkUp() ? "" : "\n" + Strings.Get("e.offline"));
            ui.ShowError(Strings.Get("e.title"), body, details != null ? Strings.Get("e.details", details) : null);
            errorDetails = details;
            Log.W("error screen: " + details);
        }
        string errorDetails;

        void ErrorKey(string name)
        {
            switch (name)
            {
                case "Left": ui.MoveError(-1); break;
                case "Right": ui.MoveError(1); break;
                case "Return": case "KP_Enter": case "Select":
                    if (ui.ErrorSel == 0) { ui.HideError(); LoadSite("retry"); }
                    else if (ui.ErrorSel == 1)
                    {
                        st.Lang = st.Lang == "ru" ? "en" : "ru"; Strings.Lang = st.Lang; st.Save(settingsPath);
                        Try("language header", ApplyLangHeader);
                        ShowError(errorDetails);
                    }
                    else Quit();
                    break;
            }
        }

        // ---------------------------------------------------------------- timer
        bool OnTick()
        {
            long now = Log.Ms;
            MainQueue.Drain();
            DoBack(back.Tick(now));
            ui.Tick(now);

            if (ui.SplashUp && web != null && !ui.ErrorUp)
            {
                float p = 0;
                try { p = web.LoadProgressPercentage; } catch { }
                if (p > 1.5f) p /= 100f;   // percent or fraction, depending on the engine
                ui.SetProgress(p);
                if (p >= 0.8f && highProgressMs < 0) highProgressMs = now;
                bool ready = (pageFinished && now - finishedAtMs > 150) || (highProgressMs > 0 && now - highProgressMs > 2500);
                if (ready)
                {
                    ui.HideSplash();
                    Log.W("start screen off +" + (now - loadStartMs) + " ms (progress " + p.ToString("0.00") + ", finished " + pageFinished + ")");
                }
                else if (!slowShown && now - loadStartMs > 12000) { slowShown = true; ui.SplashSlow(); Log.W("slow load: progress " + p.ToString("0.00")); }
                else if (now - loadStartMs > 45000 && p < 0.5f) ShowError("timeout (45 s), progress " + p.ToString("0.00"));
            }

            if (backAskedMs > 0 && now - backAskedMs > 700) { backAskedMs = -1; Log.W("page did not answer Back"); OpenMenu(); }

            // no JS bridge: read the page's message queue instead
            if (!jsBridgeSeen && web != null && !diagMode && pageFinished && now - lastPollMs > 2000)
            {
                lastPollMs = now;
                if (onPoll == null)
                    onPoll = r =>
                    {
                        try
                        {
                            var arr = JsonNode.Parse(Unq(r)) as JsonArray;
                            if (arr != null) foreach (var m in arr) Handle(m?.GetValue<string>());
                        }
                        catch { }
                    };
                Try("poll", () => web.EvaluateJavaScript("window.__tvd?__tvd.drain():'[]'", onPoll));
            }

            if (now - lastStateMs > 1000) { lastStateMs = now; stateJson = StateJson(); }
            return true;
        }

        string StateJson()
        {
            string url = null;
            try { url = web?.Url; } catch { }
            return new JsonObject
            {
                ["app"] = AppInfo.Id, ["version"] = AppInfo.Version, ["url"] = url, ["room"] = roomCode, ["playing"] = playing,
                ["splash"] = ui.SplashUp, ["menu"] = ui.MenuUp, ["error"] = ui.ErrorUp, ["diag"] = diagMode,
                ["loads"] = loadNo, ["pageFinished"] = pageFinished, ["siteLoadedOnce"] = siteLoadedOnce, ["helperInjected"] = injectCount,
                ["jsBridge"] = jsBridgeSeen, ["engineUa"] = engineUa, ["ua"] = appliedUa ?? engineUa, ["uptimeMs"] = Log.Ms,
                ["settings"] = JsonNode.Parse(st.ToJson()),
            }.ToJsonString();
        }

        // ---------------------------------------------------------------- log server
        void StartLogServer()
        {
            LogServer.ResDir = resDir;
            LogServer.State = () => stateJson;
            LogServer.SettingsJson = () => st.ToJson();
            LogServer.OnDiag = body => Log.W("browser check (POST): " + body);
            LogServer.OnKey = name => MainQueue.Post(() => SimKey(name));
            LogServer.Report = ms =>
            {
                string result = null;
                var done = new ManualResetEventSlim(false);
                MainQueue.Post(() =>
                {
                    if (web == null) { result = "{\"error\":\"no webview\"}"; done.Set(); return; }
                    onReport = r => { result = Unq(r); done.Set(); };
                    if (!Try("report", () => web.EvaluateJavaScript("window.__tvd?__tvd.report():'{\"helper\":\"absent\"}'", onReport))) done.Set();
                });
                done.Wait(ms);
                return result ?? "{\"error\":\"the page did not answer in time\"}";
            };
            new Thread(() =>
            {
                if (LogServer.Start(AppInfo.LogPort, 10)) Log.W("log page: http://" + (LanIp() ?? "?") + ":" + LogServer.Port + "/");
                else Log.W("log page off: " + LogServer.Error);
            }) { IsBackground = true }.Start();
        }

        static string lanIp;
        static string LanIp()
        {
            if (lanIp != null) return lanIp;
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
                        if (lanIp == null || ni.Name.StartsWith("eth") || ni.Name.StartsWith("wlan")) lanIp = ip;
                    }
                }
            }
            catch { }
            return lanIp;
        }

        // ---------------------------------------------------------------- lifecycle
        protected override void OnPause() { Log.W("paused (app hidden)"); base.OnPause(); }
        protected override void OnResume() { Log.W("resumed"); base.OnResume(); }
        protected override void OnTerminate() { Log.W("terminate"); base.OnTerminate(); }

        static void Main(string[] args) => new App().Run(args);
    }
}
