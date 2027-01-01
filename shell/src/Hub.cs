// Party Hub relay, ported from party/server.py (rooms, host, players, views, events, drawings).
// Same HTTP API, so party.js and the phone page work unchanged. Runs inside every game's .tpk:
// the TV itself is the server. Content packs are not built here: /packs/<name>.json serves a copy
// shipped with the game (res/packs) or answers "not built", and the game falls back to its own data.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace TvShell
{
    public class ApiError : Exception
    {
        public int Status; public string Code;
        public ApiError(int status, string code, string message) : base(message) { Status = status; Code = code; }
    }

    // One open SSE stream: other threads put messages, the connection thread writes them.
    public class Conn
    {
        public readonly BlockingCollection<JsonObject> Q = new BlockingCollection<JsonObject>(2000);
        public volatile bool Closed;
        public void Put(JsonObject m) { if (!Closed) Q.TryAdd(m); }
        public void Close(JsonObject last = null) { if (last != null) Put(last); Closed = true; Q.TryAdd(null); }
    }

    public class Player
    {
        public string Id, Key, Name;
        public JsonObject View, Done, Sketch;
        public bool Seen;
        public Conn Conn;
        public readonly LinkedList<string> Cids = new LinkedList<string>();
        public bool Online => Conn != null;
        public JsonObject Public() => new JsonObject
        {
            ["id"] = Id, ["name"] = Name, ["online"] = Online,
            ["view_id"] = View != null ? Hub.Str(View["id"]) : null,
            ["done"] = Hub.Clone(Done),
        };
        public void AddCid(string c) { Cids.AddLast(c.Length > 40 ? c.Substring(0, 40) : c); while (Cids.Count > 30) Cids.RemoveFirst(); }
    }

    public class Room
    {
        public string Code, Token, Game, Title;
        public string Lang = "ru";        // 'en' | 'ru': language of the phones' own text (1.3.0)
        public DateTime Active = DateTime.UtcNow;
        public readonly List<Player> Players = new List<Player>();   // insertion order
        public Conn Host;
        public long Seq;
        public long AimHumanAt;           // aim events count as a person at the phone at most every 2 s
        public readonly LinkedList<JsonObject> Log = new LinkedList<JsonObject>();
        public void Touch() => Active = DateTime.UtcNow;
        public Player Find(string id) => id == null ? null : Players.FirstOrDefault(p => p.Id == id);
        public JsonObject Info() => new JsonObject { ["code"] = Code, ["game"] = Game, ["title"] = Title, ["lang"] = Lang };
        /// <summary>The TV switched language and reconnects with ?lang=: follow it. True when it changed.</summary>
        public bool SetLang(string v)
        {
            v = Hub.CleanLang(v, null);
            if (v == null || v == Lang) return false;
            Lang = v;
            return true;
        }
        public void ToHost(JsonObject m) { Host?.Put(m); }
        public JsonArray Roster() { var a = new JsonArray(); foreach (var p in Players) if (p.Seen) a.Add(p.Public()); return a; }
    }

    public static class Hub
    {
        public const string Version = "1.5.0";
        public const string DefaultLang = "ru";   // rooms of 1.2 clients (no "lang") are Russian, as before
        public static string CleanLang(string v, string def)
        {
            v = (v ?? "").Trim().ToLowerInvariant();
            return v == "en" || v == "ru" ? v : def;
        }
        const string CodeAlphabet = "ACEHKMPTX2345679";
        const int CodeLen = 4, MaxRooms = 50, MaxPlayers = 30, MaxName = 16, MaxTitle = 40, EventLog = 500;
        const int MaxView = 16 * 1024, MaxValue = 2 * 1024, MaxDrawValue = 16 * 1024, MaxDrawing = 96 * 1024;
        const int MaxSketchPoints = 12000, DefaultSketchPoints = 6000, MaxSketchStrokes = 2000;
        const int TimerGraceMs = 1000, DrawGraceMs = 3000;
        static readonly TimeSpan RoomTtl = TimeSpan.FromHours(2);
        static readonly string[] EventTypes = { "answer", "press", "submit", "action", "draw", "aim" };
        const int MaxAimValue = 256;   // bytes, one crosshair position of an "aim" view (1.4.0)
        // stories (1.5.0): a finished piece of work the TV keeps for the phones (see party/server.py)
        const int MaxStory = 24 * 1024, MaxStories = 100, MaxRoomStories = 30;
        static readonly TimeSpan StoryTtl = TimeSpan.FromDays(90);
        const string StoryAlphabet = "abcdefghkmnpqrstuvwxyz23456789";
        static readonly Regex StoryIdRe = new Regex("^[a-z0-9]{4,16}$");
        static readonly Dictionary<string, JsonObject> Stories = new Dictionary<string, JsonObject>();
        static readonly object StoriesFileLock = new object();
        static string StoriesPath => StatePath == null ? null : (StatePath.EndsWith(".json") ? StatePath.Substring(0, StatePath.Length - 5) : StatePath) + ".stories.json";
        static readonly Dictionary<char, char> CyrFold = new Dictionary<char, char>
            { ['А'] = 'A', ['С'] = 'C', ['Е'] = 'E', ['Н'] = 'H', ['К'] = 'K', ['М'] = 'M', ['Р'] = 'P', ['Т'] = 'T', ['Х'] = 'X' };
        static readonly Regex PtsRe = new Regex("^(?:[0-9A-F][0-9A-Za-z_-][0-9A-F][0-9A-Za-z_-])*$");
        static readonly Regex ColorRe = new Regex("^#[0-9a-fA-F]{6}$");

        public static readonly object Lock = new object();
        public static string StatePath;          // rooms survive a restart of the app (like party-state.json)
        static long dirty, saved;
        static void Dirty() => System.Threading.Interlocked.Increment(ref dirty);
        public static readonly Dictionary<string, Room> Rooms = new Dictionary<string, Room>();
        public static readonly string Boot = Hex(4);
        public static readonly DateTime Started = DateTime.UtcNow;
        public static readonly JsonSerializerOptions JsonOpts = MakeOpts();

        // .NET 8 wants a TypeInfoResolver on custom options; older runtimes have no such property.
        static JsonSerializerOptions MakeOpts()
        {
            var o = new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
            try
            {
                var t = typeof(JsonSerializerOptions);
                var res = t.GetProperty("TypeInfoResolver");
                var def = t.GetProperty("Default");
                if (res != null && def != null && res.CanWrite)
                {
                    var r = res.GetValue(def.GetValue(null));
                    if (r != null) res.SetValue(o, r);
                }
            }
            catch { }
            return o;
        }

        // ---------------------------------------------------------------- helpers
        public static long NowMs() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        public static string Hex(int n) { var b = new byte[n]; RandomNumberGenerator.Fill(b); return string.Concat(b.Select(x => x.ToString("x2"))); }
        public static string TokenUrl(int n)
        {
            var b = new byte[n]; RandomNumberGenerator.Fill(b);
            return Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        }
        public static string Json(JsonNode n) => n == null ? "null" : n.ToJsonString(JsonOpts);
        public static int JsonBytes(JsonNode n) => Encoding.UTF8.GetByteCount(Json(n));
        public static JsonObject Clone(JsonObject o) => o == null ? null : (JsonObject)JsonNode.Parse(o.ToJsonString(JsonOpts));
        public static JsonNode CloneNode(JsonNode o) => o == null ? null : JsonNode.Parse(o.ToJsonString(JsonOpts));
        public static string Str(JsonNode n)
        {
            if (n is JsonValue v)
            {
                if (v.TryGetValue<string>(out var s)) return s;
                if (v.TryGetValue<JsonElement>(out var e) && e.ValueKind == JsonValueKind.String) return e.GetString();
            }
            return null;
        }
        public static bool Truthy(JsonNode n)
        {
            if (n == null) return false;
            if (n is JsonValue v)
            {
                if (v.TryGetValue<bool>(out var b)) return b;
                if (v.TryGetValue<JsonElement>(out var e))
                {
                    switch (e.ValueKind)
                    {
                        case JsonValueKind.True: return true;
                        case JsonValueKind.False: case JsonValueKind.Null: return false;
                        case JsonValueKind.Number: return e.GetDouble() != 0;
                        case JsonValueKind.String: return e.GetString().Length > 0;
                    }
                }
                var s = Str(v); if (s != null) return s.Length > 0;
                if (TryNum(v, out var d)) return d != 0;
                return true;
            }
            if (n is JsonArray a) return a.Count > 0;
            if (n is JsonObject o) return o.Count > 0;
            return true;
        }
        public static bool TryNum(JsonNode n, out double d)
        {
            d = 0;
            if (!(n is JsonValue v)) return false;
            if (v.TryGetValue<JsonElement>(out var e)) { if (e.ValueKind == JsonValueKind.Number) { d = e.GetDouble(); return true; } return false; }
            if (v.TryGetValue<bool>(out _)) return false;
            if (v.TryGetValue<double>(out d)) return true;
            if (v.TryGetValue<long>(out var l)) { d = l; return true; }
            if (v.TryGetValue<int>(out var i)) { d = i; return true; }
            return false;
        }
        static bool TryInt(JsonNode n, out long l)
        {
            l = 0;
            if (!(n is JsonValue v)) return false;
            if (v.TryGetValue<JsonElement>(out var e)) return e.ValueKind == JsonValueKind.Number && e.TryGetInt64(out l);
            if (v.TryGetValue<bool>(out _)) return false;
            if (v.TryGetValue<long>(out l)) return true;
            if (v.TryGetValue<int>(out var i)) { l = i; return true; }
            return false;
        }
        static bool Same(string a, string b)
        {
            if (a == null || b == null) return false;
            return CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));
        }
        public static string FoldCode(string raw)
        {
            var sb = new StringBuilder();
            foreach (var ch in (raw ?? "").Trim().ToUpperInvariant()) sb.Append(CyrFold.TryGetValue(ch, out var c) ? c : ch);
            return sb.ToString();
        }
        static string CleanText(JsonNode raw, int limit)
        {
            var s = Str(raw);
            if (s == null) return "";
            var sb = new StringBuilder();
            foreach (var ch in s) sb.Append(char.IsControl(ch) ? ' ' : ch);
            s = string.Join(" ", sb.ToString().Split((char[])null, StringSplitOptions.RemoveEmptyEntries));
            if (s.Length > limit) s = s.Substring(0, limit);
            return s.Trim();
        }

        // ---------------------------------------------------------------- housekeeping
        static string NewCode()
        {
            for (int i = 0; i < 10000; i++)
            {
                var sb = new StringBuilder();
                for (int k = 0; k < CodeLen; k++) sb.Append(CodeAlphabet[RandomNumberGenerator.GetInt32(CodeAlphabet.Length)]);
                if (!Rooms.ContainsKey(sb.ToString())) return sb.ToString();
            }
            return null;
        }

        static void DropRoom(Room r, string reason)
        {
            Dirty();
            if (Rooms.TryGetValue(r.Code, out var cur) && cur == r) Rooms.Remove(r.Code);
            foreach (var p in r.Players) { if (p.Conn != null) { p.Conn.Close(new JsonObject { ["t"] = "closed", ["reason"] = reason }); p.Conn = null; } }
            if (r.Host != null) { r.Host.Close(new JsonObject { ["t"] = "closed", ["reason"] = reason }); r.Host = null; }
        }

        public static void SaveIfDirty()
        {
            if (StatePath == null) return;
            long d = System.Threading.Interlocked.Read(ref dirty);
            if (d == saved) return;
            string text;
            lock (Lock)
            {
                var rooms = new JsonArray();
                foreach (var r in Rooms.Values)
                {
                    var players = new JsonArray();
                    foreach (var p in r.Players)
                        players.Add(new JsonObject { ["id"] = p.Id, ["key"] = p.Key, ["name"] = p.Name, ["view"] = Clone(p.View),
                                                     ["done"] = Clone(p.Done), ["seen"] = p.Seen, ["sketch"] = Clone(p.Sketch) });
                    rooms.Add(new JsonObject { ["code"] = r.Code, ["token"] = r.Token, ["game"] = r.Game, ["title"] = r.Title, ["lang"] = r.Lang,
                                               ["active"] = new DateTimeOffset(r.Active).ToUnixTimeSeconds(), ["players"] = players });
                }
                text = Json(new JsonObject { ["version"] = 1, ["rooms"] = rooms });
            }
            try
            {
                var tmp = StatePath + ".tmp";
                File.WriteAllText(tmp, text);
                File.Move(tmp, StatePath, true);
                saved = d;
            }
            catch (Exception e) { Shell.Log("state save: " + e.Message); }
        }

        // ---------------------------------------------------------------- stories (1.5.0)
        static void LoadStories()
        {
            var path = StoriesPath;
            if (path == null || !File.Exists(path)) return;
            try
            {
                var data = JsonNode.Parse(File.ReadAllText(path)) as JsonObject;
                long cutoff = NowMs() - (long)StoryTtl.TotalMilliseconds;
                lock (Lock)
                    foreach (var n in (data?["stories"] as JsonArray) ?? new JsonArray())
                    {
                        if (!(n is JsonObject st)) continue;
                        var id = Str(st["id"]);
                        if (id == null || !StoryIdRe.IsMatch(id) || !(st["story"] is JsonObject) || !TryInt(st["at"], out var at) || at < cutoff) continue;
                        Stories[id] = Clone(st);
                    }
            }
            catch (Exception e) { Shell.Log("stories load: " + e.Message); }
        }

        static void SaveStories()
        {
            var path = StoriesPath;
            if (path == null) return;
            lock (StoriesFileLock)
            {
                string text;
                lock (Lock)
                {
                    var list = new JsonArray();
                    foreach (var st in Stories.Values.OrderBy(x => TryInt(x["at"], out var a) ? a : 0)) list.Add(Clone(st));
                    text = Json(new JsonObject { ["version"] = 1, ["stories"] = list });
                }
                try { var tmp = path + ".tmp"; File.WriteAllText(tmp, text); File.Move(tmp, path, true); }
                catch (Exception e) { Shell.Log("stories save: " + e.Message); }
            }
        }

        static long StoryAt(JsonObject st) => TryInt(st["at"], out var a) ? a : 0;

        public static JsonObject StoryPost(string code, JsonObject data)
        {
            var story = data["story"] as JsonObject;
            if (story == null || story.Count == 0) throw new ApiError(400, "bad_story", "Нужна история (JSON-объект)");
            if (JsonBytes(story) > MaxStory) throw new ApiError(413, "too_large", "Слишком длинная история");
            string sid;
            lock (Lock)
            {
                var r = GetRoom(code); NeedHost(r, Str(data["token"])); r.Touch();
                long cutoff = NowMs() - (long)StoryTtl.TotalMilliseconds;
                foreach (var k in Stories.Where(kv => StoryAt(kv.Value) < cutoff).Select(kv => kv.Key).ToList()) Stories.Remove(k);
                sid = Str(data["id"]);
                if (sid != null && Stories.TryGetValue(sid, out var old) && Str(old["room"]) == r.Code && Same(Str(old["token"]), r.Token))
                {
                    old["story"] = Clone(story); old["at"] = NowMs();
                }
                else
                {
                    if (Stories.Values.Count(x => Str(x["room"]) == r.Code && Same(Str(x["token"]), r.Token)) >= MaxRoomStories)
                        throw new ApiError(429, "too_many", "Слишком много историй из одной комнаты");
                    while (Stories.Count >= MaxStories) Stories.Remove(Stories.OrderBy(kv => StoryAt(kv.Value)).First().Key);
                    var b = new byte[1];
                    do
                    {
                        var sb = new StringBuilder();
                        for (int i = 0; i < 6; i++) { RandomNumberGenerator.Fill(b); sb.Append(StoryAlphabet[b[0] % StoryAlphabet.Length]); }
                        sid = sb.ToString();
                    } while (Stories.ContainsKey(sid));
                    Stories[sid] = new JsonObject { ["id"] = sid, ["room"] = r.Code, ["token"] = r.Token, ["at"] = NowMs(), ["story"] = Clone(story) };
                }
            }
            SaveStories();
            return new JsonObject { ["ok"] = true, ["id"] = sid, ["path"] = "/story/" + sid };
        }

        public static JsonObject StoryGet(string sid)
        {
            lock (Lock)
            {
                if (sid == null || !StoryIdRe.IsMatch(sid) || !Stories.TryGetValue(sid, out var st) || StoryAt(st) < NowMs() - (long)StoryTtl.TotalMilliseconds)
                    throw new ApiError(404, "no_story", "Такой истории нет (или её срок вышел)");
                return new JsonObject { ["ok"] = true, ["id"] = sid, ["at"] = StoryAt(st), ["story"] = Clone(st["story"] as JsonObject) };
            }
        }

        public static void Load()
        {
            LoadStories();
            if (StatePath == null || !File.Exists(StatePath)) return;
            try
            {
                var snap = JsonNode.Parse(File.ReadAllText(StatePath)) as JsonObject;
                var cutoff = DateTimeOffset.UtcNow.ToUnixTimeSeconds() - (long)RoomTtl.TotalSeconds;
                lock (Lock)
                {
                    foreach (var rn in (snap?["rooms"] as JsonArray) ?? new JsonArray())
                    {
                        if (!(rn is JsonObject rd) || !TryInt(rd["active"], out var act) || act < cutoff) continue;
                        var r = new Room { Code = Str(rd["code"]), Token = Str(rd["token"]), Game = Str(rd["game"]) ?? "", Title = Str(rd["title"]) ?? "",
                                           Lang = CleanLang(Str(rd["lang"]), DefaultLang),
                                           Active = DateTimeOffset.FromUnixTimeSeconds(act).UtcDateTime };
                        if (r.Code == null || r.Token == null) continue;
                        foreach (var pn in (rd["players"] as JsonArray) ?? new JsonArray())
                        {
                            if (!(pn is JsonObject pd)) continue;
                            r.Players.Add(new Player { Id = Str(pd["id"]), Key = Str(pd["key"]), Name = Str(pd["name"]) ?? "",
                                View = Clone(pd["view"] as JsonObject), Done = Clone(pd["done"] as JsonObject),
                                Seen = Truthy(pd["seen"]), Sketch = Clone(pd["sketch"] as JsonObject) });
                        }
                        Rooms[r.Code] = r;
                    }
                }
                Shell.Log("rooms restored: " + Rooms.Count);
            }
            catch (Exception e) { Shell.Log("state load: " + e.Message); }
        }

        public static void Expire()
        {
            lock (Lock)
            {
                var cutoff = DateTime.UtcNow - RoomTtl;
                foreach (var r in Rooms.Values.Where(x => x.Active < cutoff).ToList()) DropRoom(r, "expired");
            }
        }

        static Room GetRoom(string code)
        {
            if (!Rooms.TryGetValue(FoldCode(code), out var r)) throw new ApiError(404, "no_room", "Комната не найдена");
            return r;
        }
        static void NeedHost(Room r, string token) { if (!Same(r.Token, token)) throw new ApiError(403, "forbidden", "Неверный ключ ведущего"); }
        static Player NeedPlayer(Room r, JsonNode pid, JsonNode key) => NeedPlayer(r, Str(pid), Str(key));
        static Player NeedPlayer(Room r, string pid, string key)
        {
            var p = r.Find(pid);
            if (p == null) throw new ApiError(410, "gone", "Игрока нет в комнате");
            if (!Same(p.Key, key)) throw new ApiError(403, "forbidden", "Неверный ключ игрока");
            return p;
        }
        static JsonObject Ok() => new JsonObject { ["ok"] = true };

        // ---------------------------------------------------------------- API (all called by Http)
        public static JsonObject Health() { lock (Lock) return new JsonObject
        {
            ["ok"] = true, ["name"] = "party-hub", ["version"] = Version, ["boot"] = Boot,
            ["uptime"] = (long)(DateTime.UtcNow - Started).TotalSeconds, ["rooms"] = Rooms.Count,
            ["players"] = Rooms.Values.Sum(r => r.Players.Count), ["packs"] = new JsonArray(),
            ["langs"] = new JsonArray("en", "ru"), ["now"] = NowMs(), ["tv"] = true,
        }; }

        public static JsonObject RoomInfo(string code) { lock (Lock)
        {
            var r = GetRoom(code);
            return new JsonObject { ["ok"] = true, ["room"] = r.Info(), ["players"] = r.Roster().Count, ["host_online"] = r.Host != null };
        } }

        public static JsonObject CreateRoom(JsonObject data)
        {
            string game = CleanText(data["game"], 32), title = CleanText(data["title"], MaxTitle);
            string lang = CleanLang(Str(data["lang"]), DefaultLang);
            if (title == "") title = lang == "en" ? "Game" : "Игра";
            lock (Lock)
            {
                if (Rooms.Count >= MaxRooms)
                {
                    var idle = Rooms.Values.Where(x => x.Host == null && (DateTime.UtcNow - x.Active).TotalMinutes > 10).OrderBy(x => x.Active).FirstOrDefault();
                    if (idle == null) throw new ApiError(503, "busy", "Слишком много комнат");
                    DropRoom(idle, "expired");
                }
                var code = NewCode() ?? throw new ApiError(503, "busy", "Слишком много комнат");
                var r = new Room { Code = code, Token = TokenUrl(18), Game = game, Title = title, Lang = lang };
                Rooms[code] = r;
                Dirty();
                return new JsonObject { ["ok"] = true, ["code"] = r.Code, ["token"] = r.Token, ["room"] = r.Info(), ["boot"] = Boot, ["now"] = NowMs() };
            }
        }

        public static JsonObject HostCheck(string code, Dictionary<string, string> q) { lock (Lock)
        {
            var r = GetRoom(code); NeedHost(r, Q(q, "token")); r.Touch();
            if (r.SetLang(Q(q, "lang"))) Dirty();
            return new JsonObject { ["ok"] = true, ["room"] = r.Info(), ["players"] = r.Roster(), ["boot"] = Boot, ["now"] = NowMs() };
        } }

        public static JsonObject SketchGet(string code, Dictionary<string, string> q) { lock (Lock)
        {
            var r = GetRoom(code); NeedHost(r, Q(q, "token")); r.Touch();
            var p = r.Find(Q(q, "player") ?? "") ?? throw new ApiError(410, "gone", "Игрока нет в комнате");
            return new JsonObject { ["ok"] = true, ["player"] = p.Id, ["sketch"] = Clone(p.Sketch),
                                    ["view_id"] = p.View != null ? Str(p.View["id"]) : null, ["done"] = Clone(p.Done) };
        } }

        static string Q(Dictionary<string, string> q, string k) => q.TryGetValue(k, out var v) ? v : null;

        public static JsonObject Join(string code, JsonObject data) { lock (Lock)
        {
            var r = GetRoom(code); r.Touch();
            string pid = Str(data["id"]), key = Str(data["key"]);
            var p = r.Find(pid);
            bool rejoined;
            if (p != null && Same(p.Key, key)) rejoined = true;
            else if (Truthy(data["rejoin"])) throw new ApiError(410, "gone", "Игрока нет в комнате");
            else
            {
                rejoined = false;
                var name = CleanText(data["name"], MaxName);
                if (name == "") throw new ApiError(400, "bad_name", "Введи имя");
                if (r.Players.Count >= MaxPlayers) throw new ApiError(409, "full", "В комнате нет мест");
                var taken = new HashSet<string>(r.Players.Select(x => x.Name.ToLowerInvariant()));
                string baseName = name; int n = 2;
                while (taken.Contains(name.ToLowerInvariant()))
                {
                    var suffix = " " + n;
                    name = baseName.Substring(0, Math.Min(baseName.Length, MaxName - suffix.Length)) + suffix;
                    n++;
                }
                p = new Player { Id = "p" + Hex(4), Key = TokenUrl(18), Name = name };
                r.Players.Add(p);
                Dirty();
                Awake.Human("phone: new player");   // a reconnect (rejoin with the key) does not count
            }
            return new JsonObject { ["ok"] = true, ["id"] = p.Id, ["key"] = p.Key, ["name"] = p.Name, ["rejoined"] = rejoined, ["room"] = r.Info(), ["now"] = NowMs() };
        } }

        public static JsonObject Leave(string code, JsonObject data) { lock (Lock)
        {
            var r = GetRoom(code);
            var p = NeedPlayer(r, data["id"], data["key"]);
            Remove(r, p, null);
            if (p.Seen) r.ToHost(new JsonObject { ["t"] = "leave", ["player"] = p.Public(), ["gone"] = true, ["now"] = NowMs() });
            return Ok();
        } }

        static void Remove(Room r, Player p, JsonObject last)
        {
            r.Players.Remove(p);
            Dirty();
            if (p.Conn != null) { p.Conn.Close(last); p.Conn = null; }
        }

        public static JsonObject Kick(string code, JsonObject data) { lock (Lock)
        {
            var r = GetRoom(code); NeedHost(r, Str(data["token"]));
            var p = r.Find(Str(data["player"])) ?? throw new ApiError(410, "gone", "Игрока нет в комнате");
            Remove(r, p, new JsonObject { ["t"] = "kicked" });
            return Ok();
        } }

        public static JsonObject CloseRoom(string code, JsonObject data) { lock (Lock)
        {
            var r = GetRoom(code); NeedHost(r, Str(data["token"]));
            DropRoom(r, "closed");
            return Ok();
        } }

        public static JsonObject Event(string code, JsonObject data)
        {
            var etype = Str(data["type"]);
            if (etype == null || !EventTypes.Contains(etype)) throw new ApiError(400, "bad_type", "Неизвестный тип события");
            var value = data["value"];
            int cap = etype == "draw" ? MaxDrawValue : etype == "aim" ? MaxAimValue : MaxValue;
            if (JsonBytes(value) > cap) throw new ApiError(413, "too_large", "Слишком длинный ответ");
            string viewId = Str(data["view_id"]), cid = Str(data["cid"]);
            if (etype == "aim") return Aim(code, data, value, viewId);
            lock (Lock)
            {
                long at = NowMs();
                var r = GetRoom(code);
                var p = NeedPlayer(r, data["id"], data["key"]);
                r.Touch();
                // a person pressed something on a phone (a network retry of the same action does not count again)
                if (cid == null || !p.Cids.Contains(cid.Length > 40 ? cid.Substring(0, 40) : cid)) Awake.Human("phone: " + etype);
                var v = p.View ?? new JsonObject();
                if (string.IsNullOrEmpty(viewId) || Str(v["id"]) != viewId) throw new ApiError(409, "stale", "Этот экран уже сменился");
                bool drawing = Str(v["type"]) == "draw";
                if (etype == "draw" && !drawing) throw new ApiError(400, "bad_type", "Этот экран не для рисования");
                if (cid != null && p.Cids.Contains(cid.Length > 40 ? cid.Substring(0, 40) : cid))
                    return new JsonObject { ["ok"] = true, ["at"] = at, ["duplicate"] = true, ["done"] = Clone(p.Done) };
                bool repeat = Truthy(v["repeat"]);
                if (p.Done != null && etype == "draw") throw new ApiError(409, "locked", "Рисунок уже сдан");
                if (p.Done != null && !repeat)
                    return new JsonObject { ["ok"] = true, ["at"] = CloneNode(p.Done["at"]), ["duplicate"] = true, ["done"] = Clone(p.Done) };
                if (Truthy(v["locked"])) throw new ApiError(409, "locked", "Сейчас отвечать нельзя");
                long sent = TryInt(v["sent"], out var s0) && s0 != 0 ? s0 : at;
                if (v["timer"] is JsonObject timer && TryNum(timer["seconds"], out var secs))
                {
                    int grace = drawing ? DrawGraceMs : TimerGraceMs;
                    if (at > sent + secs * 1000 + grace) throw new ApiError(409, "late", "Время вышло");
                }
                if (etype == "draw")
                {
                    var sk = SketchOf(p, viewId);
                    long rev = ApplyDraw(sk, value, SketchLimit(v));
                    if (cid != null) p.AddCid(cid);
                    Dirty();
                    r.ToHost(new JsonObject { ["t"] = "draw", ["event"] = new JsonObject {
                        ["player"] = p.Id, ["view_id"] = viewId, ["type"] = "draw",
                        ["value"] = new JsonObject { ["ops"] = CloneNode(value["ops"]), ["rev"] = rev },
                        ["at"] = at, ["ms"] = Math.Max(0, at - sent) } });
                    return new JsonObject { ["ok"] = true, ["at"] = at, ["rev"] = rev, ["done"] = null };
                }
                JsonNode doneValue = CloneNode(value), evValue = CloneNode(value);
                if (drawing && etype == "submit")
                {
                    var sk = SketchOf(p, viewId);
                    var strokes = (JsonArray)sk["strokes"];
                    doneValue = new JsonObject { ["strokes"] = strokes.Count, ["points"] = CloneNode(sk["points"]) };
                    evValue = new JsonObject { ["strokes"] = CloneNode(strokes), ["points"] = CloneNode(sk["points"]),
                                               ["rev"] = CloneNode(sk["rev"]), ["aspect"] = v["aspect"] != null ? CloneNode(v["aspect"]) : 1 };
                }
                var ev = new JsonObject { ["player"] = p.Id, ["view_id"] = viewId, ["type"] = etype, ["value"] = evValue, ["at"] = at, ["ms"] = Math.Max(0, at - sent) };
                if (!repeat) p.Done = new JsonObject { ["view_id"] = viewId, ["type"] = etype, ["value"] = doneValue, ["at"] = at };
                if (cid != null) p.AddCid(cid);
                r.Seq++;
                var msg = new JsonObject { ["t"] = "event", ["seq"] = r.Seq, ["event"] = ev };
                r.Log.AddLast(msg); while (r.Log.Count > EventLog) r.Log.RemoveFirst();
                r.ToHost(Clone(msg));
                Dirty();
                return new JsonObject { ["ok"] = true, ["at"] = at, ["done"] = Clone(p.Done) };
            }
        }

        /// <summary>A crosshair position from an "aim" view (1.4.0): checked and relayed to the host at once as
        /// {"t":"aim"}; no seq, no log, no replay, no "done", nothing saved. Shots are ordinary "action" events.</summary>
        static JsonObject Aim(string code, JsonObject data, JsonNode value, string viewId)
        {
            if (!(value is JsonObject o) || !AimNum(o["x"]) || !AimNum(o["y"])) throw new ApiError(400, "bad_aim", "Нужны координаты x и y");
            lock (Lock)
            {
                long at = NowMs();
                var r = GetRoom(code);
                var p = NeedPlayer(r, data["id"], data["key"]);
                r.Touch();
                if (at - r.AimHumanAt >= 2000) { r.AimHumanAt = at; Awake.Human("phone: aim"); }
                var v = p.View ?? new JsonObject();
                if (string.IsNullOrEmpty(viewId) || Str(v["id"]) != viewId) throw new ApiError(409, "stale", "Этот экран уже сменился");
                if (Str(v["type"]) != "aim") throw new ApiError(400, "bad_type", "Этот экран не для прицеливания");
                if (Truthy(v["locked"])) throw new ApiError(409, "locked", "Сейчас отвечать нельзя");
                r.ToHost(new JsonObject { ["t"] = "aim", ["event"] = new JsonObject {
                    ["player"] = p.Id, ["view_id"] = viewId, ["type"] = "aim", ["value"] = CloneNode(value), ["at"] = at } });
                return new JsonObject { ["ok"] = true, ["at"] = at };
            }
        }
        static bool AimNum(JsonNode n) => TryNum(n, out var d) && !double.IsNaN(d) && !double.IsInfinity(d) && Math.Abs(d) < 100000;

        public static JsonObject Send(string code, JsonObject data)
        {
            JsonNode view = data["view"], patch = data["patch"];
            if ((view == null) == (patch == null)) throw new ApiError(400, "bad_view", "Нужно поле view или patch");
            var payload = (view ?? patch) as JsonObject ?? throw new ApiError(400, "bad_view", "view должен быть объектом");
            if (!DrawingSizeOk(payload)) throw new ApiError(413, "too_large", "Слишком большой экран");
            if (view != null && Str(payload["type"]) == null) throw new ApiError(400, "bad_view", "У view должно быть поле type");
            var to = data["to"];
            lock (Lock)
            {
                long at = NowMs();
                var r = GetRoom(code); NeedHost(r, Str(data["token"])); r.Touch();
                List<Player> targets;
                if (to == null || Str(to) == "all") targets = r.Players.ToList();
                else
                {
                    var ids = to is JsonArray arr ? arr.Select(Str).ToList() : new List<string> { Str(to) };
                    targets = ids.Where(i => i != null).Select(r.Find).Where(x => x != null).ToList();
                }
                string viewId = null;
                bool newScreen = false;
                if (view != null)
                {
                    viewId = Str(payload["id"]);
                    if (string.IsNullOrEmpty(viewId)) viewId = "v" + Hex(4);
                }
                foreach (var p in targets)
                {
                    if (view != null)
                    {
                        var nv = Clone(payload);
                        nv["id"] = viewId; nv["sent"] = at;
                        if (p.View == null || Str(p.View["id"]) != viewId) { p.Done = null; newScreen = true; }
                        else nv["sent"] = p.View["sent"] != null ? CloneNode(p.View["sent"]) : at;
                        p.View = nv;
                    }
                    else
                    {
                        if (p.View == null) continue;
                        var nv = Clone(p.View);
                        foreach (var kv in payload)
                        {
                            if (kv.Key == "id" || kv.Key == "sent") continue;
                            if (kv.Value == null) nv.Remove(kv.Key); else nv[kv.Key] = CloneNode(kv.Value);
                        }
                        p.View = nv;
                    }
                    p.Conn?.Put(new JsonObject { ["t"] = "view", ["view"] = Clone(p.View), ["done"] = Clone(p.Done), ["now"] = at });
                }
                Dirty();
                // the game moved on (a round/question/turn starts, results): a new screen on the phones, not a
                // patch (timers, locks) and not the same screen again. Counts only inside the human window.
                if (newScreen) Awake.Game("new screen on the phones");
                var delivered = new JsonArray(); foreach (var p in targets) delivered.Add(p.Id);
                return new JsonObject { ["ok"] = true, ["at"] = at, ["view_id"] = viewId, ["delivered"] = delivered };
            }
        }

        // ---------------------------------------------------------------- SSE
        public static Conn HostStream(string code, Dictionary<string, string> q, out Room room)
        {
            lock (Lock)
            {
                var r = room = GetRoom(code); NeedHost(r, Q(q, "token")); r.Touch();
                if (r.SetLang(Q(q, "lang"))) Dirty();
                var conn = new Conn();
                r.Host?.Close(new JsonObject { ["t"] = "replaced" });
                r.Host = conn;
                conn.Put(new JsonObject { ["t"] = "hello", ["room"] = r.Info(), ["boot"] = Boot, ["seq"] = r.Seq, ["players"] = r.Roster(), ["now"] = NowMs() });
                if (long.TryParse(Q(q, "since") ?? "", out var since))
                {
                    bool fresh = Q(q, "boot") != Boot;
                    foreach (var m in r.Log) if (fresh || (TryInt(m["seq"], out var sq) && sq > since)) conn.Put(Clone(m));
                }
                // + the room: a TV that came back in another language
                foreach (var p in r.Players) p.Conn?.Put(new JsonObject { ["t"] = "host", ["online"] = true, ["room"] = r.Info() });
                return conn;
            }
        }
        public static void HostGone(Room r, Conn conn)
        {
            lock (Lock)
            {
                if (r.Host != conn) return;
                r.Host = null;
                foreach (var p in r.Players) p.Conn?.Put(new JsonObject { ["t"] = "host", ["online"] = false });
            }
        }

        public static Conn PlayerStream(string code, Dictionary<string, string> q, out Room room, out Player player)
        {
            lock (Lock)
            {
                var r = room = GetRoom(code);
                var p = player = NeedPlayer(r, Q(q, "id"), Q(q, "key"));
                r.Touch();
                var conn = new Conn();
                bool wasOnline = p.Conn != null;
                if (wasOnline) p.Conn.Close(new JsonObject { ["t"] = "replaced" });
                p.Conn = conn;
                var hello = new JsonObject { ["t"] = "hello", ["player"] = new JsonObject { ["id"] = p.Id, ["name"] = p.Name },
                    ["room"] = r.Info(), ["view"] = Clone(p.View), ["done"] = Clone(p.Done), ["host_online"] = r.Host != null, ["boot"] = Boot, ["now"] = NowMs() };
                if (p.View != null && Str(p.View["type"]) == "draw" && p.Sketch != null && Str(p.Sketch["view_id"]) == Str(p.View["id"]))
                    hello["sketch"] = Clone(p.Sketch);
                conn.Put(hello);
                if (!p.Seen) { p.Seen = true; Dirty(); r.ToHost(new JsonObject { ["t"] = "join", ["player"] = p.Public(), ["now"] = NowMs() }); }
                else if (!wasOnline) r.ToHost(new JsonObject { ["t"] = "rejoin", ["player"] = p.Public(), ["now"] = NowMs() });
                return conn;
            }
        }
        public static void PlayerGone(Room r, Player p, Conn conn)
        {
            lock (Lock)
            {
                if (p.Conn != conn) return;
                p.Conn = null;
                if (r.Players.Contains(p) && Rooms.TryGetValue(r.Code, out var cur) && cur == r)
                    r.ToHost(new JsonObject { ["t"] = "leave", ["player"] = p.Public(), ["now"] = NowMs() });
            }
        }

        // ---------------------------------------------------------------- drawings
        static JsonObject SketchOf(Player p, string viewId)
        {
            if (p.Sketch == null || Str(p.Sketch["view_id"]) != viewId)
                p.Sketch = new JsonObject { ["view_id"] = viewId, ["strokes"] = new JsonArray(), ["rev"] = 0, ["points"] = 0 };
            return p.Sketch;
        }
        static int SketchLimit(JsonObject view)
        {
            long n = TryInt(view["max_points"], out var m) && m != 0 ? m : DefaultSketchPoints;
            return (int)Math.Max(100, Math.Min(MaxSketchPoints, n));
        }
        static bool GoodId(JsonNode n, out long id) => TryInt(n, out id) && id >= 0 && id < 10000000;
        static bool GoodPts(JsonNode n, out string s) { s = Str(n); return s != null && s.Length % 4 == 0 && PtsRe.IsMatch(s); }

        static long ApplyDraw(JsonObject sk, JsonNode value, int limit)
        {
            var bad = new ApiError(400, "bad_draw", "Неверные данные рисунка");
            var ops = (value as JsonObject)?["ops"] as JsonArray;
            if (ops == null || ops.Count == 0 || ops.Count > 400) throw bad;
            var strokes = (JsonArray)sk["strokes"];
            var ids = new Dictionary<long, int>();
            foreach (var st in strokes) { TryInt(st["id"], out var sid); ids[sid] = Str(st["p"]).Length / 4; }
            TryInt(sk["points"], out var pts0);
            long points = pts0; int count = strokes.Count;
            foreach (var opn in ops)
            {
                var op = opn as JsonArray;
                string kind = op != null && op.Count > 0 ? Str(op[0]) : null;
                if (kind == "n" && op.Count == 5)
                {
                    if (!GoodId(op[1], out var sid) || ids.ContainsKey(sid) || !GoodPts(op[4], out var p)) throw bad;
                    var c = Str(op[2]);
                    if (!(c == "E" || (c != null && ColorRe.IsMatch(c)))) throw bad;
                    if (!TryInt(op[3], out var w) || w < 1 || w > 250) throw bad;
                    ids[sid] = p.Length / 4; points += p.Length / 4; count++;
                }
                else if (kind == "a" && op.Count == 3)
                {
                    if (!GoodId(op[1], out var sid) || !ids.ContainsKey(sid) || !GoodPts(op[2], out var p)) throw bad;
                    points += p.Length / 4;
                }
                else if (kind == "u" && op.Count == 2)
                {
                    if (!GoodId(op[1], out var sid)) throw bad;
                    if (ids.TryGetValue(sid, out var had)) { points -= had; ids.Remove(sid); count--; }
                }
                else if (kind == "x" && op.Count == 1) { ids.Clear(); points = 0; count = 0; }
                else throw bad;
                if (points > limit || count > MaxSketchStrokes) throw new ApiError(413, "too_large", "Холст заполнен");
            }
            foreach (var opn in ops)
            {
                var op = (JsonArray)opn;
                var kind = Str(op[0]);
                if (kind == "n") strokes.Add(new JsonObject { ["id"] = CloneNode(op[1]), ["c"] = Str(op[2]), ["w"] = CloneNode(op[3]), ["p"] = Str(op[4]) });
                else if (kind == "a")
                {
                    TryInt(op[1], out var sid);
                    for (int i = strokes.Count - 1; i >= 0; i--)
                    {
                        TryInt(strokes[i]["id"], out var x);
                        if (x == sid) { strokes[i]["p"] = Str(strokes[i]["p"]) + Str(op[2]); break; }
                    }
                }
                else if (kind == "u")
                {
                    TryInt(op[1], out var sid);
                    for (int i = strokes.Count - 1; i >= 0; i--) { TryInt(strokes[i]["id"], out var x); if (x == sid) strokes.RemoveAt(i); }
                }
                else strokes.Clear();
            }
            TryInt(sk["rev"], out var rev);
            sk["points"] = points;
            sk["rev"] = rev + 1;
            return rev + 1;
        }

        static bool DrawingSizeOk(JsonObject payload)
        {
            var rest = new JsonObject();
            foreach (var kv in payload) if (kv.Key != "drawing") rest[kv.Key] = CloneNode(kv.Value);
            if (JsonBytes(rest) > MaxView) return false;
            var d = payload["drawing"];
            return d == null || JsonBytes(d) <= MaxDrawing;
        }
    }
}
