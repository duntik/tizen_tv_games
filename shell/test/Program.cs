// Runs the shell's hub on a computer, for tests: dotnet run -- <port> <res dir>
using System;
using System.Threading;
namespace TvShell
{
    public static class Shell { public static void Log(string s) => Console.Error.WriteLine("shell: " + s); }
    public static class Program
    {
        public static void Main(string[] a)
        {
            if (a.Length > 0 && a[0] == "--awake-test") { Environment.Exit(AwakeTest.Run()); return; }
            Http.ResDir = a.Length > 1 ? a[1] : ".";
            if (a.Length > 2) { Hub.StatePath = a[2]; Hub.Load(); }
            Http.LanIp = "127.0.0.1";
            Http.ShellJs = () =>
            {
                var tpl = System.IO.Path.Combine(Http.ResDir, "shell.js");
                var info = "{\"hub\":\"http://127.0.0.1:" + Http.Port + "\",\"port\":" + Http.Port + ",\"lanIp\":\"127.0.0.1\",\"app\":\"test\"}";
                return System.IO.File.Exists(tpl) ? System.IO.File.ReadAllText(tpl).Replace("__INFO__", info) : "window.PARTY_URL='http://127.0.0.1:" + Http.Port + "';";
            };
            if (!Http.Start(a.Length > 0 ? int.Parse(a[0]) : 8799, 1)) { Console.Error.WriteLine("cannot listen: " + Http.Error); Environment.Exit(1); }
            Console.WriteLine("hub on " + Http.Port);
            Thread.Sleep(Timeout.Infinite);
        }
    }
}
