// TV game shell: a .NET app for Samsung TVs that carries its own Party Hub. It starts the hub on
// 0.0.0.0:<port>, shows the game (res/game) full screen in a WebView loaded from that same hub, and
// bridges what a web game on a Samsung TV normally gets from the platform: remote keys, exit,
// keeping the screen on. Phones join through the TV's own address — no home server, no internet.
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

        WebView web;
        TextLabel status;
        JsonObject cfg = new JsonObject();

        public static void Log(string s)
        {
            string line = DateTime.Now.ToString("HH:mm:ss") + " " + s;
            lock (LogLock) { LogLines.Add(line); if (LogLines.Count > 200) LogLines.RemoveAt(0); }
            try { if (logPath != null) File.AppendAllText(logPath, line + "\n"); } catch { }
        }

        protected override void OnCreate()
        {
            base.OnCreate();
            try { logPath = System.IO.Path.Combine(DirectoryInfo.Data, "shell-log.txt"); File.WriteAllText(logPath, ""); } catch { logPath = null; }
            Window win = Window.Instance;
            win.BackgroundColor = new Color(0.06f, 0.07f, 0.1f, 1f);
            Size2D ws = win.WindowSize;
            float W = ws.Width > 0 ? ws.Width : 1920, H = ws.Height > 0 ? ws.Height : 1080;

            Http.ResDir = DirectoryInfo.Resource;
            try { cfg = JsonNode.Parse(File.ReadAllText(System.IO.Path.Combine(Http.ResDir, "shell.json"))) as JsonObject ?? cfg; }
            catch (Exception e) { Log("shell.json: " + e.Message); }
            int port = cfg["port"] != null && Hub.TryNum(cfg["port"], out var pd) ? (int)pd : 8800;
            Http.LanIp = FindLanIp();
            Http.Upstream = Hub.Str(cfg["upstream"]);
            Http.ShellJs = ShellJs;

            status = new TextLabel("Starting… / Запуск…")
            {
                TextColor = Color.White, PixelSize = 34 * W / 1920f, MultiLine = true,
                Position = new Position(80 * W / 1920f, 80 * H / 1080f), Size = new Size(W * 0.85f, H * 0.8f)
            };
            win.Add(status);
            win.KeyEvent += OnKey;

            if (!Http.Start(port, 20))
            {
                status.Text = "Could not start the game server: " + Http.Error + "\nClose other games and start this one again.\n\n" +
                              "Не удалось открыть сервер игры. Закройте другие игры и запустите эту ещё раз.";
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
                win.Add(web);
                web.LoadUrl("http://127.0.0.1:" + Http.Port + "/game/index.html");
                // the WebView needs the focus for the remote, but not NUI's blue focus frame around it
                try { FocusManager.Instance.FocusIndicator = new View(); } catch (Exception e) { Log("focus frame: " + e.Message); }
                FocusManager.Instance.SetCurrentFocusView(web);
            }
            catch (Exception e)
            {
                status.Text = "The built-in browser did not start / Встроенный браузер не запустился:\n" + e.GetType().Name + ": " + e.Message;
                Log("webview: " + e);
            }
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
            if (msg == "exit") { Log("page asked to exit"); Exit(); return; }
            if (msg == "hide") { Log("page asked to hide"); try { Window.Instance.Lower(); } catch { } return; }
            if (msg != null && msg.StartsWith("awake:")) { Log("keep screen on: " + msg.Substring(6)); return; }
            Log("page: " + msg);
        }

        // Every remote key also goes to the page; shell.js drops it if the page already got it itself.
        void OnKey(object sender, Window.KeyEventArgs e)
        {
            if (e.Key.State != Key.StateType.Down || web == null) return;
            var name = e.Key.KeyPressedName ?? "";
            try { web.EvaluateJavaScript("window.__shellKey&&window.__shellKey(" + JsonSerializer.Serialize(name) + ")"); }
            catch (Exception ex) { Log("key bridge: " + ex.Message); }
        }

        protected override void OnPause()
        {
            Log("paused");
            try { web?.EvaluateJavaScript("window.__shellVisible&&window.__shellVisible(false)"); } catch { }
            base.OnPause();
        }

        protected override void OnResume()
        {
            Log("resumed");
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
