// Work that must run on the UI thread (WebView calls), posted from the log server's threads.
// The app drains it from a NUI timer; tests drain it by hand.
using System;
using System.Collections.Concurrent;

namespace TvDance
{
    public static class MainQueue
    {
        static readonly ConcurrentQueue<Action> Q = new ConcurrentQueue<Action>();

        public static void Post(Action a) { if (a != null) Q.Enqueue(a); }

        public static int Drain(int max = 50)
        {
            int n = 0;
            while (n < max && Q.TryDequeue(out var a))
            {
                n++;
                try { a(); } catch (Exception e) { Log.W("main queue: " + e.GetType().Name + ": " + e.Message); }
            }
            return n;
        }
    }
}
