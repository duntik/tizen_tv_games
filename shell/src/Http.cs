// A small HTTP/1.1 server (one thread per connection, Connection: close) that serves:
//   /api/...           the Party Hub API (Hub.cs)          /health
//   /                  the phone page (res/phone)          /party.js
//   /game/...          the game (res/game), index.html gets /shell.js injected
//   /shell.js          the bridge between the game page and the C# shell
//   /perf              POST: a frame-time record of the game page (kit/gfx.js); GET: the last 40 (?game=tir), in memory
//   /shell/log         GET: the shell's recent log (start-up, keep-awake decisions, page errors)
//   /packs/<name>.json a pack shipped in res/packs, else 404 "not_built" (the game uses its own data)
//   /story/<id>        a kept story (res/phone/story.html); /api/stories/<id> its JSON (hub 1.5.0)
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;

namespace TvShell
{
    public class Request
    {
        public string Method, Path, Remote;
        public Dictionary<string, string> Query = new Dictionary<string, string>();
        public Dictionary<string, string> Headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        public byte[] Body = new byte[0];
    }

    public static class Http
    {
        public static int Port;
        public static string LanIp, ResDir, Error;
        public static Func<string> ShellJs = () => "";
        public static Func<string> LogText = () => "";   // GET /shell/log: the shell's recent log lines (plain text)
        public static string Upstream;   // optional home hub: packs this app does not carry come from there
        static readonly Dictionary<string, byte[]> UpstreamCache = new Dictionary<string, byte[]>();
        static DateTime upstreamDownUntil = DateTime.MinValue;   // not reachable: do not wait on it again for a minute
        const int MaxBody = 64 * 1024, MaxSendBody = 160 * 1024;
        const int PingEveryMs = 10000;

        static readonly Dictionary<string, string> Mime = new Dictionary<string, string>
        {
            [".html"] = "text/html; charset=utf-8", [".js"] = "application/javascript; charset=utf-8",
            [".css"] = "text/css; charset=utf-8", [".svg"] = "image/svg+xml", [".png"] = "image/png",
            [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg", [".webp"] = "image/webp", [".gif"] = "image/gif",
            [".ico"] = "image/x-icon", [".json"] = "application/json; charset=utf-8", [".mp3"] = "audio/mpeg",
            [".ogg"] = "audio/ogg", [".wav"] = "audio/wav", [".woff2"] = "font/woff2", [".woff"] = "font/woff",
            [".ttf"] = "font/ttf", [".txt"] = "text/plain; charset=utf-8", [".webmanifest"] = "application/manifest+json",
        };

        // Listen on 0.0.0.0:<first free port of the range>. Returns false if none could be opened.
        public static bool Start(int firstPort, int tries)
        {
            for (int i = 0; i < tries; i++)
            {
                try
                {
                    var l = new TcpListener(IPAddress.Any, firstPort + i);
                    l.Start(128);
                    Port = firstPort + i;
                    new Thread(() => AcceptLoop(l)) { IsBackground = true, Name = "http-accept" }.Start();
                    new Thread(Janitor) { IsBackground = true, Name = "hub-janitor" }.Start();
                    return true;
                }
                catch (Exception e) { Error = e.Message; }
            }
            return false;
        }

        static void Janitor()
        {
            int tick = 0;
            while (true)
            {
                Thread.Sleep(1000);
                tick++;
                try { if (tick % 30 == 0) Hub.Expire(); Hub.SaveIfDirty(); } catch (Exception e) { Shell.Log("janitor: " + e.Message); }
            }
        }

        static void AcceptLoop(TcpListener l)
        {
            while (true)
            {
                try
                {
                    var c = l.AcceptTcpClient();
                    c.NoDelay = true;
                    new Thread(() => Serve(c)) { IsBackground = true }.Start();
                }
                catch (Exception e) { Shell.Log("accept: " + e.Message); Thread.Sleep(200); }
            }
        }

        static Request Read(NetworkStream s, string remote)
        {
            var head = new List<byte>(1024);
            var one = new byte[1];
            while (head.Count < 32768)
            {
                if (s.Read(one, 0, 1) <= 0) return null;
                head.Add(one[0]);
                int n = head.Count;
                if (n >= 4 && head[n - 4] == 13 && head[n - 3] == 10 && head[n - 2] == 13 && head[n - 1] == 10) break;
            }
            var lines = Encoding.UTF8.GetString(head.ToArray()).Split(new[] { "\r\n" }, StringSplitOptions.None);
            var first = lines[0].Split(' ');
            if (first.Length < 2) return null;
            var req = new Request { Method = first[0].ToUpperInvariant(), Remote = remote };
            var target = first[1];
            int qi = target.IndexOf('?');
            req.Path = Uri.UnescapeDataString(qi >= 0 ? target.Substring(0, qi) : target);
            if (qi >= 0)
            {
                foreach (var part in target.Substring(qi + 1).Split('&'))
                {
                    if (part.Length == 0) continue;
                    int e = part.IndexOf('=');
                    string k = Uri.UnescapeDataString((e >= 0 ? part.Substring(0, e) : part).Replace('+', ' '));
                    string v = e >= 0 ? Uri.UnescapeDataString(part.Substring(e + 1).Replace('+', ' ')) : "";
                    if (!req.Query.ContainsKey(k)) req.Query[k] = v;
                }
            }
            for (int i = 1; i < lines.Length; i++)
            {
                int c = lines[i].IndexOf(':');
                if (c > 0) req.Headers[lines[i].Substring(0, c).Trim()] = lines[i].Substring(c + 1).Trim();
            }
            if (req.Headers.TryGetValue("Content-Length", out var cl) && int.TryParse(cl, out var len) && len > 0)
            {
                int limit = req.Path.EndsWith("/send") ? MaxSendBody : MaxBody;
                if (req.Path.StartsWith("/shell/")) limit = 1 << 20;
                if (len > limit) throw new ApiError(413, "too_large", "Слишком большое сообщение");
                req.Body = new byte[len];
                int got = 0;
                while (got < len) { int r = s.Read(req.Body, got, len - got); if (r <= 0) break; got += r; }
            }
            return req;
        }

        static void Serve(TcpClient c)
        {
            string remote = "?";
            try
            {
                remote = ((IPEndPoint)c.Client.RemoteEndPoint).Address.ToString();
                var s = c.GetStream();
                s.ReadTimeout = 30000;
                Request req;
                try { req = Read(s, remote); }
                catch (ApiError e) { Fail(s, e.Status, e.Code, e.Message); return; }
                if (req == null) return;
                try { Route(c, s, req); }
                catch (ApiError e) { Fail(s, e.Status, e.Code, e.Message); }
            }
            catch (IOException) { }
            catch (SocketException) { }
            catch (ObjectDisposedException) { }
            catch (Exception e) { Shell.Log("http " + remote + ": " + e.GetType().Name + " " + e.Message); }
            finally { try { c.Close(); } catch { } }
        }

        // frame-time records of the game page, one per page session (sid), the last PerfMax; nothing personal in them
        const int PerfMax = 40, PerfBody = 16 * 1024;
        static readonly List<JsonObject> Perf = new List<JsonObject>();
        static JsonObject PerfList(Request req)
        {
            req.Query.TryGetValue("game", out var g);
            var arr = new JsonArray();
            lock (Perf) { foreach (var r in Perf) if (string.IsNullOrEmpty(g) || (string)r["game"] == g) arr.Add(JsonNode.Parse(r.ToJsonString())); }
            return new JsonObject { ["ok"] = true, ["records"] = arr };
        }
        static JsonObject PerfAdd(Request req, JsonObject data)
        {
            if (req.Body.Length > PerfBody) throw new ApiError(413, "too_large", "Слишком большая запись");
            var game = data["game"] is JsonValue gv && gv.TryGetValue<string>(out var gs) ? gs : null;
            if (string.IsNullOrEmpty(game) || game.Length > 40) throw new ApiError(400, "bad_perf", "Нужно поле game");
            var sid = data["sid"] is JsonValue sv && sv.TryGetValue<string>(out var ss) ? ss : "";
            if (sid.Length > 20) sid = sid.Substring(0, 20);
            data["sid"] = sid;
            data["received"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            lock (Perf)
            {
                if (sid != "") Perf.RemoveAll(r => (string)r["sid"] == sid && (string)r["game"] == game);
                Perf.Add(data);
                while (Perf.Count > PerfMax) Perf.RemoveAt(0);
                return new JsonObject { ["ok"] = true, ["n"] = Perf.Count };
            }
        }

        static JsonObject BodyJson(Request req)
        {
            if (req.Body.Length == 0) return new JsonObject();
            JsonNode n;
            try { n = JsonNode.Parse(Encoding.UTF8.GetString(req.Body)); }
            catch { throw new ApiError(400, "bad_json", "Некорректный JSON"); }
            return n as JsonObject ?? throw new ApiError(400, "bad_json", "Ожидался JSON-объект");
        }

        static void Route(TcpClient c, NetworkStream s, Request req)
        {
            if (req.Method == "OPTIONS") { Write(s, 204, null, new byte[0], null); return; }
            var parts = req.Path.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            if (req.Method == "GET")
            {
                if (parts.Length > 0 && parts[0] == "api")
                {
                    if (parts.Length == 3 && parts[1] == "rooms") { Reply(s, 200, Hub.RoomInfo(parts[2])); return; }
                    if (parts.Length == 4 && parts[1] == "rooms" && parts[3] == "host") { Reply(s, 200, Hub.HostCheck(parts[2], req.Query)); return; }
                    if (parts.Length == 5 && parts[1] == "rooms" && parts[3] == "host" && parts[4] == "stream")
                    {
                        var conn = Hub.HostStream(parts[2], req.Query, out var room);
                        try { Pump(c, s, conn); } finally { Hub.HostGone(room, conn); }
                        return;
                    }
                    if (parts.Length == 4 && parts[1] == "rooms" && parts[3] == "stream")
                    {
                        var conn = Hub.PlayerStream(parts[2], req.Query, out var room, out var player);
                        try { Pump(c, s, conn); } finally { Hub.PlayerGone(room, player, conn); }
                        return;
                    }
                    if (parts.Length == 4 && parts[1] == "rooms" && parts[3] == "sketch") { Reply(s, 200, Hub.SketchGet(parts[2], req.Query)); return; }
                    if (parts.Length == 3 && parts[1] == "stories") { Reply(s, 200, Hub.StoryGet(parts[2])); return; }
                    throw new ApiError(404, "not_found", "Нет такого адреса");
                }
                if (req.Path == "/health") { Reply(s, 200, Hub.Health()); return; }
                if (req.Path == "/perf") { Reply(s, 200, PerfList(req)); return; }
                if (parts.Length == 2 && parts[0] == "packs") { Pack(s, req, parts[1]); return; }
                if (parts.Length == 1 && parts[0] == "packs") { Reply(s, 200, new JsonObject { ["ok"] = true, ["packs"] = new JsonArray() }); return; }
                if (req.Path == "/shell/log")
                {
                    Write(s, 200, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes(LogText()), new Dictionary<string, string> { ["Cache-Control"] = "no-store" });
                    return;
                }
                if (req.Path == "/shell.js") { Write(s, 200, Mime[".js"], Encoding.UTF8.GetBytes(ShellJs()), null); return; }
                if (req.Path == "/" || req.Path == "/index.html") { File(s, Path.Combine(ResDir, "phone", "index.html"), false); return; }
                if (parts.Length >= 1 && parts.Length <= 2 && parts[0] == "story") { File(s, Path.Combine(ResDir, "phone", "story.html"), false); return; }
                if (req.Path == "/party.js") { File(s, Path.Combine(ResDir, "party.js"), false); return; }
                if (parts.Length > 0 && parts[0] == "game")
                {
                    var rel = string.Join("/", parts.Skip(1));
                    if (rel == "") rel = "index.html";
                    Static(s, Path.Combine(ResDir, "game"), rel, rel == "index.html");
                    return;
                }
                Static(s, Path.Combine(ResDir, "phone"), string.Join("/", parts.Where(p => p != "phone")), false);
                return;
            }
            if (req.Method == "POST")
            {
                if (req.Path == "/shell/log") { Shell.Log("страница: " + Encoding.UTF8.GetString(req.Body)); Reply(s, 200, new JsonObject { ["ok"] = true }); return; }
                var data = BodyJson(req);
                if (req.Path == "/perf") { Reply(s, 200, PerfAdd(req, data)); return; }
                if (parts.Length == 2 && parts[0] == "api" && parts[1] == "rooms") { Reply(s, 200, Hub.CreateRoom(data)); return; }
                if (parts.Length == 4 && parts[0] == "api" && parts[1] == "rooms")
                {
                    JsonObject r = null;
                    switch (parts[3])
                    {
                        case "join": r = Hub.Join(parts[2], data); break;
                        case "event": r = Hub.Event(parts[2], data); break;
                        case "leave": r = Hub.Leave(parts[2], data); break;
                        case "send": r = Hub.Send(parts[2], data); break;
                        case "kick": r = Hub.Kick(parts[2], data); break;
                        case "close": r = Hub.CloseRoom(parts[2], data); break;
                        case "story": r = Hub.StoryPost(parts[2], data); break;
                    }
                    if (r != null) { Reply(s, 200, r); return; }
                }
                if (parts.Length == 3 && parts[0] == "packs" && parts[2] == "rebuild")
                {
                    Reply(s, 200, new JsonObject { ["ok"] = true, ["queued"] = false, ["message"] = "На телевизоре наборы не собираются" });
                    return;
                }
            }
            throw new ApiError(404, "not_found", "Нет такого адреса");
        }

        static void Pack(NetworkStream s, Request req, string file)
        {
            if (!file.EndsWith(".json") || file.Contains("..")) throw new ApiError(404, "not_found", "Нет такого адреса");
            var name = file.Substring(0, file.Length - 5);
            var p = Path.Combine(ResDir, "packs", file);
            if (!System.IO.File.Exists(p) && !string.IsNullOrEmpty(Upstream))
            {
                byte[] up = null;
                lock (UpstreamCache) UpstreamCache.TryGetValue(file, out up);
                if (up == null && DateTime.UtcNow > upstreamDownUntil)
                {
                    try
                    {
                        using (var hc = new System.Net.Http.HttpClient { Timeout = TimeSpan.FromSeconds(4) })
                        {
                            var resp = hc.GetAsync(Upstream.TrimEnd('/') + "/packs/" + Uri.EscapeDataString(name) + ".json").Result;
                            if (resp.IsSuccessStatusCode) up = resp.Content.ReadAsByteArrayAsync().Result;
                        }
                    }
                    catch (Exception e) { upstreamDownUntil = DateTime.UtcNow.AddMinutes(1); Shell.Log("upstream " + name + ": " + e.GetBaseException().Message); }
                    if (up != null) lock (UpstreamCache) UpstreamCache[file] = up;
                }
                if (up != null)
                {
                    Write(s, 200, Mime[".json"], up, new Dictionary<string, string> { ["Cache-Control"] = "no-cache", ["X-Pack-From"] = "upstream" });
                    return;
                }
            }
            if (!System.IO.File.Exists(p))
            {
                Reply(s, 404, new JsonObject { ["ok"] = false, ["error"] = "not_built", ["message"] = "Набор «" + name + "» есть только на сервере" });
                return;
            }
            var bytes = System.IO.File.ReadAllBytes(p);
            var etag = "\"" + Hub.Version + "-" + bytes.Length + "\"";
            if (req.Headers.TryGetValue("If-None-Match", out var inm) && inm.Contains(etag)) { Write(s, 304, null, new byte[0], new Dictionary<string, string> { ["ETag"] = etag }); return; }
            Write(s, 200, Mime[".json"], bytes, new Dictionary<string, string> { ["ETag"] = etag, ["Cache-Control"] = "no-cache" });
        }

        static void Static(NetworkStream s, string root, string rel, bool inject)
        {
            if (rel.Contains("..") || rel.StartsWith("/") || rel.Contains("\\")) throw new ApiError(404, "not_found", "Нет такого адреса");
            File(s, Path.Combine(root, rel.Replace('/', Path.DirectorySeparatorChar)), inject);
        }

        static void File(NetworkStream s, string full, bool inject)
        {
            var ext = Path.GetExtension(full).ToLowerInvariant();
            if (!Mime.ContainsKey(ext) || !System.IO.File.Exists(full)) throw new ApiError(404, "not_found", "Нет такого адреса");
            var bytes = System.IO.File.ReadAllBytes(full);
            if (inject)
            {
                // the bridge must run before the kit and party.js read window.tizen / window.PARTY_URL
                var html = Encoding.UTF8.GetString(bytes);
                int i = html.IndexOf("<head>", StringComparison.OrdinalIgnoreCase);
                var tag = "<script src=\"/shell.js\"></script>";
                html = i >= 0 ? html.Insert(i + 6, tag) : tag + html;
                bytes = Encoding.UTF8.GetBytes(html);
            }
            Write(s, 200, Mime[ext], bytes, new Dictionary<string, string> { ["Cache-Control"] = "no-cache" });
        }

        static void Cors(StringBuilder h)
        {
            h.Append("Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
            h.Append("Access-Control-Allow-Headers: Content-Type, Last-Event-ID, Cache-Control, If-None-Match\r\n");
            h.Append("Access-Control-Expose-Headers: ETag, X-Pack-Built-At\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 86400\r\n");
        }

        static void Write(NetworkStream s, int status, string type, byte[] body, Dictionary<string, string> extra)
        {
            var h = new StringBuilder();
            h.Append("HTTP/1.1 ").Append(status).Append(status == 200 ? " OK" : status == 204 ? " No Content" : status == 304 ? " Not Modified" : " Error").Append("\r\n");
            Cors(h);
            if (type != null) h.Append("Content-Type: ").Append(type).Append("\r\n");
            if (extra != null) foreach (var kv in extra) h.Append(kv.Key).Append(": ").Append(kv.Value).Append("\r\n");
            h.Append("Content-Length: ").Append(body.Length).Append("\r\nConnection: close\r\nServer: PartyHub/").Append(Hub.Version).Append("\r\n\r\n");
            var hb = Encoding.ASCII.GetBytes(h.ToString());
            s.Write(hb, 0, hb.Length);
            if (body.Length > 0) s.Write(body, 0, body.Length);
            s.Flush();
        }

        static void Reply(NetworkStream s, int status, JsonObject obj)
        {
            Write(s, status, "application/json; charset=utf-8", Encoding.UTF8.GetBytes(Hub.Json(obj)), new Dictionary<string, string> { ["Cache-Control"] = "no-store" });
        }

        static void Fail(NetworkStream s, int status, string code, string message)
        {
            try { Reply(s, status, new JsonObject { ["ok"] = false, ["error"] = code, ["message"] = message }); } catch { }
        }

        // Write queued messages to an SSE response until either side closes.
        static void Pump(TcpClient c, NetworkStream s, Conn conn)
        {
            var h = new StringBuilder("HTTP/1.1 200 OK\r\n");
            Cors(h);
            h.Append("Content-Type: text/event-stream; charset=utf-8\r\nCache-Control: no-cache, no-transform\r\nX-Accel-Buffering: no\r\nConnection: close\r\n\r\n");
            var hb = Encoding.ASCII.GetBytes(h.ToString());
            s.Write(hb, 0, hb.Length);
            var pad = Encoding.UTF8.GetBytes(": " + new string(' ', 2048) + "\nretry: 2000\n\n");
            s.Write(pad, 0, pad.Length);
            s.Flush();
            s.WriteTimeout = 20000;
            var lastWrite = DateTime.UtcNow;
            while (true)
            {
                var msgs = new List<JsonObject>();
                bool stop = false;
                if (conn.Q.TryTake(out var first, 1000)) { if (first == null) stop = true; else msgs.Add(first); }
                while (!stop && conn.Q.TryTake(out var more)) { if (more == null) stop = true; else msgs.Add(more); }
                var sb = new StringBuilder();
                foreach (var m in msgs)
                {
                    if (Hub.Str(m["t"]) == "event" && m["seq"] != null) sb.Append("id: ").Append(Hub.Json(m["seq"])).Append('\n');
                    sb.Append("data: ").Append(Hub.Json(m)).Append("\n\n");
                }
                if (sb.Length == 0 && !stop && (DateTime.UtcNow - lastWrite).TotalMilliseconds >= PingEveryMs)
                    sb.Append(": keep-alive\ndata: {\"t\":\"ping\",\"now\":").Append(Hub.NowMs()).Append("}\n\n");
                if (sb.Length > 0)
                {
                    var b = Encoding.UTF8.GetBytes(sb.ToString());
                    s.Write(b, 0, b.Length);
                    s.Flush();
                    lastWrite = DateTime.UtcNow;
                }
                if (stop) break;
                // has the client gone away? A closed socket is readable with nothing to read.
                try { if (c.Client.Poll(0, SelectMode.SelectRead) && c.Client.Available == 0) break; }
                catch { break; }
            }
        }
    }
}
