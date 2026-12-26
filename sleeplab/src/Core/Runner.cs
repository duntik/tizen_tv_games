// The unattended test run ("Авто"): steps of one or more variants. For each step: switch it on, wait with no
// input, see whether the screensaver came (signals from the app: focus/visibility/pause/foreground app…),
// switch it off, get the screensaver off the screen (a key through the TV's remote service, or the user),
// settle, next. A step of several variants that holds is split into single steps. After a step that held,
// a control wait with nothing switched on checks that the screensaver comes back (and resets the TV's timer
// the same way for the next step). Plain .NET, no Tizen: the offline test drives it with a fake host.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;

namespace SleepLab
{
    public class VariantInfo
    {
        public string Id, Title, Note;
        public bool Risky;
    }

    public class VariantResult
    {
        public string Status = "";   // hold | fail | base | nosig | error | crash | group | ""
        public string Text = "";      // short Russian text for the table
        public double Seconds = -1;   // when the screensaver came (s after the step started), or how long it held
        public string Note = "";
    }

    public interface IHost
    {
        /// <summary>Switch a variant on. False = it could not be switched on at all (the reason is logged).</summary>
        bool Enable(string id);
        void Disable(string id);
        bool CanDismiss { get; }
        /// <summary>How many different ways to close the screensaver the host has.</summary>
        int DismissAttempts { get; }
        /// <summary>Try to close the screensaver (attempt 0, 1, 2…); returns what was tried, for the log.</summary>
        string Dismiss(int attempt);
        /// <summary>Called before a step switches on: restart the TV's idle timer if the host can (equal start for every step).</summary>
        void StepStarting();
        void Changed();
    }

    public class Runner
    {
        public static readonly List<VariantInfo> Variants = new List<VariantInfo>
        {
            new VariantInfo { Id = "1", Title = "Ничего (база)", Note = "baseline: timing and detection" },
            new VariantInfo { Id = "1r", Title = "База ещё раз", Note = "baseline again, after a screensaver closed by the app itself" },
            new VariantInfo { Id = "S1", Title = "reset_timeout каждые 30 с", Note = "libcapi-screensaver screensaver_reset_timeout() every 30 s (what the web player does)" },
            new VariantInfo { Id = "S1m", Title = "ResetTimeout (.NET ТВ)", Note = "Tizen.TV.Application.Window.Screensaver.ResetTimeout() every 30 s" },
            new VariantInfo { Id = "S2", Title = "always_on(1)", Note = "libcapi-screensaver screensaver_always_on(1), off: (0)" },
            new VariantInfo { Id = "S2m", Title = "AlwaysOn(true) (.NET ТВ)", Note = "Tizen.TV.Application.Window.Screensaver.AlwaysOn(true), off: (false)" },
            new VariantInfo { Id = "S3", Title = "Таймер: только чтение", Note = "logs what can be read about the screensaver timeout; changes nothing" },
            new VariantInfo { Id = "H1", Title = "wm.screensaver.exception", Note = "window aux hint wm.screensaver.exception=1" },
            new VariantInfo { Id = "H2", Title = "wm.screensaver.reset.allowed", Note = "window aux hint wm.screensaver.reset.allowed=1" },
            new VariantInfo { Id = "H3", Title = "…reset.timeout.exception.hint", Note = "window aux hint wm.screensaver.reset.timeout.exception.hint=1" },
            new VariantInfo { Id = "H*", Title = "Все три подсказки", Note = "H1+H2+H3 together" },
            new VariantInfo { Id = "2", Title = "Окно: экран не гасить", Note = "NUI Window.SetScreenOffMode(Never) + KeepRendering" },
            new VariantInfo { Id = "3", Title = "Окно: aux-подсказки", Note = "window auxiliary hints that look like screen/idle/saver" },
            new VariantInfo { Id = "4", Title = "Блокировки питания", Note = "Power.RequestLock + device_power_request_lock + Display.State=Normal" },
            new VariantInfo { Id = "5", Title = "Плеер: видео", Note = "Tizen.Multimedia.Player, black muted looping video on the video plane" },
            new VariantInfo { Id = "5b", Title = "Плеер: звук", Note = "Tizen.Multimedia.Player, silent looping audio, no display" },
            new VariantInfo { Id = "6", Title = "ESPlayer напрямую", Note = "libesplusplayer.so like OmegaTube, black H.264 fed in a loop" },
            new VariantInfo { Id = "7", Title = "Видео в странице", Note = "HTML5 <video muted loop> in the WebView" },
            new VariantInfo { Id = "8a", Title = "Пульт: клавиша", Note = "TV remote service, a key every 60 s" },
            new VariantInfo { Id = "8b", Title = "Пульт: мышь", Note = "TV remote service, a pointer move every 60 s" },
            new VariantInfo { Id = "8c", Title = "Ввод изнутри", Note = "efl_util input generator / Tizen.TV VirtualInputDevice, a key every 60 s" },
            new VariantInfo { Id = "9v", Title = "Настройки vconf", Note = "screensaver-looking vconf keys set to off (read first, restored after)" },
            new VariantInfo { Id = "3e", Title = "efl_util режим экрана", Note = "efl_util_set_window_screen_mode(ALWAYS_ON) on the ecore window", Risky = true },
            new VariantInfo { Id = "9", Title = "Найденные функции", Note = "calls of discovered set-screensaver functions / D-Bus methods", Risky = true },
        };

        /// <summary>v2: the variants proven useless in v1 (2, 3, 4, 5b, 8c, 9v, 3e, 9) stay in manual mode only;
        /// 6 (ESPlayer) held in v1. 5 (system player) held too and runs last as the known-good control.</summary>
        public static List<List<string>> DefaultSteps() => new List<List<string>>
        {
            new List<string> { "1" }, new List<string> { "1r" },
            new List<string> { "S1" },
            new List<string> { "H1" }, new List<string> { "H2" }, new List<string> { "H3" }, new List<string> { "H*" },
            new List<string> { "S2" },
            new List<string> { "7" },
            new List<string> { "8a", "8b" },
            new List<string> { "5" },
        };

        /// <summary>A screensaver this soon after a step started means the TV's timer was not restarted: no verdict.</summary>
        public const int TooSoonSec = 30;
        readonly HashSet<string> requeued = new HashSet<string>();
        string lastDismiss = "";

        public enum Phase { Idle, Wait, Control, Dismiss, WaitUser, Settle, Done }

        public Phase Ph = Phase.Idle;
        public readonly Dictionary<string, VariantResult> Results = new Dictionary<string, VariantResult>();
        public List<List<string>> Queue = new List<List<string>>();
        public List<string> Step;          // the step now running (null between steps)
        public int StepNo, StepTotal;
        public long PhaseStartMs, DeadlineMs, LastInputMs;
        public int WaitSec = 160;          // after the baseline: its time + 30 s
        public const int BaselineWaitSec = 240;
        public const int SettleMs = 4000;
        public const int DismissTimeoutMs = 7000;
        public int DismissAttempt;
        int userRetries;
        public string Line = "";            // what is going on, for the screen
        public bool CameBackSeen;
        readonly IHost host;

        public Runner(IHost h) { host = h; }

        public bool Running => Ph != Phase.Idle && Ph != Phase.Done;
        public VariantResult R(string id)
        {
            if (!Results.TryGetValue(id, out var r)) Results[id] = r = new VariantResult();
            return r;
        }

        public static string StepName(List<string> s) => s == null ? "" : string.Join("+", s);

        public void StartAuto(long now, bool fresh)
        {
            if (fresh || Queue.Count == 0)
            {
                Queue = DefaultSteps();
                if (fresh) Results.Clear();
            }
            StepTotal = StepNo + Queue.Count;
            Log.W("AUTO start: " + string.Join(" | ", Queue.Select(StepName)) + (fresh ? " (fresh)" : " (continue)"));
            LastInputMs = now;
            NextStep(now);
        }

        public void StopAuto(long now, string why)
        {
            if (Step != null) foreach (var id in Step) Safe(() => host.Disable(id));
            if (Step != null) Queue.Insert(0, Step);   // not finished: runs again on "continue"
            Step = null;
            Ph = Phase.Idle;
            Line = "Авто остановлено";
            Log.W("AUTO stop: " + why);
            host.Changed();
        }

        void NextStep(long now)
        {
            Step = null;
            if (Queue.Count == 0)
            {
                Ph = Phase.Done;
                Line = "Готово";
                Log.W("AUTO done. " + Summary());
                host.Changed();
                return;
            }
            var s = Queue[0];
            Queue.RemoveAt(0);
            StepNo++;
            Safe(() => host.StepStarting());
            if (StepTotal < StepNo + Queue.Count) StepTotal = StepNo + Queue.Count;
            var on = new List<string>();
            foreach (var id in s)
            {
                bool ok = false;
                Safe(() => ok = host.Enable(id));
                if (ok) on.Add(id);
                else
                {
                    var r = R(id);
                    r.Status = "error"; r.Text = "не включился"; r.Seconds = -1;
                    Log.W("RESULT " + id + ": could not be switched on");
                }
            }
            if (on.Count == 0) { host.Changed(); NextStep(now); return; }
            Step = on;
            foreach (var id in on) { var r = R(id); r.Status = "run"; r.Text = "идёт…"; }
            Ph = Phase.Wait;
            PhaseStartMs = now;
            int sec = on.Contains("1") || on.Contains("1r") ? BaselineWaitSec : WaitSec;
            DeadlineMs = now + sec * 1000L;
            Line = "Шаг " + StepNo + "/" + StepTotal + ": " + StepName(on) + " — ждём заставку";
            Log.W("STEP " + StepNo + " " + StepName(on) + ": on, waiting up to " + sec + " s with no input");
            host.Changed();
        }

        /// <summary>The screensaver (or something) took the screen: focus out, hidden, paused, another app in front…</summary>
        public void Away(string signal, long now, bool userWoke = false)
        {
            if (Ph == Phase.Wait)
            {
                double t = (now - PhaseStartMs) / 1000.0, ti = (now - LastInputMs) / 1000.0;
                Log.W("STEP " + StepName(Step) + ": SCREENSAVER? signal " + signal + " at " + t.ToString("0") + " s (" + ti.ToString("0") + " s after the last input)");
                bool tooSoon = t < TooSoonSec;
                foreach (var id in Step)
                {
                    var r = R(id);
                    if (tooSoon && signal != "manual mark")
                    {
                        r.Status = "error"; r.Text = "сразу (" + t.ToString("0") + " с): таймер не сброшен"; r.Seconds = t; r.Note = "signal " + signal;
                        Log.W("RESULT " + id + ": NO VERDICT, screensaver " + t.ToString("0") + " s after the start (the TV's timer was not restarted)");
                        if (requeued.Add(id)) { Queue.Add(new List<string> { id }); StepTotal++; Log.W(id + ": queued again at the end"); }
                        continue;
                    }
                    if (id == "1r")
                    {
                        r.Status = "base"; r.Text = "заставка через " + t.ToString("0") + " с";
                        Log.W("baseline after a self-closed screensaver: " + t.ToString("0") + " s (first baseline: " + R("1").Text + ")");
                    }
                    else if (id == "1")
                    {
                        r.Status = "base"; r.Text = "заставка через " + t.ToString("0") + " с";
                        WaitSec = Math.Max(60, Math.Min(300, (int)Math.Round(t) + 30));
                        Log.W("baseline: the screensaver came after " + t.ToString("0") + " s; the other steps wait " + WaitSec + " s");
                    }
                    else { r.Status = "fail"; r.Text = "заставка через " + t.ToString("0") + " с"; }
                    r.Seconds = t; r.Note = "signal " + signal;
                    Log.W("RESULT " + id + ": FAIL, screensaver after " + t.ToString("0") + " s (" + signal + ")");
                }
                foreach (var id in Step) Safe(() => host.Disable(id));
                if (userWoke) { Step = null; Settle(now); } else StartDismiss(now, signal);
            }
            else if (Ph == Phase.Control)
            {
                double t = (now - PhaseStartMs) / 1000.0;
                Log.W("control: the screensaver came " + t.ToString("0") + " s after switching off (" + signal + ")");
                foreach (var id in lastHeld) R(id).Note += "; после выкл. заставка через " + t.ToString("0") + " с";
                if (userWoke) Settle(now); else StartDismiss(now, signal);
            }
            else Log.W("signal " + signal + " (phase " + Ph + ")");
            host.Changed();
        }

        /// <summary>Our app is in front again.</summary>
        public void Back(string signal, long now)
        {
            if (Ph == Phase.Dismiss || Ph == Phase.WaitUser)
            {
                Log.W("back: " + signal + " (" + ((now - PhaseStartMs) / 1000.0).ToString("0.0") + " s after the screensaver)" +
                      (Ph == Phase.Dismiss ? "; DISMISS OK after attempt " + (DismissAttempt + 1) + ": " + lastDismiss : "; the user woke it"));
                Settle(now);
            }
        }

        /// <summary>The user pressed «заставка была» (red row): the screensaver came, and the key press already closed it.</summary>
        public void Mark(long now)
        {
            if ((Ph == Phase.Wait || Ph == Phase.Control) && now - PhaseStartMs < 20000)
                Log.W("manual mark " + (now - PhaseStartMs) / 1000 + " s into the wait: ignored (too soon, probably the key that woke the TV)");
            else if (Ph == Phase.Wait || Ph == Phase.Control)
            {
                Away("manual mark", now, true);   // the press itself has woken the TV
            }
            else Log.W("manual mark outside a wait (phase " + Ph + ")");
        }

        /// <summary>A real remote key (not one we sent): the TV's timer starts again.</summary>
        public void RealKey(string name, long now)
        {
            LastInputMs = now;
            if (Ph == Phase.Wait || Ph == Phase.Control)
            {
                long left = DeadlineMs - PhaseStartMs;
                PhaseStartMs = now;
                DeadlineMs = now + left;
                Log.W("key " + name + " during the wait: the TV's timer restarted, counting again");
                Line += " (клавиша — заново)";
                host.Changed();
            }
            else if (Ph == Phase.WaitUser || Ph == Phase.Dismiss) { Log.W("key " + name + " reached the app: the screensaver is gone"); Settle(now); }
        }

        /// <summary>We sent an input ourselves (remote key etc.): only for the log of times.</summary>
        public void InputSent(long now) => LastInputMs = now;

        List<string> lastHeld = new List<string>();

        void StartDismiss(long now, string signal)
        {
            Step = null;
            DismissAttempt = 0;
            PhaseStartMs = now;
            if (host.CanDismiss)
            {
                Ph = Phase.Dismiss;
                DeadlineMs = now + DismissTimeoutMs;
                Line = "Заставка — убираю сам";
                Safe(() => lastDismiss = host.Dismiss(0));
                LastInputMs = now;
            }
            else
            {
                Ph = Phase.WaitUser;
                DeadlineMs = long.MaxValue;
                Line = "Нажмите любую кнопку, чтобы продолжить";
                Log.W("waiting for the user to press a key (no remote service)");
            }
        }

        void Settle(long now)
        {
            Ph = Phase.Settle;
            PhaseStartMs = now;
            DeadlineMs = now + SettleMs;
            Line = "Пауза…";
            host.Changed();
        }

        public void Tick(long now)
        {
            if (!Running || now < DeadlineMs) return;
            switch (Ph)
            {
                case Phase.Wait:
                    {
                        double t = (now - PhaseStartMs) / 1000.0;
                        var held = Step;
                        foreach (var id in held) Safe(() => host.Disable(id));
                        if (held.Contains("1") || held.Contains("1r"))
                        {
                            var r = R(held[0]);
                            r.Status = "nosig"; r.Text = "нет сигнала " + t.ToString("0") + " с"; r.Seconds = t;
                            Log.W("RESULT 1: NO SIGNAL in " + t.ToString("0") + " s — either no screensaver came or the app cannot see it (use «заставка была»)");
                        }
                        else if (held.Count > 1)
                        {
                            foreach (var id in held) { var r = R(id); r.Status = "group"; r.Text = "группа держит"; r.Seconds = t; }
                            for (int i = held.Count - 1; i >= 0; i--) Queue.Insert(0, new List<string> { held[i] });
                            StepTotal += held.Count;
                            Log.W("RESULT group " + StepName(held) + ": HELD " + t.ToString("0") + " s, testing one by one");
                        }
                        else
                        {
                            var r = R(held[0]);
                            r.Status = "hold"; r.Text = "держит ≥ " + t.ToString("0") + " с"; r.Seconds = t;
                            Log.W("RESULT " + held[0] + ": HELD " + t.ToString("0") + " s with no screensaver");
                        }
                        lastHeld = held;
                        Step = null;
                        // control: nothing on, the screensaver must come back
                        Ph = Phase.Control;
                        PhaseStartMs = now;
                        DeadlineMs = now + (WaitSec + 40) * 1000L;
                        Line = "Контроль: всё выключено, ждём заставку";
                        Log.W("control: everything off, waiting up to " + (WaitSec + 40) + " s for the screensaver");
                        host.Changed();
                        break;
                    }
                case Phase.Control:
                    Log.W("control: no screensaver in " + ((now - PhaseStartMs) / 1000) + " s after switching off");
                    foreach (var id in lastHeld) R(id).Note += "; после выкл. заставки нет";
                    Settle(now);
                    break;
                case Phase.Dismiss:
                    DismissAttempt++;
                    if (DismissAttempt < host.DismissAttempts && host.CanDismiss)
                    {
                        Log.W("dismiss: not back yet after: " + lastDismiss + "; attempt " + (DismissAttempt + 1));
                        DeadlineMs = now + DismissTimeoutMs;
                        Safe(() => lastDismiss = host.Dismiss(DismissAttempt));
                    }
                    else
                    {
                        // no "back" signal: maybe the app sees no signals at all; the sent keys may have worked anyway
                        Ph = Phase.WaitUser;
                        DeadlineMs = now + 20000;
                        userRetries = 0;
                        Line = "Нажмите любую кнопку, чтобы продолжить";
                        Log.W("dismiss: no 'back' signal after " + DismissAttempt + " tries (last: " + lastDismiss + "); waiting for a key, retrying every 20 s");
                        host.Changed();
                    }
                    break;
                case Phase.WaitUser:
                    if (userRetries < 3 && host.CanDismiss)
                    {
                        Log.W("still no 'back' signal: trying all the ways again (" + (userRetries + 1) + "/3)");
                        for (int a = 0; a < host.DismissAttempts; a++) { int k = a; Safe(() => lastDismiss = host.Dismiss(k)); }
                        userRetries++;
                        DeadlineMs = now + 20000;
                    }
                    else
                    {
                        // maybe the app simply cannot see the screensaver go: go on, the next step's time will show it
                        Log.W("no 'back' signal and no key: going on anyway");
                        Settle(now);
                    }
                    break;
                case Phase.Settle:
                    NextStep(now);
                    break;
            }
        }

        public int SecondsLeft(long now) => Running && DeadlineMs != long.MaxValue ? (int)Math.Max(0, (DeadlineMs - now + 999) / 1000) : -1;

        public string Summary() => string.Join(", ", Variants.Where(v => Results.ContainsKey(v.Id) && Results[v.Id].Status != "").Select(v => v.Id + "=" + Results[v.Id].Status + " " + Results[v.Id].Text));

        static void Safe(Action a)
        {
            try { a(); } catch (Exception e) { Log.W("runner: " + e.GetType().Name + ": " + e.Message); }
        }

        // ---------------------------------------------------------------- saved between starts
        public JsonObject Save()
        {
            var res = new JsonObject();
            foreach (var kv in Results)
                res[kv.Key] = new JsonObject { ["status"] = kv.Value.Status, ["text"] = kv.Value.Text, ["seconds"] = kv.Value.Seconds, ["note"] = kv.Value.Note };
            var q = new JsonArray();
            foreach (var s in Queue) q.Add(new JsonArray(s.Select(x => (JsonNode)x).ToArray()));
            return new JsonObject
            {
                ["results"] = res, ["queue"] = q, ["waitSec"] = WaitSec, ["stepNo"] = StepNo,
                ["running"] = Step != null ? new JsonArray(Step.Select(x => (JsonNode)x).ToArray()) : null,
                ["phase"] = Ph.ToString(),
            };
        }

        public void Load(JsonObject o)
        {
            if (o == null) return;
            try
            {
                if (o["results"] is JsonObject res)
                    foreach (var kv in res)
                    {
                        var r = R(kv.Key);
                        r.Status = (string)kv.Value?["status"] ?? ""; r.Text = (string)kv.Value?["text"] ?? "";
                        r.Seconds = (double?)kv.Value?["seconds"] ?? -1; r.Note = (string)kv.Value?["note"] ?? "";
                    }
                Queue = new List<List<string>>();
                if (o["queue"] is JsonArray q)
                    foreach (var s in q) if (s is JsonArray a) Queue.Add(a.Select(x => (string)x).ToList());
                if (o["waitSec"] != null) WaitSec = (int)o["waitSec"];
                if (o["stepNo"] != null) StepNo = (int)o["stepNo"];
                // a step that was running when the app stopped: it crashed (or the TV closed the app)
                if (o["running"] is JsonArray run && run.Count > 0)
                {
                    foreach (var x in run)
                    {
                        var r = R((string)x);
                        r.Status = "crash"; r.Text = "приложение упало/закрылось";
                        Log.W("RESULT " + (string)x + ": the app stopped while it was on (crash or closed)");
                    }
                }
                foreach (var kv in Results) if (kv.Value.Status == "run") { kv.Value.Status = ""; kv.Value.Text = ""; }
            }
            catch (Exception e) { Log.W("results file: " + e.Message); }
        }
    }
}
