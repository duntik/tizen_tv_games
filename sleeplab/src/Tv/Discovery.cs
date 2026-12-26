// Variant 9, part 1: look for "the function the web API uses" without running anything.
//  - shared libraries whose names hint at appcommon / screensaver / webapis / power / display / avoc …:
//    their dynamic symbols (ELF .dynsym) and strings containing "screensaver";
//  - D-Bus (system and session bus): service names, then Introspect of the likely ones, looking for
//    methods/signals with "saver" in the name;
//  - .NET assemblies of the TV (/usr/share/dotnet.tizen): types and methods with "ScreenSaver";
//  - vconf keys seen in those strings: read and logged.
// Everything found is logged. Candidates with an obvious "set screensaver" shape are kept for variant 9 (the
// calls) and 9v (vconf), which run only when switched on.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace SleepLab
{
    class CSymbol { public string Lib, Name; }
    class DbusMethod { public int Bus; public string Dest, Path, Iface, Name, InSig; public List<string> ArgNames = new List<string>(); }

    static class Discovery
    {
        public static volatile bool Done;
        public static volatile string Status = "поиск…";
        public static readonly List<CSymbol> CCandidates = new List<CSymbol>();
        public static readonly List<DbusMethod> DbusCandidates = new List<DbusMethod>();
        public static readonly List<MethodInfo> ManagedCandidates = new List<MethodInfo>();
        public static readonly List<string> VconfKeys = new List<string>();
        public static readonly List<string> TvAssemblies = new List<string>();
        public static int SymbolHits, StringHits, DbusHits, ManagedHits;

        static readonly string[] LibWords = { "appcommon", "screensaver", "saver", "webapi", "ss", "power", "display", "avoc", "deviced" };
        static readonly string[] Needles = { "screensaver", "screen_saver", "screen-saver", "ScreenSaver" };
        static readonly Regex Destructive = new Regex("reset|remove|delete|kill|destroy|init|fini|shutdown|factory|format|reboot|poweroff|power_off|erase|clear|free|unref|uninstall", RegexOptions.IgnoreCase);
        static readonly Regex CSetter = new Regex(@"^[A-Za-z0-9_]*(set|disable)_?screen_?saver[A-Za-z0-9_]*$", RegexOptions.IgnoreCase);
        static readonly Regex VconfKey = new Regex(@"^(db|memory|file)/[A-Za-z0-9_./\-]+$");

        public static void Start()
        {
            new Thread(() =>
            {
                long t0 = Log.Ms;
                Log.Try("discovery: libraries", Libraries);
                Log.Try("discovery: vconf", ReadVconf);
                Log.Try("discovery: managed", Managed);
                Log.Try("discovery: dbus", Dbus);
                Status = "найдено: символов " + SymbolHits + ", строк " + StringHits + ", D-Bus " + DbusHits + ", .NET " + ManagedHits +
                         "; к вызову: " + (CCandidates.Count + DbusCandidates.Count + ManagedCandidates.Count) + ", vconf " + VconfKeys.Count;
                Log.W("discovery done in " + (Log.Ms - t0) / 1000 + " s: " + Status);
                Done = true;
            }) { IsBackground = true, Name = "discovery", Priority = ThreadPriority.BelowNormal }.Start();
        }

        // ---------------------------------------------------------------- shared libraries
        static void Libraries()
        {
            var files = new List<string>();
            foreach (var root in new[] { "/usr/lib", "/usr/lib64", "/lib", "/lib64", "/usr/apps/org.tizen.tv-viewer" })
                Walk(root, 0, files);
            var picked = files.Where(f =>
            {
                var n = Path.GetFileName(f).ToLowerInvariant();
                return n.Contains(".so") && LibWords.Any(w => n.Contains(w));
            }).Distinct().Take(600).ToList();
            Log.W("discovery: " + files.Count + " files under the lib folders, " + picked.Count + " libraries match the name words");
            foreach (var f in picked)
            {
                byte[] b = null;
                try { b = Elf.ReadCapped(f, 48L << 20); } catch (Exception e) { Log.W("discovery: read " + f + ": " + e.Message); continue; }
                if (b == null || !Elf.IsElf(b)) continue;
                var syms = Elf.DynamicSymbols(b, out var err);
                var hits = syms.Where(s => Needles.Any(n => s.Name.IndexOf(n, StringComparison.OrdinalIgnoreCase) >= 0)).ToList();
                var strs = Elf.Strings(b, 6, Needles, 60);
                if (hits.Count == 0 && strs.Count == 0) continue;
                Log.W("discovery: LIB " + f + " (" + b.Length / 1024 + " KB, " + syms.Count + " dyn symbols" + (err != null ? ", " + err : "") + ")");
                foreach (var s in hits)
                {
                    SymbolHits++;
                    Log.W("discovery:   sym " + s);
                    if (s.IsDefined && s.IsFunction && !s.Name.StartsWith("_Z") && CSetter.IsMatch(s.Name) && !Destructive.IsMatch(s.Name))
                    {
                        lock (CCandidates) CCandidates.Add(new CSymbol { Lib = f, Name = s.Name });
                        Log.W("discovery:   -> call candidate " + s.Name);
                    }
                }
                foreach (var s in strs)
                {
                    StringHits++;
                    Log.W("discovery:   str \"" + s + "\"");
                    if (VconfKey.IsMatch(s) && !VconfKeys.Contains(s)) VconfKeys.Add(s);
                }
            }
        }

        static void Walk(string dir, int depth, List<string> files)
        {
            if (depth > 4 || files.Count > 30000) return;
            try
            {
                if (!Directory.Exists(dir)) return;
                foreach (var f in Directory.EnumerateFiles(dir)) files.Add(f);
                foreach (var d in Directory.EnumerateDirectories(dir))
                {
                    try { if (new DirectoryInfo(d).Attributes.HasFlag(FileAttributes.ReparsePoint)) continue; } catch { continue; }
                    Walk(d, depth + 1, files);
                }
            }
            catch { }
        }

        // ---------------------------------------------------------------- vconf
        static readonly string[] GuessKeys =
        {
            "db/menu/system/screensaver", "db/menu/system/screen_saver", "db/setting/screensaver", "db/menu/picture/screensaver",
            "memory/screensaver/state", "memory/tv/screensaver", "db/menu/system/autoprotectiontime", "db/menu/system/auto_protection_time",
        };

        public static string ReadKey(string key)
        {
            var parts = new List<string>();
            try { if (Native.VconfGetInt(key, out var v) == 0) parts.Add("int=" + v); } catch (Exception e) { return "vconf: " + e.GetType().Name; }
            try { if (Native.VconfGetBool(key, out var v) == 0) parts.Add("bool=" + v); } catch { }
            try
            {
                var p = Native.VconfGetStr(key);
                if (p != IntPtr.Zero) parts.Add("str=\"" + Marshal.PtrToStringUTF8(p) + "\"");
            }
            catch { }
            return parts.Count == 0 ? "unreadable (" + LastResult() + ")" : string.Join(", ", parts);
        }

        static string LastResult()
        {
            try { return "0x" + Native.GetLastResult().ToString("x"); } catch { return "?"; }
        }

        static void ReadVconf()
        {
            foreach (var k in GuessKeys) if (!VconfKeys.Contains(k)) VconfKeys.Add(k);
            foreach (var k in VconfKeys.ToList())
                Log.W("discovery: vconf " + k + " -> " + ReadKey(k));
        }

        // ---------------------------------------------------------------- .NET assemblies of the TV
        static void Managed()
        {
            var dlls = new List<string>();
            foreach (var root in new[] { "/usr/share/dotnet.tizen", "/usr/share/dotnet", "/opt/usr/share/dotnet.tizen" })
            {
                var all = new List<string>();
                Walk(root, 0, all);
                dlls.AddRange(all.Where(f => f.EndsWith(".dll", StringComparison.OrdinalIgnoreCase)));
            }
            Log.W("discovery: " + dlls.Count + " .NET assemblies on the TV");
            var tv = dlls.Where(d => Path.GetFileName(d).StartsWith("Tizen.TV", StringComparison.OrdinalIgnoreCase)).Select(Path.GetFileName).Distinct().ToList();
            lock (TvAssemblies) TvAssemblies.AddRange(dlls.Where(d => Path.GetFileName(d).StartsWith("Tizen.TV", StringComparison.OrdinalIgnoreCase)));
            Log.W("discovery: TV assemblies: " + string.Join(", ", tv));
            var utf16 = Encoding.Unicode.GetBytes("ScreenSaver");
            foreach (var d in dlls)
            {
                byte[] b;
                try { b = Elf.ReadCapped(d, 32L << 20); } catch { continue; }
                if (b == null) continue;
                bool ascii = Contains(b, Encoding.ASCII.GetBytes("ScreenSaver")) || Contains(b, Encoding.ASCII.GetBytes("Screensaver")) || Contains(b, Encoding.ASCII.GetBytes("screensaver"));
                if (!ascii && !Contains(b, utf16)) continue;
                Log.W("discovery: .NET " + d + " mentions ScreenSaver");
                Log.Try("discovery: load " + Path.GetFileName(d), () => Reflect(d));
            }
        }

        static bool Contains(byte[] hay, byte[] needle)
        {
            for (int i = 0; i + needle.Length <= hay.Length; i++)
            {
                if (hay[i] != needle[0]) continue;
                int j = 1;
                while (j < needle.Length && hay[i + j] == needle[j]) j++;
                if (j == needle.Length) return true;
            }
            return false;
        }

        static void Reflect(string path)
        {
            Assembly a;
            try { a = Assembly.Load(AssemblyName.GetAssemblyName(path)); }
            catch { a = Assembly.LoadFrom(path); }
            Type[] types;
            try { types = a.GetTypes(); }
            catch (ReflectionTypeLoadException e) { types = e.Types.Where(t => t != null).ToArray(); }
            foreach (var t in types)
            {
                bool typeHit = t.FullName != null && t.FullName.IndexOf("saver", StringComparison.OrdinalIgnoreCase) >= 0;
                foreach (var m in t.GetMembers(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Instance | BindingFlags.DeclaredOnly))
                {
                    if (!typeHit && m.Name.IndexOf("saver", StringComparison.OrdinalIgnoreCase) < 0) continue;
                    ManagedHits++;
                    Log.W("discovery:   .NET " + t.FullName + " :: " + Describe(m));
                    if (m is MethodInfo mi && mi.IsStatic && mi.IsPublic && Regex.IsMatch(mi.Name, "^(Set|Disable).*Saver", RegexOptions.IgnoreCase) && !Destructive.IsMatch(mi.Name) &&
                        mi.GetParameters().Length <= 2 && mi.GetParameters().All(p => p.ParameterType == typeof(bool) || p.ParameterType == typeof(int) || p.ParameterType.IsEnum))
                    {
                        lock (ManagedCandidates) ManagedCandidates.Add(mi);
                        Log.W("discovery:   -> call candidate " + t.FullName + "." + mi.Name);
                    }
                }
                if (typeHit && t.IsEnum) Log.W("discovery:   enum " + t.FullName + " = " + string.Join(", ", Enum.GetNames(t)));
            }
        }

        public static string Describe(MemberInfo m)
        {
            switch (m)
            {
                case MethodInfo mi:
                    return (mi.IsStatic ? "static " : "") + (mi.IsPublic ? "public " : "non-public ") + mi.ReturnType.Name + " " + mi.Name + "(" +
                           string.Join(", ", mi.GetParameters().Select(p => p.ParameterType.Name + " " + p.Name)) + ")";
                case ConstructorInfo ci:
                    return (ci.IsPublic ? "public " : "non-public ") + "ctor(" + string.Join(", ", ci.GetParameters().Select(p => p.ParameterType.Name + " " + p.Name)) + ")";
                case PropertyInfo pi: return "property " + pi.PropertyType.Name + " " + pi.Name;
                case FieldInfo fi: return "field " + fi.FieldType.Name + " " + fi.Name;
                case EventInfo ei: return "event " + ei.Name;
                default: return m.MemberType + " " + m.Name;
            }
        }

        // ---------------------------------------------------------------- D-Bus
        static readonly Regex NameHint = new Regex("saver|screen|display|power|deviced|avoc|appcommon|tvs|tv\\.|samsung|setting|system", RegexOptions.IgnoreCase);
        static int introspections;

        static void Dbus()
        {
            foreach (int bus in new[] { Native.G_BUS_TYPE_SYSTEM, Native.G_BUS_TYPE_SESSION })
            {
                string busName = bus == Native.G_BUS_TYPE_SYSTEM ? "system" : "session";
                IntPtr conn;
                try { conn = Native.GBusGetSync(bus, IntPtr.Zero, out var err); if (conn == IntPtr.Zero) { Log.W("discovery: dbus " + busName + ": " + Native.TakeError(err)); continue; } }
                catch (Exception e) { Log.W("discovery: dbus " + busName + ": " + e.GetType().Name + ": " + e.Message); return; }
                var reply = Native.DbusCall(conn, "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "ListNames", null, null, 3000, out var lerr);
                if (reply == null) { Log.W("discovery: dbus " + busName + " ListNames: " + lerr); continue; }
                var names = Regex.Matches(reply, "'([^']+)'").Select(m => m.Groups[1].Value).Where(n => !n.StartsWith(":")).Distinct().ToList();
                Log.W("discovery: dbus " + busName + " names (" + names.Count + "): " + string.Join(" ", names));
                introspections = 0;
                foreach (var n in names.Where(n => NameHint.IsMatch(n)))
                {
                    if (introspections > 400) { Log.W("discovery: dbus introspection limit reached"); break; }
                    IntrospectTree(conn, bus, n, "/", 0);
                }
            }
        }

        static void IntrospectTree(IntPtr conn, int bus, string dest, string path, int depth)
        {
            if (depth > 5 || introspections > 400) return;
            introspections++;
            string xml = Native.DbusIntrospect(conn, dest, path, out var err);
            if (xml == null) { if (depth == 0) Log.W("discovery: dbus " + dest + " " + path + ": " + err); return; }
            // interfaces and their methods/signals
            foreach (Match im in Regex.Matches(xml, "<interface name=\"([^\"]+)\">(.*?)</interface>", RegexOptions.Singleline))
            {
                string iface = im.Groups[1].Value;
                if (iface.StartsWith("org.freedesktop.DBus.")) continue;
                foreach (Match mm in Regex.Matches(im.Groups[2].Value, "<(method|signal|property) name=\"([^\"]+)\"(/>|.*?</\\1>)", RegexOptions.Singleline))
                {
                    string kind = mm.Groups[1].Value, name = mm.Groups[2].Value;
                    bool hit = (name + " " + iface + " " + path).IndexOf("saver", StringComparison.OrdinalIgnoreCase) >= 0;
                    if (!hit) continue;
                    DbusHits++;
                    var args = Regex.Matches(mm.Value, "<arg ([^>]*)/?>").Select(a => a.Groups[1].Value).ToList();
                    Log.W("discovery:   dbus " + dest + " " + path + " " + iface + " " + kind + " " + name + " [" + string.Join("; ", args) + "]");
                    if (kind != "method" || Destructive.IsMatch(name)) continue;
                    var m = new DbusMethod { Bus = bus, Dest = dest, Path = path, Iface = iface, Name = name };
                    var sig = new StringBuilder();
                    bool simple = true;
                    foreach (var a in args)
                    {
                        string dir = Attr(a, "direction") ?? "in", type = Attr(a, "type") ?? "";
                        if (dir != "in") continue;
                        if (type != "i" && type != "u" && type != "b" && type != "s") simple = false;
                        sig.Append(type);
                        m.ArgNames.Add(Attr(a, "name") ?? "");
                    }
                    m.InSig = sig.ToString();
                    if (simple && m.InSig.Length <= 2 && Regex.IsMatch(name, "set|disable|enable|off|on|lock|inhibit|state", RegexOptions.IgnoreCase))
                    {
                        lock (DbusCandidates) DbusCandidates.Add(m);
                        Log.W("discovery:   -> call candidate " + dest + " " + iface + "." + name + "(" + m.InSig + ")");
                    }
                }
            }
            foreach (Match nm in Regex.Matches(xml, "<node name=\"([^\"]+)\""))
            {
                string child = nm.Groups[1].Value;
                if (child.StartsWith("/")) continue;
                IntrospectTree(conn, bus, dest, (path == "/" ? "" : path) + "/" + child, depth + 1);
            }
        }

        static string Attr(string attrs, string name)
        {
            var m = Regex.Match(attrs, name + "=\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : null;
        }
    }
}
