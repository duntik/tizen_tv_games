// Keeps the TV's own screensaver away while people actually play, and only then.
//
// Samsung TVs show their screensaver ~120 s after the last remote key. Party games are played from phones,
// so the remote stays untouched and the screensaver used to cover a game in the middle of a round. The TV's
// own library has the call its web player makes while a video plays: screensaver_reset_timeout() from
// libcapi-screensaver.so restarts that 120 s timer (and closes the screensaver if it is showing). Proven on
// a QE65S99HATXXU (Tizen 10) by the Sleep Lab test app (sleeplab/).
//
// The rule (a grace window):
//  - Every real human action (a phone answer/button/vote/typing/drawing stroke/host action, a new player
//    joining, a remote key) opens or extends the window: LastHuman = now.
//  - While now - LastHuman < Window (10 min), the shell restarts the TV's timer every 30 s. An action also
//    asks for a reset straight away (at most one per 10 s), so a phone action closes a screensaver that is
//    already showing.
//  - Game events (a new screen sent to the phones: a round/question/turn starts, results) do NOT extend the
//    window; inside it they only ask for an immediate reset, outside it they are ignored. So a game that
//    advances by itself with nobody there cannot keep the screen on.
//  - After 10 min with no human action the calls stop and the TV's screensaver comes ~2 min later as usual
//    (OLED burn-in protection when everyone has left or fallen asleep).
//  - Being open, or having phones connected (streams, pings, reconnects), keeps nothing awake.
//  - While the app is in the background (Home, another app) no calls are made. The screensaver itself does
//    not pause the app (Sleep Lab: it only takes the window focus), so a phone action can still close it.
//
// Threads: the hub records actions from its HTTP threads (Human/Game only take a lock and set fields);
// the native call is made from Tick(), which the shell runs on the UI thread every second (as in Sleep Lab).
// If the library or the symbol is missing (other TVs/firmware, a PC test) the feature switches itself off.
using System;
using System.Runtime.InteropServices;

namespace TvShell
{
    public static class Awake
    {
        /// <summary>How long after the last human action the TV is kept awake. The one knob.</summary>
        public const int WindowMinutes = 10;
        public static long WindowMs = WindowMinutes * 60 * 1000L;
        public const long EveryMs = 30000;      // periodic reset inside the window (the TV's timeout is 120 s)
        public const long ThrottleMs = 10000;   // an action/event-triggered reset: at most one per 10 s
        const long IgnoredLogMs = 60000;        // "game event ignored" is logged at most once a minute

        // replaceable for tests
        public static Func<long> Now = () => Environment.TickCount64;
        public static Func<int> ResetCall = NativeReset;
        public static Action<string> Log = s => Shell.Log(s);

        static readonly object L = new object();
        static bool inWindow, disabled, initTried, paused;
        static long lastHuman, lastReset, lastIgnoredLog;
        static bool everReset;
        static string pending;                  // reason of an immediate reset asked for, done on the next Tick

        public static bool InWindow { get { lock (L) return inWindow; } }
        public static bool Disabled { get { lock (L) return disabled; } }
        public static string Pending { get { lock (L) return pending; } }
        public static int Resets { get; private set; }

        /// <summary>The app went to the background (true) or came back (false).</summary>
        public static void SetPaused(bool on) { lock (L) { paused = on; pending = null; } }

        /// <summary>For tests: forget everything.</summary>
        public static void ResetState()
        {
            lock (L) { inWindow = disabled = initTried = everReset = paused = false; lastHuman = lastReset = lastIgnoredLog = 0; pending = null; Resets = 0; }
        }

        /// <summary>A real person did something: phone input, a new player, a remote key.</summary>
        public static void Human(string why)
        {
            lock (L)
            {
                if (disabled) return;
                long now = Now();
                lastHuman = now;
                if (!inWindow)
                {
                    inWindow = true;
                    Log("awake: window start (" + why + "): screen kept on until " + WindowMinutes + " min after the last action");
                }
                pending ??= why;
            }
        }

        /// <summary>The game moved on (a new screen on the phones). Counts only inside the window.</summary>
        public static void Game(string why)
        {
            lock (L)
            {
                if (disabled) return;
                long now = Now();
                if (!inWindow || now - lastHuman >= WindowMs)
                {
                    if (lastIgnoredLog == 0 || now - lastIgnoredLog >= IgnoredLogMs)
                    {
                        lastIgnoredLog = now;
                        Log("awake: game event ignored (" + why + "): no human action in the last " + WindowMinutes + " min");
                    }
                    return;
                }
                pending ??= "game: " + why;
            }
        }

        /// <summary>Run every second on the UI thread: closes the window, makes the due reset.</summary>
        public static void Tick()
        {
            string why;
            lock (L)
            {
                if (disabled || !inWindow) { pending = null; return; }
                long now = Now();
                if (now - lastHuman >= WindowMs)
                {
                    inWindow = false;
                    pending = null;
                    Log("awake: window end: no human action for " + WindowMinutes + " min; the TV's screensaver may come in ~2 min");
                    return;
                }
                if (paused) { pending = null; return; }
                bool sinceLast(long ms) => !everReset || now - lastReset >= ms;
                if (pending != null && sinceLast(ThrottleMs)) why = pending;
                else if (sinceLast(EveryMs)) why = "timer";
                else return;
                pending = null;
                lastReset = now;
                everReset = true;
            }
            int rc = Call();
            lock (L)
            {
                if (disabled) return;
                Resets++;
                Log("awake: screensaver_reset_timeout (" + why + ") -> " + rc);
            }
        }

        // the native call; -999 = not available (and the feature is switched off)
        static int Call()
        {
            try
            {
                int rc = ResetCall();
                if (rc != 0 && !initTried)
                {
                    // the web player calls it without init, so this should not be needed; once, just in case
                    initTried = true;
                    int irc = -999;
                    try { irc = NativeInit(); } catch (Exception e) { Log("awake: screensaver_init: " + e.GetType().Name); }
                    int rc2 = ResetCall();
                    Log("awake: reset_timeout -> " + rc + ", screensaver_init -> " + irc + ", again -> " + rc2);
                    rc = rc2;
                }
                return rc;
            }
            catch (Exception e) when (e is DllNotFoundException || e is EntryPointNotFoundException || e is BadImageFormatException)
            {
                lock (L) { disabled = true; inWindow = false; pending = null; }
                Log("awake: off, the TV's screensaver library is not available here (" + e.GetType().Name + ")");
                return -999;
            }
            catch (Exception e)
            {
                Log("awake: reset failed: " + e.GetType().Name + ": " + e.Message);
                return -998;
            }
        }

        // Prototypes from the TV's own .NET wrapper (Tizen.TV.Application.Window.Interop.Screensaver):
        // int screensaver_reset_timeout(void); int screensaver_init(void).
        const string Saver = "libcapi-screensaver.so";
        [DllImport(Saver, EntryPoint = "screensaver_reset_timeout", CallingConvention = CallingConvention.Cdecl)]
        static extern int ScreensaverResetTimeout();
        [DllImport(Saver, EntryPoint = "screensaver_init", CallingConvention = CallingConvention.Cdecl)]
        static extern int ScreensaverInit();
        static int NativeReset() => ScreensaverResetTimeout();
        static int NativeInit() => ScreensaverInit();
    }
}
