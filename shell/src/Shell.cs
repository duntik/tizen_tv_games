// TV game shell: a .NET app for Samsung TVs that carries its own Party Hub. It starts the hub on
// 0.0.0.0:<port>, shows the game (res/game) full screen in a WebView loaded from that same hub, and
// bridges what a web game on a Samsung TV normally gets from the platform: remote keys, exit,
// keeping the screen on while people play (Awake.cs). Phones join through the TV's own address — no home
// server, no internet.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.Json;
using System.Text.Json.Nodes;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

namespace TvShell
{
    public class Shell : NUIApplication
    {
        static readonly object LogLock = new object();
        static readonly List<string> LogLines = new List<string>();
        static string logPath;
        const int MaxLogLines = 1000;   // GET /shell/log; the keep-awake log adds ~2 lines a minute while people play
        static string LogText() { lock (LogLock) return string.Join("\n", LogLines) + "\n"; }

        WebView web;
        TextLabel status;
        JsonObject cfg = new JsonObject();

        // Launch: the TV shows shared/res/splash.png (tizen-manifest <splash-screens>) while the app starts;
        // the first frame of the window is the same picture (`cover`), so the hand-over is invisible. The
        // WebView loads under the cover and the cover fades out only when the page says it has drawn its
        // first screen ('ready' from shell.js / tvkit.js), or after a timeout. No white WebView, no page
        // being built, no "Starting…" unless the start is slow.
        View root, cover;
        ImageView coverArt;
        Color bg = new Color(0.03f, 0.03f, 0.04f, 1f);
        bool revealed, slowShown, webFocused;
        int loads;
        Animation fade, statusFade;
        Timer bootTimer, slowTimer, capTimer, loadTimer, awakeTimer;
        readonly DateTime started = DateTime.UtcNow;
        float W = 1920, H = 1080;
        int port = 8800;

        const uint SlowMs = 1500;        // "Starting…" under the icon only if the start takes longer
        const uint AfterLoadMs = 2500;   // the page loaded but never said 'ready': show it anyway
        const uint CapMs = 10000;        // whatever happens, the cover goes after this
        const int FadeMs = 220;

        public static void Log(string s)
        {
            string line = DateTime.Now.ToString("HH:mm:ss.fff") + " " + s;
            lock (LogLock) { LogLines.Add(line); if (LogLines.Count > MaxLogLines) LogLines.RemoveAt(0); }
            try { if (logPath != null) File.AppendAllText(logPath, line + "\n"); } catch { }
        }

        int Ms() => (int)(DateTime.UtcNow - started).TotalMilliseconds;

        protected override void OnCreate()
        {
            base.OnCreate();
            try { logPath = System.IO.Path.Combine(DirectoryInfo.Data, "shell-log.txt"); File.WriteAllText(logPath, ""); } catch { logPath = null; }
            Http.ResDir = DirectoryInfo.Resource;
            try { cfg = JsonNode.Parse(File.ReadAllText(System.IO.Path.Combine(Http.ResDir, "shell.json"))) as JsonObject ?? cfg; }
            catch (Exception e) { Log("shell.json: " + e.Message); }
            bg = ParseColor(Hub.Str(cfg["bg"])) ?? bg;

            Window win = Window.Instance;
            win.BackgroundColor = bg;
            Size2D ws = win.WindowSize;
            W = ws.Width > 0 ? ws.Width : 1920; H = ws.Height > 0 ? ws.Height : 1080;

            // the WebView goes into `root`, under the cover
            root = new View { Position = new Position(0, 0), Size = new Size(W, H) };
            win.Add(root);
            cover = new View { Position = new Position(0, 0), Size = new Size(W, H), BackgroundColor = bg };
            try
            {
                string art = System.IO.Path.Combine(DirectoryInfo.SharedResource, "splash.png");
                if (File.Exists(art))
                {
                    // synchronous: the first frame already has the picture (async loading would show the bare colour first)
                    coverArt = new ImageView { SynchronousLoading = true, ResourceUrl = art, Position = new Position(0, 0), Size = new Size(W, H) };
                    cover.Add(coverArt);
                }
            }
            catch (Exception e) { Log("splash: " + e.Message); }
            status = new TextLabel("")
            {
                TextColor = new Color(1f, 1f, 1f, 0.72f), PixelSize = 30 * W / 1920f, MultiLine = true,
                HorizontalAlignment = HorizontalAlignment.Center,
                Position = new Position(W * 0.1f, H * 0.5f + 190 * H / 1080f), Size = new Size(W * 0.8f, H * 0.4f),
                Opacity = 0f
            };
            cover.Add(status);
            win.Add(cover);
            win.KeyEvent += OnKey;
            // a screensaver over the app takes the window's focus; logged to see it come and go (Awake.cs)
            try { win.FocusChanged += (s, e) => Log("window focus " + (e.FocusGained ? "back" : "lost")); } catch (Exception e) { Log("focus event: " + e.Message); }

            port = cfg["port"] != null && Hub.TryNum(cfg["port"], out var pd) ? (int)pd : 8800;
            Http.LanIp = FindLanIp();
            Http.Upstream = Hub.Str(cfg["upstream"]);
            Http.ShellJs = ShellJs;
            Http.LogText = LogText;

            // keep-awake: the TV's screensaver timer is restarted only while people play (Awake.cs);
            // the native call runs here, on the UI thread
            awakeTimer = new Timer(1000);
            awakeTimer.Tick += (s, e) => { try { Awake.Tick(); } catch (Exception ex) { Log("awake tick: " + ex.Message); } return true; };
            awakeTimer.Start();

            // let the window draw its first frame (the cover) before the slow part: the hub and the WebView
            bootTimer = new Timer(30);
            bootTimer.Tick += (s, e) => { Boot(); return false; };
            bootTimer.Start();
        }

        void Boot()
        {
            if (!Http.Start(port, 20))
            {
                ShowStatus("Could not start the game server: " + Http.Error + "\nClose other games and start this one again.\n\n" +
                           "Не удалось открыть сервер игры. Закройте другие игры и запустите эту ещё раз.", true);
                Log("server failed: " + Http.Error);
                return;
            }
            Log("hub " + Hub.Version + " on 0.0.0.0:" + Http.Port + ", phones: http://" + (Http.LanIp ?? "?") + ":" + Http.Port + "/");

            try
            {
                web = new WebView { Position = new Position(0, 0), Size = new Size(W, H), Focusable = true };
                SetTrue(web.Settings, "JavaScriptEnabled");
                SetTrue(web.Settings, "ScriptsOpenWindowsAllowed");
                try { web.AddJavaScriptMessageHandler("shell", OnPageMessage); } catch (Exception e) { Log("bridge: " + e.Message); }
                try { web.PageLoadStarted += OnLoadStarted; web.PageLoadFinished += OnLoadFinished; } catch (Exception e) { Log("load events: " + e.Message); }
                root.Add(web);
                web.LoadUrl("http://127.0.0.1:" + Http.Port + "/game/index.html");
                // what the WebView paints before the page has any content: the game's colour, not white
                SetProp(web, "ContentBackgroundColor", bg);
                // the WebView needs the focus for the remote, but not NUI's blue focus frame around it. It gets
                // the focus when the cover goes: a key pressed during the launch must not act on a page not yet seen
                try { FocusManager.Instance.FocusIndicator = new View(); } catch (Exception e) { Log("focus frame: " + e.Message); }
            }
            catch (Exception e)
            {
                ShowStatus("The built-in browser did not start / Встроенный браузер не запустился:\n" + e.GetType().Name + ": " + e.Message, true);
                Log("webview: " + e);
                return;
            }
            Log("webview created at " + Ms() + " ms");

            slowTimer = new Timer(SlowMs);
            slowTimer.Tick += (s, e) => { if (!revealed) ShowStatus("Starting… / Запуск…", false); return false; };
            slowTimer.Start();
            capTimer = new Timer(CapMs);
            capTimer.Tick += (s, e) => { Reveal("timeout"); return false; };
            capTimer.Start();
        }

        void OnLoadStarted(object sender, WebViewPageLoadEventArgs e)
        {
            loads++;
            Log("page load started (" + loads + ") at " + Ms() + " ms");
            if (loads > 1) Cover("reload");
        }

        void OnLoadFinished(object sender, WebViewPageLoadEventArgs e)
        {
            Log("page loaded at " + Ms() + " ms");
            if (revealed) return;
            loadTimer?.Stop();
            loadTimer = new Timer(AfterLoadMs);
            loadTimer.Tick += (s, a) => { Reveal("no ready after load"); return false; };
            loadTimer.Start();
        }

        // fade the cover out: the page underneath has drawn its first screen
        void Reveal(string why)
        {
            if (revealed || cover == null) return;
            revealed = true;
            Log("reveal (" + why + ") at " + Ms() + " ms");
            slowTimer?.Stop(); capTimer?.Stop(); loadTimer?.Stop();
            if (web != null && !webFocused)
            {
                webFocused = true;
                try { FocusManager.Instance.SetCurrentFocusView(web); } catch (Exception e) { Log("focus: " + e.Message); }
            }
            fade?.Stop();
            fade = new Animation(FadeMs);
            fade.AnimateTo(cover, "Opacity", 0f, new AlphaFunction(AlphaFunction.BuiltinFunctions.EaseOut));
            fade.Finished += (s, e) => { if (revealed) cover.Hide(); };
            fade.Play();
        }

        // the page is being replaced (TV.setLang reloads it): cover it with the game's colour until it is ready again
        void Cover(string why)
        {
            if (cover == null || !revealed) return;
            revealed = false;
            Log("cover (" + why + ") at " + Ms() + " ms");
            fade?.Stop();
            if (coverArt != null) coverArt.Hide();   // a plain dip to the background colour, not the launch picture
            status.Opacity = 0f;
            cover.Opacity = 1f;
            cover.Show();
            capTimer?.Stop();
            capTimer = new Timer(6000);
            capTimer.Tick += (s, e) => { Reveal("timeout"); return false; };
            capTimer.Start();
        }

        void ShowStatus(string text, bool now)
        {
            if (status == null) return;
            if (slowShown && !now && status.Text == text) return;
            slowShown = true;
            status.Text = text;
            if (now) { cover.Opacity = 1f; cover.Show(); status.Opacity = 1f; return; }
            statusFade?.Stop();
            statusFade = new Animation(400);
            statusFade.AnimateTo(status, "Opacity", 1f, new AlphaFunction(AlphaFunction.BuiltinFunctions.EaseOut));
            statusFade.Play();
        }

        static Color ParseColor(string hex)
        {
            if (string.IsNullOrEmpty(hex)) return null;
            hex = hex.Trim().TrimStart('#');
            if (hex.Length == 3) hex = "" + hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
            if (hex.Length != 6) return null;
            try
            {
                int v = Convert.ToInt32(hex, 16);
                return new Color(((v >> 16) & 255) / 255f, ((v >> 8) & 255) / 255f, (v & 255) / 255f, 1f);
            }
            catch { return null; }
        }

        static void SetProp(object o, string name, object value)
        {
            try { var p = o.GetType().GetProperty(name); if (p != null && p.CanWrite) p.SetValue(o, value); else Log(name + ": not in this NUI"); }
            catch (Exception e) { Log(name + ": " + e.Message); }
        }

        static void SetTrue(object o, string name)
        {
            try { var p = o.GetType().GetProperty(name); if (p != null && p.CanWrite) p.SetValue(o, true); }
            catch (Exception e) { Log(name + ": " + e.Message); }
        }

        static string FindLanIp()
        {
            string best = null;
            try
            {
                foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up && ni.OperationalStatus != OperationalStatus.Unknown) continue;
                    foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily != AddressFamily.InterNetwork || System.Net.IPAddress.IsLoopback(ua.Address)) continue;
                        var ip = ua.Address.ToString();
                        if (ip.StartsWith("169.254.")) continue;
                        if (best == null || ni.Name.StartsWith("eth") || ni.Name.StartsWith("wlan")) best = ip;
                    }
                }
            }
            catch (Exception e) { Log("ip: " + e.Message); }
            return best;
        }

        // ---------------------------------------------------------------- page <-> shell
        void OnPageMessage(string msg)
        {
            if (msg != null && msg.StartsWith("ready")) { Reveal("page " + msg); return; }
            if (msg == "leaving") { Cover("page left"); return; }
            if (msg == "exit") { Log("page asked to exit"); Exit(); return; }
            if (msg == "hide") { Log("page asked to hide"); try { Window.Instance.Lower(); } catch { } return; }
            // tvkit asks to keep the screen on while the app is open: not followed, only people playing keep it on (Awake.cs)
            if (msg != null && msg.StartsWith("awake:")) { Log("page keep-awake request " + msg.Substring(6) + " (ignored: Awake.cs decides)"); return; }
            Log("page: " + msg);
        }

        // Every remote key also goes to the page; shell.js drops it if the page already got it itself.
        void OnKey(object sender, Window.KeyEventArgs e)
        {
            if (e.Key.State != Key.StateType.Down) return;
            var name = e.Key.KeyPressedName ?? "";
            Awake.Human("remote " + name);   // the TV restarts its own timer on a key too; this opens the window
            if (web == null || !webFocused) return;
            try { web.EvaluateJavaScript("window.__shellKey&&window.__shellKey(" + JsonSerializer.Serialize(name) + ")"); }
            catch (Exception ex) { Log("key bridge: " + ex.Message); }
        }

        protected override void OnPause()
        {
            Log("paused");
            Awake.SetPaused(true);
            try { web?.EvaluateJavaScript("window.__shellVisible&&window.__shellVisible(false)"); } catch { }
            base.OnPause();
        }

        protected override void OnResume()
        {
            Log("resumed");
            Awake.SetPaused(false);
            try { web?.EvaluateJavaScript("window.__shellVisible&&window.__shellVisible(true)"); } catch { }
            base.OnResume();
        }

        string ShellJs()
        {
            string hub = "http://" + (Http.LanIp ?? "127.0.0.1") + ":" + Http.Port;
            var info = new JsonObject
            {
                ["hub"] = hub, ["port"] = Http.Port, ["lanIp"] = Http.LanIp, ["hubVersion"] = Hub.Version,
                ["app"] = Hub.CloneNode(cfg["app"]),
                ["version"] = cfg["version"] != null ? Hub.CloneNode(cfg["version"]) : null,
            };
            string tpl;
            try { tpl = File.ReadAllText(System.IO.Path.Combine(Http.ResDir, "shell.js")); }
            catch (Exception e) { Log("shell.js: " + e.Message); tpl = "window.TV_SHELL=__INFO__;window.PARTY_URL=window.TV_SHELL.hub;"; }
            return tpl.Replace("__INFO__", Hub.Json(info));
        }

        static void Main(string[] args) => new Shell().Run(args);
    }
}
