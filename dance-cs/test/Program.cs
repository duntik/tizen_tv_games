// Offline checks of the plain .NET parts: dotnet run --project dance-cs/test/DanceTest.csproj
using System;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;

namespace TvDance
{
    public static class Program
    {
        static int fails, checks;

        static void Check(bool ok, string what)
        {
            checks++;
            if (!ok) { fails++; Console.WriteLine("FAIL " + what); }
        }

        public static int Main()
        {
            var dir = Path.Combine(Path.GetTempPath(), "tvdance-test-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            Log.Init(dir);

            BackKeys();
            SettingsFile(dir);
            Texts();
            UserAgents();
            Server(dir);

            Console.WriteLine((fails == 0 ? "OK " : "FAILED ") + (checks - fails) + "/" + checks + " checks");
            return fails == 0 ? 0 : 1;
        }

        static void BackKeys()
        {
            // a tap with Up
            var b = new BackKey();
            Check(b.Down(0) == BackKey.Act.None, "tap: down");
            Check(b.Tick(100) == BackKey.Act.None, "tap: tick");
            Check(b.Up(150) == BackKey.Act.Short, "tap: up = short");
            Check(b.Tick(2000) == BackKey.Act.None, "tap: nothing after");

            // a hold with auto-repeat (first repeat after 500 ms, then every 100 ms)
            b = new BackKey();
            b.Down(1000);
            var acts = new System.Collections.Generic.List<BackKey.Act>();
            for (long t = 1100; t <= 1450; t += 100) acts.Add(b.Tick(t));
            for (long t = 1500; t <= 2300; t += 100) { acts.Add(b.Down(t)); acts.Add(b.Tick(t + 50)); }
            acts.Add(b.Up(2350));
            Check(acts.Count(a => a == BackKey.Act.Long) == 1 && !acts.Contains(BackKey.Act.Short), "hold with repeats = one long, no short");

            // the remote never sends Up: a tap is settled as short, never as long
            b = new BackKey();
            b.Down(5000);
            var r = BackKey.Act.None;
            for (long t = 5100; t <= 7000 && r == BackKey.Act.None; t += 100) r = b.Tick(t);
            Check(r == BackKey.Act.Short, "lost Up = short");
            Check(b.Tick(9000) == BackKey.Act.None, "lost Up: settled once");
            // and the next press still works
            Check(b.Down(10000) == BackKey.Act.None, "after lost Up: new press");
            Check(b.Up(10100) == BackKey.Act.Short, "after lost Up: short");

            // hold with a long auto-repeat delay (800 ms): short first (menu), then long (exit)
            b = new BackKey();
            b.Down(20000);
            var seq = new System.Collections.Generic.List<BackKey.Act>();
            for (long t = 20100; t < 20800; t += 100) seq.Add(b.Tick(t));
            for (long t = 20800; t <= 21500; t += 100) seq.Add(b.Down(t));
            Check(seq.Contains(BackKey.Act.Short) && seq.Contains(BackKey.Act.Long), "slow repeat: short then long");

            // two quick taps = two shorts
            b = new BackKey();
            b.Down(30000); var a1 = b.Up(30080); b.Down(30300); var a2 = b.Up(30380);
            Check(a1 == BackKey.Act.Short && a2 == BackKey.Act.Short, "two taps");

            // repeats that stop without an Up
            b = new BackKey();
            b.Down(40000);
            for (long t = 40100; t <= 41300; t += 100) b.Down(t);
            var x = BackKey.Act.None;
            for (long t = 41400; t < 42500 && x == BackKey.Act.None; t += 100) x = b.Tick(t);
            Check(x == BackKey.Act.None || x == BackKey.Act.Long, "repeats then silence: long already sent or long now");
        }

        static void SettingsFile(string dir)
        {
            var p = Path.Combine(dir, "settings.json");
            var s = Settings.Load(p);
            Check(s.Lang == "en", "first start is English");
            Check(s.Agent == "desktop" && s.Remote == "auto" && s.AutoplayFlag && s.VideoHole && s.LogServer, "defaults");
            s.Lang = "ru"; s.Agent = "webos"; s.Remote = "cursor"; s.AutoplayFlag = false;
            s.Save(p);
            var t = Settings.Load(p);
            Check(t.Lang == "ru" && t.Agent == "webos" && t.Remote == "cursor" && !t.AutoplayFlag && t.VideoHole, "round trip");
            File.WriteAllText(p, "{\"lang\":\"de\",\"agent\":5,\"remote\":\"ring\"");
            var u = Settings.Load(p);
            Check(u.Lang == "en" && u.Agent == "desktop", "broken file = defaults");
            File.WriteAllText(p, "{\"lang\":\"xx\",\"remote\":\"ring\",\"videoHole\":false}");
            var v = Settings.Load(p);
            Check(v.Lang == "en" && v.Remote == "ring" && !v.VideoHole, "unknown values ignored, known kept");
            Check(Settings.Next("site", Settings.Remotes) == "auto" && Settings.Next("auto", Settings.Remotes) == "ring", "cycle");
        }

        static void Texts()
        {
            foreach (var k in Strings.Keys)
            {
                var r = Strings.Raw(k);
                Check(r.Length == 2 && !string.IsNullOrWhiteSpace(r[0]) && !string.IsNullOrWhiteSpace(r[1]), "both languages: " + k);
                Check(r[0].Contains("{0}") == r[1].Contains("{0}"), "same placeholders: " + k);
            }
            foreach (var m in Settings.Remotes) Check(Strings.Keys.Contains("r." + m), "remote name " + m);
            foreach (var m in Agents.Modes) Check(Strings.Keys.Contains("a." + m), "agent name " + m);
            Strings.Lang = "en"; Check(Strings.Get("app") == "Let's Dance", "English name");
            Strings.Lang = "ru"; Check(Strings.Get("app") == "Танцуем", "Russian name");
            Check(Strings.Get("m.remote", "x") == "Пульт: x", "argument");
            Strings.Lang = "en";
            Check(Strings.Spaced("12345") == "12 345" && Strings.Spaced("123456") == "123 456" && Strings.Spaced("1234567") == "1 234 567" && Strings.Spaced("4821") == "4821", "spaced room numbers");
        }

        static void UserAgents()
        {
            const string tv = "Mozilla/5.0 (SMART-TV; LINUX; Tizen 10.0) AppleWebKit/537.36 (KHTML, like Gecko) 130.0.6723.58/10.0 TV Safari/537.36";
            Check(Agents.EngineMajor(tv) == 130, "major from the Tizen UA");
            Check(Agents.EngineMajor("Mozilla/5.0 Chrome/128.0.1.2 Safari/537.36") == 128, "major from Chrome/");
            Check(Agents.EngineMajor(null) == 130, "default major");
            Check(Agents.For("desktop", tv) == "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36", "desktop UA");
            Check(Agents.For("tv", tv) == null, "tv = engine's own");
            Check(Agents.For("webos", tv).Contains("Web0S") && Agents.For("mac", tv).Contains("Macintosh"), "webos / mac");
            Check(Agents.Platform("desktop") == "Win32" && Agents.Platform("tv") == null, "platform");
        }

        static void Server(string dir)
        {
            File.WriteAllText(Path.Combine(dir, "diag.html"), "<p>diag</p>");
            LogServer.ResDir = dir;
            string key = null, diag = null;
            LogServer.OnKey = k => key = k;
            LogServer.OnDiag = d => diag = d;
            LogServer.State = () => "{\"ok\":1}";
            LogServer.Report = ms => { MainQueue.Post(() => { }); return "{\"report\":1}"; };
            Check(LogServer.Start(18820, 20), "server starts: " + LogServer.Error);
            Log.W("hello from the test");
            var http = new HttpClient { BaseAddress = new Uri("http://127.0.0.1:" + LogServer.Port), Timeout = TimeSpan.FromSeconds(5) };
            string Get(string path) => http.GetStringAsync(path).GetAwaiter().GetResult();
            Check(Get("/").Contains("/log"), "index");
            Check(Get("/log").Contains("hello from the test"), "log");
            Check(JsonNode.Parse(Get("/state"))["ok"] != null, "state");
            Check(Get("/report").Contains("report"), "report");
            Check(Get("/diag.html").Contains("diag"), "diag page");
            Check(Get("/key?name=Down").StartsWith("ok") && key == "Down", "key");
            var post = http.PostAsync("/diag", new StringContent("{\"x\":1}", Encoding.UTF8, "application/json")).GetAwaiter().GetResult();
            Check(post.IsSuccessStatusCode && diag == "{\"x\":1}" && Get("/diag-result") == "{\"x\":1}", "diag result");
            var nf = http.GetAsync("/nope").GetAwaiter().GetResult();
            Check((int)nf.StatusCode == 404, "404");
            var bad = http.GetAsync("/key").GetAwaiter().GetResult();
            Check((int)bad.StatusCode == 400, "key without name");
            Check(Get("/prev").Length > 0, "previous log");
            Check(MainQueue.Drain() >= 1, "main queue");
        }
    }
}
