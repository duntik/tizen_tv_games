// HubProbeWeb: the game-in-a-C#-app test. A full-screen WebView shows a page served by a server
// inside the same app (127.0.0.1:8793); phones connect to the same server over the home network and
// control the TV page through SSE. The page checks keys, sound, animation, storage, internet and the
// C# <-> page bridge; C# writes everything to /report.txt.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

namespace HubProbeWeb
{
    public class App : NUIApplication
    {
        const int Port = 8793;
        const string ProbeVersion = "1.0.0";

        static readonly object Gate = new object();
        static readonly List<string> Events = new List<string>();
        static readonly List<string> Reports = new List<string>();
        static readonly List<Stream> SseClients = new List<Stream>();
        static readonly DateTime T0 = DateTime.Now;
        static string lanIp, phoneUrl, listenError, webDir;
        static long ticks;

        WebView web;
        TextLabel fallback;
        Tizen.NUI.Timer uiTimer;
        readonly List<DateTime> backPresses = new List<DateTime>();

        static string Clock() => DateTime.Now.ToString("HH:mm:ss");

        static void Log(string s)
        {
            lock (Gate) { Events.Add(Clock() + " " + s); if (Events.Count > 300) Events.RemoveAt(0); }
        }

        protected override void OnCreate()
        {
            base.OnCreate();
            Window win = Window.Instance;
            win.BackgroundColor = new Color(0.06f, 0.07f, 0.1f, 1f);
            Size2D ws = win.WindowSize;
            float W = ws.Width > 0 ? ws.Width : 1920, H = ws.Height > 0 ? ws.Height : 1080;
            webDir = System.IO.Path.Combine(DirectoryInfo.Resource, "web");
            Log("старт, .NET " + Environment.Version + ", окно " + W + "x" + H + ", папка " + webDir);

            fallback = new TextLabel("Проверка браузера C#: запускаю…")
            {
                TextColor = Color.White, PixelSize = 30, MultiLine = true,
                Position = new Position(40, 40), Size = new Size(W - 80, H - 80)
            };
            win.Add(fallback);
            win.KeyEvent += OnKey;

            StartServer();
            new Thread(Heartbeat) { IsBackground = true }.Start();
            KeepScreenOn();

            try
            {
                web = new WebView();
                web.Position = new Position(0, 0);
                web.Size = new Size(W, H);
                try
                {
                    object st = web.Settings;
                    Log("WebSettings: " + string.Join(", ", st.GetType().GetProperties().Select(pp => pp.Name)));
                    SetTrue(st, "JavaScriptEnabled", "IsJavaScriptEnabled", "EnableJavaScript");
                    SetTrue(st, "FileAccessFromExternalUrlAllowed", "AllowFileAccessFromExternalUrl");
                    SetTrue(st, "ScriptsOpenWindowsAllowed", "AllowScriptsOpenWindows");
                }
                catch (Exception e) { Log("WebSettings: " + e.Message); }
                try
                {
                    web.AddJavaScriptMessageHandler("hub", msg => Log("страница → C#: " + msg));
                }
                catch (Exception e) { Log("AddJavaScriptMessageHandler: " + e.Message); }
                web.PageLoadFinished += (s, e) =>
                {
                    Log("страница загружена");
                    try { web.EvaluateJavaScript("window.fromNative && window.fromNative('привет от C# в " + Clock() + "')"); }
                    catch (Exception ex) { Log("EvaluateJavaScript: " + ex.Message); }
                };
                web.Focusable = true;
                win.Add(web);
                web.LoadUrl("http://127.0.0.1:" + Port + "/tv.html");
                FocusManager.Instance.SetCurrentFocusView(web);
                Log("WebView создан, грузим страницу");
            }
            catch (Exception e)
            {
                Log("WebView НЕ создался: " + e.GetType().Name + ": " + e.Message);
                fallback.Text = "Встроенный браузер не запустился:\n" + e.GetType().Name + ": " + e.Message +
                                "\n\nОтчёт: откройте на телефоне " + (phoneUrl ?? "(нет адреса)") + "report.txt";
            }

            uiTimer = new Tizen.NUI.Timer(1000);
            uiTimer.Tick += (s, e) =>
            {
                if (web == null) { lock (Gate) fallback.Text = string.Join("\n", Events.Skip(Math.Max(0, Events.Count - 25))); }
                return true;
            };
            uiTimer.Start();
        }

        static void SetTrue(object o, params string[] names)
        {
            foreach (var n in names)
            {
                var p = o.GetType().GetProperty(n);
                if (p != null && p.CanWrite && p.PropertyType == typeof(bool))
                {
                    try { p.SetValue(o, true); Log("WebSettings." + n + " = true"); } catch (Exception e) { Log(n + ": " + e.Message); }
                    return;
                }
            }
            Log("нет свойства " + string.Join("/", names));
        }

        static void KeepScreenOn()
        {
            try { Tizen.System.Power.RequestLock(Tizen.System.PowerLock.DisplayNormal, 0); Log("экран не гаснет: Power.RequestLock(DisplayNormal) ок"); }
            catch (Exception e) { Log("Power.RequestLock: " + e.GetType().Name + " " + e.Message); }
        }

        // Back three times within 2 s, or the red key, closes the app; every key is also sent to the page.
        void OnKey(object sender, Window.KeyEventArgs e)
        {
            if (e.Key.State != Key.StateType.Down) return;
            string k = e.Key.KeyPressedName;
            Broadcast("nativekey", "{\"key\":\"" + k.Replace("\"", "") + "\"}");
            if (k == "XF86Red") Exit();
            if (k == "XF86Back" || k == "Escape")
            {
                var now = DateTime.Now;
                backPresses.Add(now);
                backPresses.RemoveAll(t => (now - t).TotalSeconds > 2);
                if (backPresses.Count >= 3) Exit();
            }
        }

        protected override void OnPause() { Log("система: свёрнуто (OnPause)"); base.OnPause(); }
        protected override void OnResume() { Log("система: на экране (OnResume)"); base.OnResume(); }

        // ---------------------------------------------------------------- server
        static void StartServer()
        {
            try
            {
                foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
                    foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                        if (ua.Address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(ua.Address) &&
                            !ua.Address.ToString().StartsWith("169.254.") && lanIp == null)
                            lanIp = ua.Address.ToString();
            }
            catch (Exception e) { Log("адрес: " + e.Message); }
            try
            {
                var l = new TcpListener(IPAddress.Any, Port);
                l.Start(64);
                if (lanIp != null) phoneUrl = "http://" + lanIp + ":" + Port + "/";
                Log("сервер слушает 0.0.0.0:" + Port + ", телефоны: " + phoneUrl);
                new Thread(() =>
                {
                    while (true)
                    {
                        try { var c = l.AcceptTcpClient(); new Thread(() => Serve(c)) { IsBackground = true }.Start(); }
                        catch (Exception e) { Log("accept: " + e.Message); Thread.Sleep(500); }
                    }
                }) { IsBackground = true }.Start();
            }
            catch (Exception e) { listenError = e.Message; Log("СЕРВЕР НЕ ЗАПУСТИЛСЯ: " + e.Message); }
        }

        static void Serve(TcpClient c)
        {
            string remote = "?";
            bool keep = false;
            try
            {
                remote = ((IPEndPoint)c.Client.RemoteEndPoint).Address.ToString();
                var s = c.GetStream();
                var head = new StringBuilder();
                var one = new byte[1];
                while (head.Length < 16384)
                {
                    if (s.Read(one, 0, 1) <= 0) break;
                    head.Append((char)one[0]);
                    if (head.Length >= 4 && head.ToString(head.Length - 4, 4) == "\r\n\r\n") break;
                }
                string[] first = head.ToString().Split('\n')[0].Trim().Split(' ');
                string method = first.Length > 0 ? first[0] : "", path = (first.Length > 1 ? first[1] : "/").Split('?')[0];
                int len = 0;
                foreach (var h in head.ToString().Split('\n'))
                    if (h.ToLowerInvariant().StartsWith("content-length:")) int.TryParse(h.Substring(15).Trim(), out len);
                var body = new byte[Math.Max(0, Math.Min(len, 1 << 20))];
                int got = 0;
                while (got < body.Length) { int n = s.Read(body, got, body.Length - got); if (n <= 0) break; got += n; }
                string text = Encoding.UTF8.GetString(body, 0, got);

                switch (path)
                {
                    case "/events":
                        keep = true;
                        var hb = Encoding.UTF8.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nCache-Control: no-store\r\n" +
                                                        "Access-Control-Allow-Origin: *\r\nConnection: keep-alive\r\n\r\nretry: 2000\n\n");
                        s.Write(hb, 0, hb.Length); s.Flush();
                        lock (Gate) SseClients.Add(s);
                        Log("SSE подключился " + remote);
                        return;   // the heartbeat thread writes to it from now on
                    case "/info":
                        Send(s, "application/json", "{\"phoneUrl\":" + Json(phoneUrl) + ",\"listenError\":" + Json(listenError) +
                                                    ",\"dotnet\":" + Json(Environment.Version.ToString()) + "}");
                        return;
                    case "/press":
                        string color = Pick(text, "color") ?? "#0f1218", name = Pick(text, "name") ?? "?";
                        Log("телефон " + remote + " нажал " + name);
                        Broadcast("press", "{\"color\":" + Json(color) + ",\"name\":" + Json(name) + ",\"from\":" + Json(remote) + ",\"at\":" + Json(Clock()) + "}");
                        Send(s, "application/json", "{\"ok\":true}");
                        return;
                    case "/report":
                        lock (Gate) { Reports.RemoveAll(r => r.StartsWith(remote + " ")); Reports.Add(remote + " " + Clock() + ": " + text); }
                        Send(s, "application/json", "{\"ok\":true}");
                        return;
                    case "/report.txt":
                        Send(s, "text/plain; charset=utf-8", ReportText());
                        return;
                    case "/ping":
                        Send(s, "text/plain", "pong " + Interlocked.Read(ref ticks));
                        return;
                    case "/":
                        Log("телефон открыл страницу: " + remote);
                        SendFile(s, "phone.html");
                        return;
                    default:
                        SendFile(s, path.TrimStart('/'));
                        return;
                }
            }
            catch (Exception e) { Log("ответ " + remote + ": " + e.Message); }
            finally { if (!keep) { try { c.Close(); } catch { } } }
        }

        static string Pick(string json, string key)
        {
            var m = System.Text.RegularExpressions.Regex.Match(json ?? "", "\"" + key + "\"\\s*:\\s*\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : null;
        }

        static string Json(string s) => s == null ? "null" : "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\n", " ") + "\"";

        static void SendFile(Stream s, string name)
        {
            if (name.Contains("..") || name.Contains("/")) { Send(s, "text/plain", "bad path", 400); return; }
            string p = System.IO.Path.Combine(webDir, name);
            if (!File.Exists(p)) { Send(s, "text/plain", "not found: " + name, 404); return; }
            string type = name.EndsWith(".html") ? "text/html; charset=utf-8" : name.EndsWith(".js") ? "application/javascript; charset=utf-8" : "application/octet-stream";
            Send(s, type, File.ReadAllBytes(p));
        }

        static void Send(Stream s, string type, string text, int code = 200) => Send(s, type, Encoding.UTF8.GetBytes(text), code);

        static void Send(Stream s, string type, byte[] b, int code = 200)
        {
            var h = Encoding.ASCII.GetBytes("HTTP/1.1 " + code + " OK\r\nContent-Type: " + type + "\r\nContent-Length: " + b.Length +
                                            "\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
            s.Write(h, 0, h.Length);
            s.Write(b, 0, b.Length);
            s.Flush();
        }

        static void Broadcast(string ev, string data)
        {
            var b = Encoding.UTF8.GetBytes("event: " + ev + "\ndata: " + data + "\n\n");
            lock (Gate)
            {
                for (int i = SseClients.Count - 1; i >= 0; i--)
                {
                    try { SseClients[i].Write(b, 0, b.Length); SseClients[i].Flush(); }
                    catch { SseClients.RemoveAt(i); }
                }
            }
        }

        static void Heartbeat()
        {
            var last = DateTime.Now;
            while (true)
            {
                Thread.Sleep(1000);
                var now = DateTime.Now;
                long gap = (long)(now - last).TotalMilliseconds;
                last = now;
                long t = Interlocked.Increment(ref ticks);
                if (gap > 2500) Log("ПАУЗА: потоки стояли " + gap / 1000 + " с");
                Broadcast("tick", "{\"tick\":" + t + "}");
            }
        }

        static string ReportText()
        {
            lock (Gate)
            {
                return "HubProbeWeb " + ProbeVersion + " — " + DateTime.Now + "\nтелефоны: " + phoneUrl + (listenError != null ? "\nошибка сервера: " + listenError : "") +
                       "\nработает " + (int)(DateTime.Now - T0).TotalSeconds + " с, тиков " + ticks + ", SSE-подключений " + SseClients.Count +
                       "\n\n== Отчёты страниц (экран и телефоны) ==\n" + string.Join("\n\n", Reports) +
                       "\n\n== Журнал C# ==\n" + string.Join("\n", Events);
            }
        }

        static void Main(string[] args) => new App().Run(args);
    }
}
