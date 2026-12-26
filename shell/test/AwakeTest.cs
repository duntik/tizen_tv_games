// dotnet HubTest.dll --awake-test: the keep-awake rule (Awake.cs) with a fake clock and a fake native call,
// driven through the real hub API (Hub.cs): which actions count, the 10 s throttle, the 30 s period, the
// 10-minute window, game events only inside it, a missing library.
using System;
using System.Collections.Generic;
using System.Text.Json.Nodes;

namespace TvShell
{
    public static class AwakeTest
    {
        static long now = 1000000;
        static int calls;
        static readonly List<string> log = new List<string>();
        static int fails;

        static void Check(bool ok, string what)
        {
            Console.WriteLine((ok ? "ok   " : "FAIL ") + what);
            if (!ok) fails++;
        }
        static void Run(long ms) { for (long t = 0; t < ms; t += 1000) { now += 1000; Awake.Tick(); } }
        static int Calls(Action a) { int c0 = calls; a(); return calls - c0; }

        public static int Run()
        {
            Awake.Now = () => now;
            Awake.ResetCall = () => { calls++; return 0; };
            Awake.Log = s => { log.Add(s); Console.WriteLine("  log: " + s); };
            Awake.ResetState();

            // a room, a host screen, a player
            var room = Hub.CreateRoom(new JsonObject { ["game"] = "test", ["title"] = "T" });
            string code = Hub.Str(room["code"]), token = Hub.Str(room["token"]);
            Run(5000);
            Check(calls == 0 && !Awake.InWindow, "opening a room keeps nothing awake");

            // a game event with nobody there: ignored
            Hub.Send(code, new JsonObject { ["token"] = token, ["view"] = new JsonObject { ["type"] = "wait", ["id"] = "w0" } });
            Run(5000);
            Check(calls == 0 && !Awake.InWindow, "a game event outside the window is ignored");

            // a new player = human
            var j = Hub.Join(code, new JsonObject { ["name"] = "Ann" });
            string pid = Hub.Str(j["id"]), key = Hub.Str(j["key"]);
            Check(Awake.InWindow, "a new player opens the window");
            Check(Calls(() => Run(1000)) == 1, "...and resets at once");

            // a reconnect (rejoin with the key) and a stream are not human
            long lastH = now;
            Hub.Join(code, new JsonObject { ["id"] = pid, ["key"] = key, ["rejoin"] = true });
            var conn = Hub.PlayerStream(code, new Dictionary<string, string> { ["id"] = pid, ["key"] = key }, out var r, out var p);
            Check(Awake.Pending == null, "rejoin / stream do not ask for a reset");

            // the period: one call per 30 s inside the window
            int c = Calls(() => Run(60000));
            Check(c == 2, "two timer resets in 60 s (got " + c + ")");

            // a phone answer: immediate reset unless one was made <10 s ago
            Run(15000);
            Hub.Send(code, new JsonObject { ["token"] = token, ["view"] = new JsonObject { ["type"] = "buttons", ["id"] = "q1" } });
            Run(1000);
            Check(log[log.Count - 1].Contains("(game: new screen on the phones)"), "a new screen inside the window resets, logged with its reason");
            Run(11000);
            Hub.Event(code, new JsonObject { ["id"] = pid, ["key"] = key, ["type"] = "answer", ["value"] = 1, ["view_id"] = "q1", ["cid"] = "c1" });
            c = Calls(() => Run(1000));
            Check(c == 1, "a phone answer resets on the next tick (got " + c + ")");
            Hub.Send(code, new JsonObject { ["token"] = token, ["view"] = new JsonObject { ["type"] = "buttons", ["id"] = "q2" } });
            c = Calls(() => Run(3000));
            Check(c == 0, "a game event 1 s after a reset is throttled (got " + c + ")");
            c = Calls(() => Run(8000));
            Check(c == 1, "...and made once the 10 s have passed (got " + c + ")");

            // patches and the same screen again are not game events
            Run(30000);
            int c0 = calls;
            Hub.Send(code, new JsonObject { ["token"] = token, ["patch"] = new JsonObject { ["locked"] = true } });
            Hub.Send(code, new JsonObject { ["token"] = token, ["view"] = new JsonObject { ["type"] = "buttons", ["id"] = "q2" } });
            Check(Awake.Pending == null, "a patch or the same screen again does not count");

            // a network retry of the same action does not extend the window
            try { Hub.Event(code, new JsonObject { ["id"] = pid, ["key"] = key, ["type"] = "answer", ["value"] = 1, ["view_id"] = "q1", ["cid"] = "c1" }); } catch (ApiError) { }
            Check(Awake.Pending == null, "a retried event (same cid) does not count");

            // the 10-minute window: game events alone do not extend it
            long last = now;
            for (int i = 0; i < 12; i++)
            {
                Run(60000);
                try { Hub.Send(code, new JsonObject { ["token"] = token, ["view"] = new JsonObject { ["type"] = "wait", ["id"] = "auto" + i } }); } catch { }
            }
            Check(!Awake.InWindow, "the window closes 10 min after the last human action despite game events");
            Check(log.Exists(s => s.Contains("window end")), "window end is logged");
            Check(log.Exists(s => s.Contains("game event ignored")), "ignored game events are logged");
            c = Calls(() => Run(300000));
            Check(c == 0, "no resets after the window (got " + c + ")");

            // a phone action after that (the screensaver is showing): immediate reset, the window restarts
            Hub.Send(code, new JsonObject { ["token"] = token, ["view"] = new JsonObject { ["type"] = "buttons", ["id"] = "q9" } });
            Hub.Event(code, new JsonObject { ["id"] = pid, ["key"] = key, ["type"] = "press", ["value"] = "next", ["view_id"] = "q9" });
            c = Calls(() => Run(1000));
            Check(Awake.InWindow && c == 1, "a phone press reopens the window and resets at once");

            // a drawing: many strokes, at most one reset per 10 s from them (plus the 30 s period)
            Hub.Send(code, new JsonObject { ["token"] = token, ["view"] = new JsonObject { ["type"] = "draw", ["id"] = "d1" } });
            Run(30000);
            c = Calls(() =>
            {
                for (int i = 0; i < 60; i++)
                {
                    Hub.Event(code, new JsonObject { ["id"] = pid, ["key"] = key, ["type"] = "draw", ["view_id"] = "d1",
                        ["value"] = new JsonObject { ["ops"] = new JsonArray(new JsonArray("n", i + 1, "#000000", 4, "0A0A")) } });
                    Run(1000);
                }
            });
            Check(c == 6, "60 s of drawing = 6 resets (got " + c + ")");

            // a remote key while in the background: no calls
            Awake.SetPaused(true);
            Awake.Human("remote Left");
            c = Calls(() => Run(60000));
            Check(c == 0, "no calls while the app is in the background (got " + c + ")");
            Awake.SetPaused(false);
            Awake.Human("remote Left");
            c = Calls(() => Run(1000));
            Check(c == 1, "back in front: a key resets (got " + c + ")");

            // the library is missing: switched off quietly, the hub keeps working
            Awake.ResetCall = () => throw new DllNotFoundException("libcapi-screensaver.so");
            Run(30000);
            Check(Awake.Disabled, "a missing library switches it off");
            int lines = log.Count;
            Hub.Event(code, new JsonObject { ["id"] = pid, ["key"] = key, ["type"] = "draw", ["view_id"] = "d1",
                ["value"] = new JsonObject { ["ops"] = new JsonArray(new JsonArray("n", 999, "#000000", 4, "0A0A")) } });
            Run(60000);
            Check(log.Count == lines, "...and stays silent");

            conn.Close();
            Console.WriteLine(fails == 0 ? "awake: all ok" : "awake: " + fails + " FAILED");
            return fails == 0 ? 0 : 1;
        }
    }
}
