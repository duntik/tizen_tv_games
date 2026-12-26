// App log: kept in memory (served at http://<TV>:8830/log), written to the app's data folder
// (sleeplab-log.txt, the previous run kept as sleeplab-log.prev.txt) and, in a debug build only,
// sent line by line to a log receiver on the home network (Beacon).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;

namespace SleepLab
{
    public static class Log
    {
        static readonly object Gate = new object();
        static readonly List<string> Lines = new List<string>();
        static readonly Stopwatch Clock = Stopwatch.StartNew();
        static string path;
        public const int Keep = 5000;

        /// <summary>Called for every line (the beacon sender). Must not throw or block.</summary>
        public static Action<string> Sink;

        public static void Init(string dataDir)
        {
            try
            {
                path = Path.Combine(dataDir, "sleeplab-log.txt");
                var prev = Path.Combine(dataDir, "sleeplab-log.prev.txt");
                if (File.Exists(path)) File.Copy(path, prev, true);
                File.WriteAllText(path, "");
                lock (Gate) foreach (var l in Lines) File.AppendAllText(path, l + "\n");
            }
            catch { path = null; }
        }

        /// <summary>Milliseconds since the process started.</summary>
        public static long Ms => Clock.ElapsedMilliseconds;

        public static void W(string s)
        {
            if (s == null) return;
            if (s.Length > 4000) s = s.Substring(0, 4000) + "…";
            string line = DateTime.Now.ToString("HH:mm:ss.fff") + " +" + (Ms / 1000.0).ToString("0.0") + "s " + s;
            lock (Gate)
            {
                Lines.Add(line);
                if (Lines.Count > Keep) Lines.RemoveAt(0);
                try { if (path != null) File.AppendAllText(path, line + "\n"); } catch { }
            }
            try { Console.Error.WriteLine(line); } catch { }
            try { Sink?.Invoke(line); } catch { }
        }

        public static string Text()
        {
            lock (Gate) return string.Join("\n", Lines) + "\n";
        }

        public static string Tail(int n)
        {
            lock (Gate)
            {
                int from = Math.Max(0, Lines.Count - n);
                return string.Join("\n", Lines.GetRange(from, Lines.Count - from)) + "\n";
            }
        }

        /// <summary>Runs a step, logs an exception instead of throwing. Returns false on exception.</summary>
        public static bool Try(string what, Action a)
        {
            try { a(); return true; }
            catch (Exception e) { W(what + ": " + e.GetType().Name + ": " + e.Message); return false; }
        }
    }
}
