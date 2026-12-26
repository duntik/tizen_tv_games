// Offline checks of the plain .NET parts: dotnet run --project sleeplab/test/SleepTest.csproj
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.Json.Nodes;

namespace SleepLab
{
    public static class Program
    {
        static int fails, checks;
        static void Check(bool ok, string what) { checks++; if (!ok) { fails++; Console.WriteLine("FAIL " + what); } }

        public static int Main()
        {
            var dir = Path.Combine(Path.GetTempPath(), "sleeplab-test-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            Log.Init(dir);
            string root = FindRoot();

            ElfCheck();
            H264Check(root);
            RemoteCheck();
            RunnerCheck();
            HttpCheck(root);

            Console.WriteLine(checks + " checks, " + fails + " failed");
            return fails == 0 ? 0 : 1;
        }

        static string FindRoot()
        {
            var d = AppContext.BaseDirectory;
            while (d != null && !File.Exists(Path.Combine(d, "SleepLab.csproj"))) d = Path.GetDirectoryName(d);
            return d ?? throw new Exception("sleeplab folder not found");
        }

        static void ElfCheck()
        {
            // any shared library of the build machine will do
            string lib = new[] { "/lib/x86_64-linux-gnu/libc.so.6", "/usr/lib/x86_64-linux-gnu/libc.so.6", "/lib64/libc.so.6", "/usr/lib/libc.so.6" }.FirstOrDefault(File.Exists);
            if (lib == null) { Console.WriteLine("(no libc to read, ELF check skipped)"); return; }
            var b = File.ReadAllBytes(lib);
            Check(Elf.IsElf(b), "libc is ELF");
            var syms = Elf.DynamicSymbols(b, out var err);
            Check(err == null, "dynsym error " + err);
            Check(syms.Any(s => s.Name == "printf" && s.IsFunction && s.IsDefined), "printf found in " + lib + " (" + syms.Count + " symbols)");
            var strs = Elf.Strings(Encoding.ASCII.GetBytes("\0\0xx db/menu/system/ScreenSaver_onoff\0abc\0set_screen_saver\0"), 6, new[] { "screensaver", "screen_saver" });
            Check(strs.Count == 2, "strings found " + strs.Count);
            Check(!Elf.IsElf(new byte[100]), "zeros are not ELF");
        }

        static void H264Check(string root)
        {
            var st = AnnexB.Parse(File.ReadAllBytes(Path.Combine(root, "res/media/black.h264")));
            Check(st.Frames.Count == 100, "100 frames in 10 s at 10 fps, got " + st.Frames.Count);
            Check(st.Frames[0].Key && st.Frames[30].Key && !st.Frames[1].Key, "keyframes every 30");
            Check(st.AvcC[0] == 1 && st.AvcC[5] == 0xE1, "avcC header");
            // every sample is a chain of 4-byte lengths that ends exactly at the end
            bool ok = true;
            foreach (var f in st.Frames)
            {
                int p = 0;
                while (p + 4 <= f.Data.Length) { int n = (f.Data[p] << 24) | (f.Data[p + 1] << 16) | (f.Data[p + 2] << 8) | f.Data[p + 3]; p += 4 + n; }
                if (p != f.Data.Length) ok = false;
                int t = f.Data[4] & 0x1f;
                if (t == 9 || t == 7 || t == 8) ok = false;
            }
            Check(ok, "AVCC samples well formed, no AUD/SPS/PPS inside");
        }

        static void RemoteCheck()
        {
            var u = Remote.Url("wss", "127.0.0.1", 8002, "Сон-тест", "123");
            var b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes("Сон-тест"));
            Check(u.StartsWith("wss://127.0.0.1:8002/api/v2/channels/samsung.remote.control?name=") && u.Contains(Uri.EscapeDataString(b64)) && u.EndsWith("&token=123"), "url " + u);
            var k = JsonNode.Parse(Remote.KeyMessage("KEY_LEFT"));
            Check((string)k["method"] == "ms.remote.control" && (string)k["params"]["DataOfCmd"] == "KEY_LEFT" && (string)k["params"]["TypeOfRemote"] == "SendRemoteKey", "key message");
            var m = JsonNode.Parse(Remote.MoveMessage(1, 0));
            Check((string)m["params"]["Cmd"] == "Move" && (int)m["params"]["Position"]["x"] == 1 && (string)m["params"]["TypeOfRemote"] == "ProcessMouseDevice", "move message");
        }

        class FakeHost : IHost
        {
            public HashSet<string> Holds = new HashSet<string>();   // variants that keep the screensaver away
            public HashSet<string> Broken = new HashSet<string>();
            public HashSet<string> On = new HashSet<string>();
            public bool Dismissable = true;
            public int Dismissed;
            public bool Enable(string id) { if (Broken.Contains(id)) return false; On.Add(id); return true; }
            public void Disable(string id) => On.Remove(id);
            public bool CanDismiss => Dismissable;
            public void Dismiss(int attempt) => Dismissed++;
            public void Changed() { }
            public bool Holding => On.Any(Holds.Contains);
        }

        // a simulated TV: the screensaver comes 120 s after the last input unless a holding variant is on
        static void RunnerCheck()
        {
            var h = new FakeHost { Holds = { "4" }, Broken = { "3e" } };
            var r = new Runner(h);
            long now = 0, lastInput = 0;
            bool saver = false;
            r.StartAuto(now, true);
            for (int i = 0; i < 4 * 60 * 120 && r.Running; i++)   // up to 2 hours in 250 ms ticks
            {
                now += 250;
                if (!saver && !h.Holding && r.Ph != Runner.Phase.Settle && now - lastInput >= 120000)
                {
                    saver = true;
                    r.Away("window-focus-out", now);
                }
                if (saver && (r.Ph == Runner.Phase.Dismiss) && h.Dismissed > 0)
                {
                    saver = false; h.Dismissed = 0; lastInput = now;
                    r.Back("window-focus-in", now + 500);
                }
                if (h.Holding) lastInput = now;   // the variant keeps the TV awake
                r.Tick(now);
            }
            Check(r.Ph == Runner.Phase.Done, "auto run finished, phase " + r.Ph);
            Check(r.Results["1"].Status == "base" && Math.Abs(r.Results["1"].Seconds - 120) < 2, "baseline 120 s: " + r.Results["1"].Text);
            Check(r.WaitSec == 150, "wait after the baseline " + r.WaitSec);
            Check(r.Results["4"].Status == "hold", "4 holds: " + r.Results["4"].Status);
            Check(r.Results["2"].Status == "fail" && r.Results["3"].Status == "fail", "2 and 3 fail after the group split");
            Check(r.Results["5"].Status == "fail" && r.Results["9"].Status == "fail", "others fail");
            Check(r.Results["3e"].Status == "error", "broken variant is an error");
            Check(r.Results["4"].Note.Contains("после выкл"), "control note on 4: " + r.Results["4"].Note);
            Console.WriteLine("simulated run: " + (now / 60000.0).ToString("0") + " min; " + r.Summary());

            // saved and loaded mid-run: the running step counts as a crash
            var h2 = new FakeHost();
            var r2 = new Runner(h2);
            r2.StartAuto(0, true);
            var saved = r2.Save();
            var r3 = new Runner(new FakeHost());
            r3.Load(JsonNode.Parse(saved.ToJsonString()) as JsonObject);
            Check(r3.Results["1"].Status == "crash", "running step loads as crash");
            Check(r3.Queue.Count == Runner.DefaultSteps().Count - 1, "queue kept " + r3.Queue.Count);

            // no remote service: waits for the user; a key goes on
            var h4 = new FakeHost { Dismissable = false };
            var r4 = new Runner(h4);
            r4.StartAuto(0, true);
            r4.Away("app-paused", 100000);
            Check(r4.Ph == Runner.Phase.WaitUser, "waits for the user");
            r4.RealKey("Return", 130000);
            Check(r4.Ph == Runner.Phase.Settle, "a key goes on");
            // a key during the wait restarts the count
            r4.Tick(140000);
            Check(r4.Ph == Runner.Phase.Wait, "next step waits");
            long dl = r4.DeadlineMs;
            r4.RealKey("Up", 150000);
            Check(r4.DeadlineMs == dl + 10000, "deadline moved by the key");
        }

        static void HttpCheck(string root)
        {
            Http.ResDir = Path.Combine(root, "res");
            string got = null;
            Http.OnKey = k => got = k;
            Check(Http.Start(18830, 20), "http start");
            using var c = new HttpClient();
            var log = c.GetStringAsync("http://127.0.0.1:" + Http.Port + "/log").Result;
            Check(log.Contains("simulated") || log.Length > 0, "log served");
            var page = c.GetStringAsync("http://127.0.0.1:" + Http.Port + "/").Result;
            Check(page.Contains("Сон-тест"), "page served");
            var req = new HttpRequestMessage(HttpMethod.Get, "http://127.0.0.1:" + Http.Port + "/media/black.mp4");
            req.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(0, 99);
            var resp = c.SendAsync(req).Result;
            Check((int)resp.StatusCode == 206 && resp.Content.ReadAsByteArrayAsync().Result.Length == 100, "range request");
            c.GetStringAsync("http://127.0.0.1:" + Http.Port + "/key?k=Down").Wait();
            Check(got == "Down", "key from the web");
            var bad = c.GetAsync("http://127.0.0.1:" + Http.Port + "/../SleepLab.csproj").Result;
            Check((int)bad.StatusCode == 404, "no files outside res");
        }
    }
}
