// What the site is told the browser is. WebView.UserAgent changes both the HTTP header and
// navigator.userAgent (the old .wgt wrapper could only change what scripts read, never the header).
using System.Text.RegularExpressions;

namespace TvDance
{
    public static class Agents
    {
        public const string Default = "desktop";
        public static readonly string[] Modes = { "desktop", "tv", "webos", "mac" };

        /// <summary>Chromium major version of the engine, from its own user agent. Tizen 10: 130.</summary>
        public static int EngineMajor(string engineUa)
        {
            if (!string.IsNullOrEmpty(engineUa))
            {
                var m = Regex.Match(engineUa, @"Chrome/(\d+)");
                if (!m.Success) m = Regex.Match(engineUa, @"\b(\d{2,3})\.\d+\.\d+\.\d+/[\d.]+ TV\b");
                if (m.Success && int.TryParse(m.Groups[1].Value, out int v) && v >= 60 && v < 400) return v;
            }
            return 130;
        }

        /// <summary>The user agent for a mode; null = leave the engine's own (Tizen TV) user agent.</summary>
        public static string For(string mode, string engineUa)
        {
            int major = EngineMajor(engineUa);
            string chrome = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + major + ".0.0.0 Safari/537.36";
            switch (mode)
            {
                case "tv": return null;
                case "webos": return "Mozilla/5.0 (Web0S; Linux/SmartTV) " + chrome + " WebAppManager";
                case "mac": return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) " + chrome;
                default: return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " + chrome;
            }
        }

        /// <summary>navigator.platform that matches the mode (set by the page helper).</summary>
        public static string Platform(string mode)
        {
            switch (mode)
            {
                case "desktop": return "Win32";
                case "mac": return "MacIntel";
                default: return null;
            }
        }
    }
}
