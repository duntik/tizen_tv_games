// Debug builds only (workflow input log_url -> res/config.json, never committed): every log line goes to a
// receiver on the home network as GET <url>/l?n=<seq>&m=<line>, the same protocol as
// dance/tools/beacon_server.py, so that receiver can be reused as is. Best effort: a queue and one thread.
using System;
using System.Collections.Concurrent;
using System.Net.Http;
using System.Threading;

namespace SleepLab
{
    public static class Beacon
    {
        static readonly BlockingCollection<string> Q = new BlockingCollection<string>(4000);
        static HttpClient http;
        static string baseUrl;
        static int seq;

        public static bool Active => baseUrl != null;

        public static void Start(string url)
        {
            if (string.IsNullOrWhiteSpace(url)) return;
            baseUrl = url.TrimEnd('/');
            http = new HttpClient { Timeout = TimeSpan.FromSeconds(4) };
            Log.Sink = line => Q.TryAdd(line);
            new Thread(Run) { IsBackground = true, Name = "beacon" }.Start();
            Log.W("log receiver: " + baseUrl);
        }

        static void Run()
        {
            foreach (var line in Q.GetConsumingEnumerable())
            {
                try
                {
                    var u = baseUrl + "/l?n=" + (seq++) + "&m=" + Uri.EscapeDataString(line.Length > 1800 ? line.Substring(0, 1800) : line);
                    using var r = http.GetAsync(u).GetAwaiter().GetResult();
                }
                catch { Thread.Sleep(200); }
            }
        }
    }
}
