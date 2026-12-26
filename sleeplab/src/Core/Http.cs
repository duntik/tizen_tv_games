// Tiny HTTP server on 0.0.0.0:8830. It serves the test page and media to the app's own WebView, and lets the
// log and results be read from a phone or computer on the home network:
//   /            the test page (what the TV shows)       /log     the whole log (text)
//   /state       results and current step (JSON)         /key?k=  presses a remote key in the app (Up, Down, Return, Back…)
//   /file?path=/usr/lib/…  a copy of a TV library (read-only, /usr/lib only), to study its code on a computer
//   /ls?path=/usr/lib/…    the names in a folder under /usr/lib
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace SleepLab
{
    public static class Http
    {
        public static int Port { get; private set; }
        public static string Error { get; private set; }
        public static string ResDir;
        public static Func<string> State = () => "{}";
        public static Action<string> OnKey = k => { };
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
                    new Thread(Accept) { IsBackground = true, Name = "http" }.Start();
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
                using (c)
                {
                    c.ReceiveTimeout = 5000;
                    var s = c.GetStream();
                    string head = ReadHead(s);
                    if (head == null) return;
                    var lines = head.Split(new[] { "\r\n" }, StringSplitOptions.None);
                    var parts = lines[0].Split(' ');
                    if (parts.Length < 2) return;
                    string target = parts[1], range = null;
                    foreach (var l in lines)
                        if (l.StartsWith("Range:", StringComparison.OrdinalIgnoreCase)) range = l.Substring(6).Trim();
                    string path = target, query = "";
                    int q = target.IndexOf('?');
                    if (q >= 0) { path = target.Substring(0, q); query = target.Substring(q + 1); }
                    Route(s, path, query, range);
                }
            }
            catch { }
        }

        static string ReadHead(NetworkStream s)
        {
            var buf = new byte[8192];
            int n = 0;
            while (n < buf.Length)
            {
                int r = s.Read(buf, n, buf.Length - n);
                if (r <= 0) return null;
                n += r;
                var t = Encoding.ASCII.GetString(buf, 0, n);
                int e = t.IndexOf("\r\n\r\n", StringComparison.Ordinal);
                if (e >= 0) return t.Substring(0, e);
            }
            return null;
        }

        public static string Query(string query, string key)
        {
            foreach (var kv in query.Split('&'))
            {
                int i = kv.IndexOf('=');
                if (i > 0 && kv.Substring(0, i) == key) return Uri.UnescapeDataString(kv.Substring(i + 1).Replace('+', ' '));
            }
            return null;
        }

        static void Route(NetworkStream s, string path, string query, string range)
        {
            switch (path)
            {
                case "/log": Text(s, 200, "text/plain; charset=utf-8", Log.Text()); return;
                case "/state": Text(s, 200, "application/json; charset=utf-8", State()); return;
                case "/key":
                    var k = Query(query, "k");
                    if (!string.IsNullOrEmpty(k)) OnKey(k);
                    Text(s, 200, "text/plain; charset=utf-8", "ok " + k + "\n");
                    return;
                case "/file":
                    {
                        var p = LibPath(Query(query, "path"));
                        if (p == null || !File.Exists(p)) { Text(s, 404, "text/plain", "only existing files under /usr/lib\n"); return; }
                        try
                        {
                            // a link may point anywhere: follow it, the target must be a library folder too
                            // (FileSystemInfo.ResolveLinkTarget is .NET 6+; the Tizen 10 reference set lacks it, the TV has it)
                            var fi = new FileInfo(p);
                            if (fi.Attributes.HasFlag(FileAttributes.ReparsePoint))
                            {
                                var m = typeof(FileSystemInfo).GetMethod("ResolveLinkTarget", new[] { typeof(bool) });
                                var target = m?.Invoke(fi, new object[] { true }) as FileSystemInfo;
                                if (target == null || (!target.FullName.StartsWith("/usr/lib/", StringComparison.Ordinal) && !target.FullName.StartsWith("/lib/", StringComparison.Ordinal)))
                                { Text(s, 404, "text/plain", "link outside the library folders\n"); return; }
                            }
                        }
                        catch { Text(s, 404, "text/plain", "cannot check the link\n"); return; }
                        if (new FileInfo(p).Length > 64L << 20) { Text(s, 404, "text/plain", "too big\n"); return; }
                        byte[] bytes;
                        try { bytes = File.ReadAllBytes(p); } catch (Exception e) { Text(s, 404, "text/plain", e.Message + "\n"); return; }
                        Send(s, 200, "application/octet-stream", bytes, "Content-Disposition: attachment; filename=\"" + Path.GetFileName(p) + "\"\r\n");
                        return;
                    }
                case "/ls":
                    {
                        var p = LibPath(Query(query, "path") ?? "/usr/lib");
                        if (p == null || !Directory.Exists(p)) { Text(s, 404, "text/plain", "only folders under /usr/lib\n"); return; }
                        var sb = new StringBuilder();
                        try
                        {
                            foreach (var d in Directory.GetDirectories(p)) sb.Append(d).Append("/\n");
                            foreach (var f in Directory.GetFiles(p)) { long n = -1; try { n = new FileInfo(f).Length; } catch { } sb.Append(f).Append(' ').Append(n).Append('\n'); }
                        }
                        catch (Exception e) { sb.Append(e.Message); }
                        Text(s, 200, "text/plain; charset=utf-8", sb.ToString());
                        return;
                    }
                case "/": path = "/page.html"; break;
            }
            // files from res/ only, no ".." anywhere
            if (path.Contains("..") || ResDir == null) { Text(s, 404, "text/plain", "no\n"); return; }
            var file = Path.Combine(ResDir, path.TrimStart('/'));
            if (!File.Exists(file)) { Text(s, 404, "text/plain", "not found\n"); return; }
            var data = File.ReadAllBytes(file);
            string type = Mime(file);
            if (range != null && range.StartsWith("bytes="))
            {
                var r = range.Substring(6).Split('-');
                long from = 0, to = data.Length - 1;
                if (r[0].Length > 0) long.TryParse(r[0], out from);
                if (r.Length > 1 && r[1].Length > 0) long.TryParse(r[1], out to);
                if (to >= data.Length) to = data.Length - 1;
                if (from > to || from >= data.Length) { Text(s, 416, "text/plain", ""); return; }
                var part = new byte[to - from + 1];
                Array.Copy(data, from, part, 0, part.Length);
                Send(s, 206, type, part, "Content-Range: bytes " + from + "-" + to + "/" + data.Length + "\r\n");
                return;
            }
            Send(s, 200, type, data, null);
        }

        /// <summary>The full path if it is /usr/lib or below it (no "..", no other folder), otherwise null.</summary>
        public static string LibPath(string p)
        {
            if (string.IsNullOrEmpty(p) || p.Contains("..") || p.Contains("\0")) return null;
            p = p.TrimEnd('/');
            if (p != "/usr/lib" && !p.StartsWith("/usr/lib/", StringComparison.Ordinal)) return null;
            return p;
        }

        static string Mime(string f)
        {
            switch (Path.GetExtension(f).ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": return "application/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".mp4": return "video/mp4";
                case ".m4a": return "audio/mp4";
                case ".png": return "image/png";
                default: return "application/octet-stream";
            }
        }

        static void Text(NetworkStream s, int code, string type, string body) => Send(s, code, type, Encoding.UTF8.GetBytes(body), null);

        static void Send(NetworkStream s, int code, string type, byte[] body, string extra)
        {
            string reason = code == 200 ? "OK" : code == 206 ? "Partial Content" : code == 404 ? "Not Found" : "Error";
            var h = "HTTP/1.1 " + code + " " + reason + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length +
                    "\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n" + (extra ?? "") + "\r\n";
            var hb = Encoding.ASCII.GetBytes(h);
            s.Write(hb, 0, hb.Length);
            s.Write(body, 0, body.Length);
            s.Flush();
        }
    }
}
