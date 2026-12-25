// A small read-mostly web page on the home network, so the log can be read from a phone or computer
// (http://<TV address>:8820/) and sent for the next fix. It also serves the browser-check page to the
// app's own WebView. Nothing here can run code in the site; /key only presses remote keys.
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace TvDance
{
    public static class LogServer
    {
        public static int Port { get; private set; }
        public static string Error { get; private set; }
        public static string ResDir;

        /// <summary>Short JSON of the app state (kept up to date by the app, read from any thread).</summary>
        public static Func<string> State = () => "{}";
        /// <summary>Full page report from the WebView; the app hops to the UI thread and waits.</summary>
        public static Func<int, string> Report = ms => "{}";
        public static Action<string> OnDiag = s => { };
        public static Action<string> OnKey = s => { };
        public static Func<string> SettingsJson = () => "{}";
        public static volatile string LastDiag = "(the browser check has not run yet: menu → Browser check)";

        static TcpListener listener;

        public static bool Start(int port, int tries)
        {
            for (int p = port; p < port + Math.Max(1, tries); p++)
            {
                try
                {
                    var l = new TcpListener(IPAddress.Any, p);
                    l.Start(32);
                    listener = l;
                    Port = p;
                    new Thread(Accept) { IsBackground = true, Name = "logserver" }.Start();
                    return true;
                }
                catch (Exception e) { Error = e.Message; }
            }
            return false;
        }

        static void Accept()
        {
            while (true)
            {
                try
                {
                    var c = listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(_ => Serve(c));
                }
                catch (Exception e) { Error = e.Message; Thread.Sleep(500); }
            }
        }

        static void Serve(TcpClient c)
        {
            try
            {
                c.ReceiveTimeout = 5000; c.SendTimeout = 5000;
                var s = c.GetStream();
                var head = new StringBuilder();
                var one = new byte[1];
                while (head.Length < 8192)
                {
                    if (s.Read(one, 0, 1) <= 0) break;
                    head.Append((char)one[0]);
                    if (head.Length >= 4 && head.ToString(head.Length - 4, 4) == "\r\n\r\n") break;
                }
                var lines = head.ToString().Split('\n');
                var first = lines[0].Trim().Split(' ');
                string method = first.Length > 0 ? first[0] : "GET";
                string target = first.Length > 1 ? first[1] : "/";
                string path = target.Split('?')[0];
                string query = target.Contains("?") ? target.Substring(target.IndexOf('?') + 1) : "";
                int len = 0;
                foreach (var h in lines)
                    if (h.StartsWith("content-length:", StringComparison.OrdinalIgnoreCase)) int.TryParse(h.Substring(15).Trim(), out len);
                var body = new byte[Math.Max(0, Math.Min(len, 256 * 1024))];
                int got = 0;
                while (got < body.Length) { int n = s.Read(body, got, body.Length - got); if (n <= 0) break; got += n; }
                Respond(s, method, path, query, Encoding.UTF8.GetString(body, 0, got));
            }
            catch (Exception e) { try { Log.W("log server: " + e.Message); } catch { } }
            finally { try { c.Close(); } catch { } }
        }

        public static string Q(string query, string key)
        {
            foreach (var part in (query ?? "").Split('&'))
            {
                int i = part.IndexOf('=');
                if (i > 0 && part.Substring(0, i) == key) return Uri.UnescapeDataString(part.Substring(i + 1).Replace('+', ' '));
            }
            return null;
        }

        static void Respond(Stream s, string method, string path, string query, string body)
        {
            switch (path)
            {
                case "/":
                    Send(s, "text/html; charset=utf-8", Index());
                    return;
                case "/log":
                    Send(s, "text/plain; charset=utf-8", Log.Text());
                    return;
                case "/prev":
                    Send(s, "text/plain; charset=utf-8", Log.Prev());
                    return;
                case "/state":
                    Send(s, "application/json; charset=utf-8", State());
                    return;
                case "/settings":
                    Send(s, "application/json; charset=utf-8", SettingsJson());
                    return;
                case "/report":
                    Send(s, "application/json; charset=utf-8", Report(4000));
                    return;
                case "/diag-result":
                    Send(s, "application/json; charset=utf-8", LastDiag);
                    return;
                case "/diag":
                    if (method == "POST") { LastDiag = body; OnDiag(body); Send(s, "application/json", "{\"ok\":true}"); }
                    else Send(s, "text/plain", "POST only", 405);
                    return;
                case "/key":
                    var k = Q(query, "name");
                    if (string.IsNullOrEmpty(k) || k.Length > 40) { Send(s, "text/plain", "?name=Down|Up|Left|Right|Return|XF86Back", 400); return; }
                    OnKey(k);
                    Send(s, "text/plain", "ok " + k);
                    return;
                case "/diag.html":
                    SendFile(s, "diag.html", "text/html; charset=utf-8");
                    return;
                default:
                    Send(s, "text/plain", "not found", 404);
                    return;
            }
        }

        static string Index()
        {
            return "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>Let's Dance — log</title>" +
                   "<style>body{font:16px/1.5 system-ui,sans-serif;margin:24px;max-width:760px}a{display:block;margin:6px 0}</style>" +
                   "<h2>Let's Dance / Танцуем — " + WebUtility.HtmlEncode(AppInfo.Version) + "</h2>" +
                   "<p>Copy these and send them for the next fix. / Скопируйте и пришлите для следующей правки.</p>" +
                   "<a href=/log>/log — this run / этот запуск</a><a href=/prev>/prev — previous run / прошлый запуск</a>" +
                   "<a href=/report>/report — page report now / отчёт страницы сейчас</a>" +
                   "<a href=/diag-result>/diag-result — last browser check / последняя проверка браузера</a>" +
                   "<a href=/state>/state</a><a href=/settings>/settings</a>" +
                   "<p>Remote keys from here (for tests): /key?name=Down · Up · Left · Right · Return · XF86Back</p>";
        }

        static void SendFile(Stream s, string name, string type)
        {
            try
            {
                var p = Path.Combine(ResDir ?? ".", name);
                if (!File.Exists(p)) { Send(s, "text/plain", "not found: " + name, 404); return; }
                Send(s, type, File.ReadAllBytes(p));
            }
            catch (Exception e) { Send(s, "text/plain", e.Message, 500); }
        }

        static void Send(Stream s, string type, string text, int code = 200) => Send(s, type, Encoding.UTF8.GetBytes(text ?? ""), code);

        static void Send(Stream s, string type, byte[] b, int code = 200)
        {
            string reason = code == 200 ? "OK" : code == 404 ? "Not Found" : code == 405 ? "Method Not Allowed" : "Error";
            var h = Encoding.ASCII.GetBytes("HTTP/1.1 " + code + " " + reason + "\r\nContent-Type: " + type + "\r\nContent-Length: " + b.Length +
                                            "\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n");
            s.Write(h, 0, h.Length);
            s.Write(b, 0, b.Length);
            s.Flush();
        }
    }

    public static class AppInfo
    {
        public const string Id = "org.duntik.tvdance";
        public const string Version = "1.0.0";
        public const string Site = "https://justdancenow.com/";
        public const int LogPort = 8820;
    }
}
