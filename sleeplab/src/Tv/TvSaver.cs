// The TV's own .NET wrapper of capi-screensaver: Tizen.TV.Application.Window.Screensaver (public static
// ResetTimeout(), AlwaysOn(bool), OverrideReset(bool), Reset(), SetDefault(), Deactivate()…), found by the v1
// discovery in /usr/share/dotnet.tizen/framework/Tizen.TV.Application.Window.dll. It is not in the public
// Tizen.NET reference set, so it is reached by reflection. At start the P/Invoke entry points of its Interop
// class are logged: they are the exact C prototypes of libcapi-screensaver.so.
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;

namespace SleepLab
{
    static class TvSaver
    {
        static Type saver;
        static bool tried;

        public static Type Type
        {
            get
            {
                if (!tried) { tried = true; Log.Try("TV Screensaver wrapper", Load); }
                return saver;
            }
        }

        static void Load()
        {
            Assembly asm = null;
            try { asm = Assembly.Load(new AssemblyName("Tizen.TV.Application.Window")); }
            catch (Exception e) { Log.W("tvsaver: Assembly.Load: " + e.GetType().Name + ": " + e.Message); }
            if (asm == null)
            {
                var f = "/usr/share/dotnet.tizen/framework/Tizen.TV.Application.Window.dll";
                if (File.Exists(f)) asm = Assembly.LoadFrom(f);
            }
            if (asm == null) { Log.W("tvsaver: no Tizen.TV.Application.Window"); return; }
            saver = asm.GetType("Tizen.TV.Application.Window.Screensaver");
            Log.W("tvsaver: " + asm.FullName + ", Screensaver type " + (saver != null ? "found" : "missing"));
            if (saver != null)
                foreach (var f in saver.GetFields(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic))
                    Log.Try("tvsaver field", () => Log.W("tvsaver: field " + f.Name + " = " + f.GetValue(null)));
            // the exact native prototypes: [DllImport] of Interop+Screensaver and the library name
            Type[] types;
            try { types = asm.GetTypes(); } catch (ReflectionTypeLoadException e) { types = e.Types.Where(t => t != null).ToArray(); }
            foreach (var t in types.Where(t => t.FullName != null && t.FullName.Contains("Interop") && t.FullName.IndexOf("saver", StringComparison.OrdinalIgnoreCase) >= 0))
                foreach (var m in t.GetMethods(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly))
                {
                    string entry = "?", lib = "?";
                    try
                    {
                        var di = m.GetCustomAttribute<DllImportAttribute>();
                        if (di != null) { entry = di.EntryPoint ?? m.Name; lib = di.Value; }
                    }
                    catch (Exception e) { entry = e.GetType().Name; }
                    Log.W("tvsaver: P/Invoke " + lib + " " + entry + " <- " + m.ReturnType.Name + " " + m.Name + "(" +
                          string.Join(", ", m.GetParameters().Select(p => p.ParameterType.Name + " " + p.Name)) + ")");
                }
            foreach (var t in types.Where(t => t.FullName != null && t.FullName.EndsWith("Interop+Libraries")))
                foreach (var f in t.GetFields(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic))
                    Log.Try("tvsaver lib", () => Log.W("tvsaver: library " + f.Name + " = " + f.GetValue(null)));
        }

        /// <summary>Calls a public static method of the wrapper; returns a short result for the log and the screen.</summary>
        public static string Call(string method, params object[] args)
        {
            var t = Type;
            if (t == null) return "нет обёртки";
            var m = t.GetMethods(BindingFlags.Static | BindingFlags.Public).FirstOrDefault(x => x.Name == method && x.GetParameters().Length == args.Length);
            if (m == null) { Log.W("tvsaver: no " + method + "/" + args.Length); return "нет метода"; }
            try
            {
                var r = m.Invoke(null, args);
                string s = r == null ? "ok" : Describe(r);
                Log.W("tvsaver: Screensaver." + method + "(" + string.Join(", ", args) + ") -> " + s);
                return s;
            }
            catch (TargetInvocationException e)
            {
                var x = e.InnerException ?? e;
                Log.W("tvsaver: Screensaver." + method + ": " + x.GetType().Name + ": " + x.Message);
                return x.GetType().Name;
            }
        }

        static string Describe(object r)
        {
            var props = r.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance);
            var fields = r.GetType().GetFields(BindingFlags.Public | BindingFlags.Instance);
            if (props.Length == 0 && fields.Length == 0) return r.ToString();
            return r.GetType().Name + "{" + string.Join(", ",
                props.Select(p => { try { return p.Name + "=" + p.GetValue(r); } catch { return p.Name + "=?"; } })
                     .Concat(fields.Select(f => f.Name + "=" + f.GetValue(r)))) + "}";
        }
    }
}
