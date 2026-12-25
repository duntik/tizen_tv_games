// The app's own settings, kept in the data folder (settings.json). localStorage 'tv.lang' of the web
// games is not visible to a C# app, so the language choice lives here. First start: English.
using System;
using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace TvDance
{
    public sealed class Settings
    {
        /// <summary>"en" or "ru". English unless the owner picked Russian.</summary>
        public string Lang = "en";
        /// <summary>What the site is told the browser is: desktop | tv | webos | mac (see Agents).</summary>
        public string Agent = Agents.Default;
        /// <summary>Remote over the site: auto | ring | cursor | site (keys go to the site untouched).</summary>
        public string Remote = "auto";
        /// <summary>Start the web engine with --autoplay-policy=no-user-gesture-required (needs a restart).</summary>
        public bool AutoplayFlag = true;
        /// <summary>WebView.VideoHoleEnabled: hardware video plane under the page (needs a restart).</summary>
        public bool VideoHole = true;
        /// <summary>Read-only log page on the home network: http://TV:8820/</summary>
        public bool LogServer = true;

        public static readonly string[] Remotes = { "auto", "ring", "cursor", "site" };

        public static Settings Load(string path)
        {
            var s = new Settings();
            try
            {
                if (path == null || !File.Exists(path)) return s;
                var o = JsonNode.Parse(File.ReadAllText(path)) as JsonObject;
                if (o == null) return s;
                s.Lang = Pick(o, "lang", s.Lang, "en", "ru");
                s.Agent = Pick(o, "agent", s.Agent, Agents.Modes);
                s.Remote = Pick(o, "remote", s.Remote, Remotes);
                s.AutoplayFlag = Bool(o, "autoplayFlag", s.AutoplayFlag);
                s.VideoHole = Bool(o, "videoHole", s.VideoHole);
                s.LogServer = Bool(o, "logServer", s.LogServer);
            }
            catch (Exception e) { Log.W("settings.json unreadable, defaults: " + e.Message); }
            return s;
        }

        public void Save(string path)
        {
            try { if (path != null) File.WriteAllText(path, ToJson()); }
            catch (Exception e) { Log.W("settings.json not saved: " + e.Message); }
        }

        public string ToJson()
        {
            var o = new JsonObject
            {
                ["lang"] = Lang, ["agent"] = Agent, ["remote"] = Remote,
                ["autoplayFlag"] = AutoplayFlag, ["videoHole"] = VideoHole, ["logServer"] = LogServer,
            };
            return o.ToJsonString(new JsonSerializerOptions { WriteIndented = true });
        }

        static string Pick(JsonObject o, string key, string def, params string[] allowed)
        {
            try
            {
                var v = o[key]?.GetValue<string>();
                if (v != null) foreach (var a in allowed) if (a == v) return v;
            }
            catch { }
            return def;
        }

        static bool Bool(JsonObject o, string key, bool def)
        {
            try { var n = o[key]; return n == null ? def : n.GetValue<bool>(); } catch { return def; }
        }

        public static string Next(string cur, string[] all)
        {
            int i = Array.IndexOf(all, cur);
            return all[(i + 1 + all.Length) % all.Length];
        }
    }
}
