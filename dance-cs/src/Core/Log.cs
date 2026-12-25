// App log: the last 600 lines in memory (served at http://<TV>:8820/log) and a file in the app's data
// folder. The previous run's file is kept as dance-log.prev.txt, so a crash can still be read afterwards.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;

namespace TvDance
{
    public static class Log
    {
        static readonly object Gate = new object();
        static readonly List<string> Lines = new List<string>();
        static readonly Stopwatch Clock = Stopwatch.StartNew();
        static string path;
        public static string PrevPath { get; private set; }
        public const int Keep = 600;

        public static void Init(string dataDir)
        {
            try
            {
                path = Path.Combine(dataDir, "dance-log.txt");
                PrevPath = Path.Combine(dataDir, "dance-log.prev.txt");
                if (File.Exists(path)) File.Copy(path, PrevPath, true);
                File.WriteAllText(path, "");
                lock (Gate) foreach (var l in Lines) File.AppendAllText(path, l + "\n");
            }
            catch { path = null; }
        }

        /// <summary>Milliseconds since the process started (for the timing lines).</summary>
        public static long Ms => Clock.ElapsedMilliseconds;

        public static void W(string s)
        {
            if (s == null) return;
            if (s.Length > 2000) s = s.Substring(0, 2000) + "…";
            string line = DateTime.Now.ToString("HH:mm:ss.fff") + " +" + Ms + " " + s;
            lock (Gate)
            {
                Lines.Add(line);
                if (Lines.Count > Keep) Lines.RemoveAt(0);
                try { if (path != null) File.AppendAllText(path, line + "\n"); } catch { }
            }
            try { Console.Error.WriteLine(line); } catch { }
        }

        public static string Text()
        {
            lock (Gate) return string.Join("\n", Lines) + "\n";
        }

        public static string Prev()
        {
            try { return PrevPath != null && File.Exists(PrevPath) ? File.ReadAllText(PrevPath) : "(no previous log)\n"; }
            catch (Exception e) { return "(previous log unreadable: " + e.Message + ")\n"; }
        }
    }
}
