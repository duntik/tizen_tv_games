// HubProbeCs: can a C# (.NET) app on the TV accept connections from phones?
// Opens a tiny HTTP server (TcpListener) on 0.0.0.0:8791 and tries HttpListener on 8792, checks itself
// through 127.0.0.1 and through the TV's address, serves a phone page with SSE ticks, watches its own
// threads for freezing (Home / another app), and shows everything on screen with error codes.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

namespace HubProbeCs
{
    public class App : NUIApplication
    {
        const int MainPort = 8791;
        const int HttpListenerPort = 8792;
        const string ProbeVersion = "1.0.1";

        static readonly object Gate = new object();
        static readonly List<string> Lines = new List<string>();   // result lines (stay)
        static readonly List<string> Events = new List<string>();  // log (last N)
        static readonly List<string> Phones = new List<string>();
        static readonly DateTime T0 = DateTime.Now;
        static long ticks, maxGapMs, gaps, requests;
        static int sseClients;
        static string lanIp = null, phoneUrl = null, logPath = null;

        TextLabel title, body, side;
        Tizen.NUI.Timer renderTimer;   // a field: a local Timer gets garbage-collected and stops ticking
        bool dirty = true;

        static string Clock() => DateTime.Now.ToString("HH:mm:ss");

        static void Result(bool? ok, string text, Exception e = null)
        {
            string icon = ok == true ? "[OK]  " : ok == false ? "[FAIL]" : "[info]";
            string line = icon + " " + text;
            if (e != null) line += "\n        " + Explain(e);
            lock (Gate) { Lines.Add(line); }
            Log(line.Replace("\n", " "));
        }

        static void Log(string s)
        {
            string line = Clock() + " " + s;
            lock (Gate)
            {
                Events.Add(line);
                if (Events.Count > 300) Events.RemoveAt(0);
            }
            try { if (logPath != null) File.AppendAllText(logPath, line + "\n"); } catch { }
        }

        static string Explain(Exception e)
        {
            var se = e as SocketException ?? e.InnerException as SocketException;
            if (se != null)
            {
                string why;
                switch (se.SocketErrorCode)
                {
                    case SocketError.AccessDenied: why = "нет прав открыть порт: телевизор запрещает приложению быть сервером"; break;
                    case SocketError.AddressAlreadyInUse: why = "порт занят (приложение уже запущено или порт держит другое)"; break;
                    case SocketError.AddressNotAvailable: why = "у телевизора нет такого адреса"; break;
                    case SocketError.ConnectionRefused: why = "отказ: никто не слушает этот адрес/порт или его закрыл файрвол"; break;
                    case SocketError.TimedOut: why = "нет ответа: пакеты отбрасываются (файрвол)"; break;
                    case SocketError.NetworkUnreachable: why = "сеть недоступна"; break;
                    case SocketError.HostUnreachable: why = "адрес недоступен"; break;
                    default: why = "ошибка сети"; break;
                }
                return "код " + se.SocketErrorCode + " (" + (int)se.SocketErrorCode + "): " + why + " — " + se.Message;
            }
            if (e is HttpListenerException hle) return "HttpListener код " + hle.ErrorCode + ": " + hle.Message;
            if (e is PlatformNotSupportedException) return "PlatformNotSupported: в этой .NET на телевизоре такого нет — " + e.Message;
            if (e is UnauthorizedAccessException) return "UnauthorizedAccess: нет прав — " + e.Message;
            return e.GetType().Name + ": " + e.Message;
        }

        protected override void OnCreate()
        {
            base.OnCreate();
            Window win = Window.Instance;
            win.BackgroundColor = new Color(0.06f, 0.07f, 0.1f, 1f);
            Size2D ws = win.WindowSize;
            float W = ws.Width > 0 ? ws.Width : 1920, H = ws.Height > 0 ? ws.Height : 1080;
            float k = W / 1920f;

            title = new TextLabel("Проверка сервера C# (.NET) v" + ProbeVersion)
            {
                TextColor = new Color(0.43f, 0.91f, 0.66f, 1f), PixelSize = 44 * k,
                Position = new Position(40 * k, 24 * k), Size = new Size(1840 * k, 64 * k)
            };
            body = new TextLabel("…")
            {
                TextColor = Color.White, PixelSize = 22 * k, MultiLine = true,
                Position = new Position(40 * k, 100 * k), Size = new Size(1150 * k, 960 * k),
                VerticalAlignment = VerticalAlignment.Top
            };
            side = new TextLabel("…")
            {
                TextColor = new Color(0.85f, 0.88f, 0.93f, 1f), PixelSize = 22 * k, MultiLine = true,
                Position = new Position(1220 * k, 100 * k), Size = new Size(660 * k, 960 * k),
                VerticalAlignment = VerticalAlignment.Top
            };
            win.Add(title); win.Add(body); win.Add(side);
            win.KeyEvent += OnKey;

            try { logPath = System.IO.Path.Combine(DirectoryInfo.Data, "hubprobecs-log.txt"); File.AppendAllText(logPath, "\n=== start " + DateTime.Now + "\n"); }
            catch (Exception e) { logPath = null; Log("журнал в файл не пишется: " + e.Message); }

            Result(null, ".NET " + Environment.Version + ", " + System.Runtime.InteropServices.RuntimeInformation.OSDescription);
            new Thread(RunChecks) { IsBackground = true, Name = "checks" }.Start();
            new Thread(Heartbeat) { IsBackground = true, Name = "heartbeat" }.Start();

            renderTimer = new Tizen.NUI.Timer(500);
            renderTimer.Tick += (s, e) => { try { Render(); } catch (Exception ex) { Log("экран: " + ex.Message); } return true; };
            renderTimer.Start();
        }

        // ---------------------------------------------------------------- checks
        static void RunChecks()
        {
            try
            {
                var ips = new List<string>();
                foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily != AddressFamily.InterNetwork || IPAddress.IsLoopback(ua.Address)) continue;
                        string ip = ua.Address.ToString();
                        if (ip.StartsWith("169.254.")) continue;
                        ips.Add(ni.Name + " " + ip);
                        if (lanIp == null) lanIp = ip;
                    }
                }
                Result(lanIp != null, "Адрес телевизора: " + (ips.Count > 0 ? string.Join(", ", ips) : "не найден"));
            }
            catch (Exception e) { Result(false, "Адрес телевизора", e); }

            // 1) TcpListener on all addresses — the main test
            TcpListener main = TryListen(IPAddress.Any, MainPort, "0.0.0.0:" + MainPort + " (вся домашняя сеть)");
            if (main == null) main = TryListen(IPAddress.Loopback, MainPort, "127.0.0.1:" + MainPort + " (только телевизор)");
            if (main != null) new Thread(() => AcceptLoop(main)) { IsBackground = true, Name = "accept" }.Start();

            // 2) other variants, only to know
            var alt = TryListen(IPAddress.Any, 0, "0.0.0.0:любой порт");
            if (alt != null) { try { alt.Stop(); } catch { } }
            var low = TryListen(IPAddress.Any, 80, "0.0.0.0:80 (низкий порт, отказ ожидаем)", expectFail: true);
            if (low != null) { try { low.Stop(); } catch { } }
            TryHttpListener();
            TryUdp();

            if (main != null && lanIp != null && ((IPEndPoint)main.LocalEndpoint).Address.Equals(IPAddress.Any))
            {
                phoneUrl = "http://" + lanIp + ":" + MainPort + "/";
                Result(true, "Адрес для телефонов: " + phoneUrl);
            }
            else Result(false, "Адрес для телефонов: нет (порт для сети не открылся или нет адреса)");

            Thread.Sleep(500);
            SelfGet("Сам к себе через 127.0.0.1", "http://127.0.0.1:" + MainPort + "/ping");
            if (lanIp != null) SelfGet("Сам к себе через адрес в сети", "http://" + lanIp + ":" + MainPort + "/ping");
            SelfGet("Интернет (https, GitHub)", "https://api.github.com/");
            Log("Проверки закончены. Дальше — телефон.");
        }

        static TcpListener TryListen(IPAddress addr, int port, string label, bool expectFail = false)
        {
            try
            {
                var l = new TcpListener(addr, port);
                l.Start(64);
                Result(true, "Открыть порт " + label + " → слушает " + l.LocalEndpoint);
                return l;
            }
            catch (Exception e)
            {
                Result(expectFail ? (bool?)null : false, "Открыть порт " + label, e);
                return null;
            }
        }

        static void TryHttpListener()
        {
            try
            {
                var hl = new HttpListener();
                hl.Prefixes.Add("http://*:" + HttpListenerPort + "/");
                hl.Start();
                Result(true, "HttpListener на :" + HttpListenerPort + " запущен");
                new Thread(() =>
                {
                    while (true)
                    {
                        try
                        {
                            var ctx = hl.GetContext();
                            byte[] b = Encoding.UTF8.GetBytes("hello from HttpListener " + Clock());
                            ctx.Response.AddHeader("Access-Control-Allow-Origin", "*");
                            ctx.Response.OutputStream.Write(b, 0, b.Length);
                            ctx.Response.Close();
                        }
                        catch (Exception e) { Log("HttpListener: " + e.Message); Thread.Sleep(1000); }
                    }
                }) { IsBackground = true }.Start();
            }
            catch (Exception e) { Result(null, "HttpListener (не обязателен)", e); }
        }

        static void TryUdp()
        {
            try
            {
                using (var u = new UdpClient(new IPEndPoint(IPAddress.Any, 18793)))
                {
                    u.EnableBroadcast = true;
                    byte[] m = Encoding.ASCII.GetBytes("hubprobecs");
                    u.Send(m, m.Length, new IPEndPoint(IPAddress.Broadcast, 18793));
                    u.Client.ReceiveTimeout = 2000;
                    var from = new IPEndPoint(IPAddress.Any, 0);
                    u.Receive(ref from);
                    Result(true, "UDP-широковещание (автопоиск) работает");
                }
            }
            catch (Exception e) { Result(null, "UDP-широковещание (не обязательно)", e); }
        }

        static void SelfGet(string label, string url)
        {
            try
            {
                var sw = System.Diagnostics.Stopwatch.StartNew();
                var req = (HttpWebRequest)WebRequest.Create(url);
                req.Timeout = 5000;
                req.UserAgent = "HubProbeCs";
                using (var resp = (HttpWebResponse)req.GetResponse())
                    Result(true, label + ": HTTP " + (int)resp.StatusCode + " за " + sw.ElapsedMilliseconds + " мс");
            }
            catch (WebException we) when (we.Response is HttpWebResponse r)
            {
                Result((int)r.StatusCode < 500 ? (bool?)true : false, label + ": HTTP " + (int)r.StatusCode + " (сервер ответил)");
            }
            catch (Exception e) { Result(false, label + " (" + url + ")", e); }
        }

        // ---------------------------------------------------------------- tiny HTTP server
        static void AcceptLoop(TcpListener l)
        {
            while (true)
            {
                try
                {
                    var c = l.AcceptTcpClient();
                    new Thread(() => Serve(c)) { IsBackground = true }.Start();
                }
                catch (Exception e) { Log("accept: " + Explain(e)); Thread.Sleep(500); }
            }
        }

        static void Serve(TcpClient c)
        {
            string remote = "?";
            try
            {
                remote = ((IPEndPoint)c.Client.RemoteEndPoint).Address.ToString();
                var s = c.GetStream();
                var head = new StringBuilder();
                var buf = new byte[1];
                while (head.Length < 16384)
                {
                    int n = s.Read(buf, 0, 1);
                    if (n <= 0) break;
                    head.Append((char)buf[0]);
                    if (head.Length >= 4 && head.ToString(head.Length - 4, 4) == "\r\n\r\n") break;
                }
                string[] first = head.ToString().Split('\n')[0].Trim().Split(' ');
                string method = first.Length > 0 ? first[0] : "", path = first.Length > 1 ? first[1] : "/";
                int len = 0;
                foreach (var h in head.ToString().Split('\n'))
                    if (h.ToLowerInvariant().StartsWith("content-length:")) int.TryParse(h.Substring(15).Trim(), out len);
                byte[] bodyBytes = new byte[Math.Max(0, Math.Min(len, 4 * 1024 * 1024))];
                int got = 0;
                while (got < bodyBytes.Length) { int n = s.Read(bodyBytes, got, bodyBytes.Length - got); if (n <= 0) break; got += n; }
                Interlocked.Increment(ref requests);
                if (path != "/ping" && path != "/events") Log("запрос с " + remote + ": " + method + " " + path);
                string p = path.Split('?')[0];

                if (p == "/events") { Sse(s, remote); return; }
                if (p == "/ping") { Send(s, 200, "text/plain", "pong " + Interlocked.Read(ref ticks)); return; }
                if (p == "/echo") { Send(s, 200, "application/json", "{\"bytes\":" + got + "}"); return; }
                if (p == "/report" && method == "POST")
                {
                    string txt = Encoding.UTF8.GetString(bodyBytes, 0, got);
                    lock (Gate) { Phones.Add(Clock() + " " + remote + ": " + txt); if (Phones.Count > 8) Phones.RemoveAt(0); }
                    Log("отчёт телефона " + remote + ": " + txt);
                    Send(s, 200, "application/json", "{\"ok\":true}");
                    return;
                }
                if (p == "/report.txt") { Send(s, 200, "text/plain; charset=utf-8", ReportText()); return; }
                Send(s, 200, "text/html; charset=utf-8", PhonePage);
            }
            catch (Exception e) { Log("ответ " + remote + ": " + e.Message); }
            finally { try { c.Close(); } catch { } }
        }

        static void Send(Stream s, int code, string type, string text)
        {
            byte[] b = Encoding.UTF8.GetBytes(text);
            string h = "HTTP/1.1 " + code + " OK\r\nContent-Type: " + type + "\r\nContent-Length: " + b.Length +
                       "\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
            byte[] hb = Encoding.ASCII.GetBytes(h);
            s.Write(hb, 0, hb.Length);
            s.Write(b, 0, b.Length);
            s.Flush();
        }

        static void Sse(Stream s, string remote)
        {
            string h = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nCache-Control: no-store\r\n" +
                       "Access-Control-Allow-Origin: *\r\nConnection: keep-alive\r\n\r\nretry: 2000\n\n";
            byte[] hb = Encoding.UTF8.GetBytes(h);
            s.Write(hb, 0, hb.Length);
            Interlocked.Increment(ref sseClients);
            Log("SSE подключился " + remote);
            try
            {
                while (true)
                {
                    byte[] b = Encoding.UTF8.GetBytes("event: tick\ndata: {\"tick\":" + Interlocked.Read(ref ticks) + ",\"at\":\"" + Clock() + "\"}\n\n");
                    s.Write(b, 0, b.Length);
                    s.Flush();
                    Thread.Sleep(1000);
                }
            }
            catch { }
            finally { Interlocked.Decrement(ref sseClients); Log("SSE отключился " + remote); }
        }

        // ---------------------------------------------------------------- freezing detector
        static void Heartbeat()
        {
            var last = DateTime.Now;
            while (true)
            {
                Thread.Sleep(1000);
                var now = DateTime.Now;
                long gap = (long)(now - last).TotalMilliseconds;
                last = now;
                Interlocked.Increment(ref ticks);
                if (gap > maxGapMs) maxGapMs = gap;
                if (gap > 2500) { Interlocked.Increment(ref gaps); Log("ПАУЗА: потоки стояли " + gap / 1000 + " с (приложение было заморожено)"); }
            }
        }

        protected override void OnPause() { Log("система: приложение свёрнуто (OnPause)"); base.OnPause(); }
        protected override void OnResume() { Log("система: приложение снова на экране (OnResume)"); dirty = true; base.OnResume(); }
        protected override void OnTerminate() { Log("система: приложение закрывается (OnTerminate)"); base.OnTerminate(); }

        // ---------------------------------------------------------------- screen
        int scroll = 0;
        void OnKey(object sender, Window.KeyEventArgs e)
        {
            if (e.Key.State != Key.StateType.Down) return;
            string key = e.Key.KeyPressedName;
            if (key == "Down") { scroll += 5; dirty = true; }
            else if (key == "Up") { scroll = Math.Max(0, scroll - 5); dirty = true; }
            else if (key == "XF86Back" || key == "Escape") Exit();
        }

        void Render()
        {
            string b, sd;
            lock (Gate)
            {
                var all = new List<string>();
                foreach (var l in Lines) all.AddRange(l.Split('\n'));
                b = string.Join("\n", all.Skip(Math.Min(scroll, Math.Max(0, all.Count - 1))).Take(34));
                var sb = new StringBuilder();
                sb.Append("ТЕЛЕФОН: откройте в браузере\n").Append(phoneUrl ?? "(адреса нет)").Append("\n\n");
                sb.Append("Работает ").Append((int)(DateTime.Now - T0).TotalSeconds).Append(" с, тиков ").Append(Interlocked.Read(ref ticks));
                sb.Append("\nСамая длинная пауза: ").Append(maxGapMs).Append(" мс, заморозок: ").Append(gaps);
                sb.Append("\nЗапросов: ").Append(Interlocked.Read(ref requests)).Append(", SSE: ").Append(sseClients).Append("\n\n");
                sb.Append("ТЕЛЕФОНЫ\n").Append(Phones.Count > 0 ? string.Join("\n", Phones.Skip(Math.Max(0, Phones.Count - 3))) : "пока никого").Append("\n\n");
                sb.Append("ЖУРНАЛ\n").Append(string.Join("\n", Events.Skip(Math.Max(0, Events.Count - 12))));
                sd = sb.ToString();
            }
            body.Text = b + "\n\n▲ ▼ листать · Back выход";
            side.Text = sd;
        }

        static string ReportText()
        {
            lock (Gate)
            {
                return "HubProbeCs " + ProbeVersion + " — отчёт " + DateTime.Now + "\nадрес для телефонов: " + phoneUrl +
                       "\nработает " + (int)(DateTime.Now - T0).TotalSeconds + " с, тиков " + ticks + ", самая длинная пауза " + maxGapMs + " мс, заморозок " + gaps +
                       "\n\n== Результаты ==\n" + string.Join("\n", Lines) +
                       "\n\n== Телефоны ==\n" + string.Join("\n", Phones) +
                       "\n\n== Журнал ==\n" + string.Join("\n", Events);
            }
        }

        const string PhonePage = @"<!DOCTYPE html><html lang=ru><head><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>
<title>C# сервер на телевизоре</title><style>body{margin:0;font:16px/1.4 sans-serif;background:#10131a;color:#eef1f6}.w{padding:16px}
h1{font-size:22px;color:#6ee7a8}.c{background:#1a1f2b;border-radius:12px;padding:12px;margin:10px 0}.ok{color:#6ee7a8}.bad{color:#ff7b7b}
button{font:inherit;font-weight:600;padding:12px;border:0;border-radius:10px;background:#3b82f6;color:#fff}textarea{width:100%;height:220px;background:#0b0d12;color:#dfe5ee;font:12px monospace}</style></head>
<body><div class=w><h1>✅ Телефон открыл страницу с телевизора (C#)</h1>
<div class=c id=res>Проверяю…</div><div class=c><b id=live>Связь: …</b><div id=tl></div></div>
<div class=c>Нажмите Home на пульте, подождите 30 с, смотрите на «Связь». Вернитесь в приложение. Потом нажмите кнопку ниже.<br><br>
<button id=b>Полный отчёт</button><textarea id=t></textarea></div></div>
<script>
var R=[],TL=[],last=0,silent=0,tick=0;function $(i){return document.getElementById(i)}
function clk(){return new Date().toTimeString().slice(0,8)}
function show(){$('res').innerHTML=R.map(function(r){return '<div class='+(r[0]?'ok':'bad')+'>'+(r[0]?'✅ ':'❌ ')+r[1]+'</div>'}).join('')}
function x(m,u,b,cb){var q=new XMLHttpRequest(),t=Date.now();q.open(m,u,true);q.timeout=8000;q.onload=function(){cb(q.status==200,Date.now()-t,q.responseText)};q.onerror=q.ontimeout=function(){cb(false,Date.now()-t,'')};q.send(b)}
x('GET','/ping',null,function(ok,t){R.push([ok,'Запрос /ping за '+t+' мс']);show();
 x('POST','/echo',new Array(204801).join('x'),function(ok2,t2,txt){R.push([ok2&&txt.indexOf('204800')>0,'Отправка 200 КБ за '+t2+' мс']);show();
  var es=new EventSource('/events'),n=0,t0=Date.now(),done=false;
  es.addEventListener('tick',function(e){var d=JSON.parse(e.data);tick=d.tick;n++;if(silent){TL.push(clk()+' связь вернулась после '+Math.round((Date.now()-silent)/1000)+' с');silent=0;$('tl').innerHTML=TL.join('<br>');rep()}
   last=Date.now();if(n==3&&!done){done=true;R.push([true,'SSE: 3 тика за '+(Date.now()-t0)+' мс']);show();rep()}});
  setTimeout(function(){if(!done){done=true;R.push([false,'SSE не работает (тиков: '+n+')']);show();rep()}},8000);
 });});
function rep(){x('POST','/report',R.map(function(r){return (r[0]?'OK ':'FAIL ')+r[1]}).join('; ')+(TL.length?' | '+TL.join('; '):''),function(){})}
setInterval(function(){var a=last?Math.round((Date.now()-last)/1000):-1;if(a>=0&&a<=2)$('live').innerHTML='<span class=ok>● Связь есть</span>, тик '+tick;else{if(!silent&&last){silent=last;TL.push(clk()+' тишина');$('tl').innerHTML=TL.join('<br>')}$('live').innerHTML='<span class=bad>● Нет связи '+(a>=0?a+' с':'')+'</span>'}},1000);
$('b').onclick=function(){x('GET','/report.txt',null,function(ok,t,txt){$('t').value=ok?txt+'\n\nтелефон: '+navigator.userAgent+'\nсвязь: '+TL.join('; '):'не получилось';$('t').select()})};
</script></body></html>";

        static void Main(string[] args)
        {
            new App().Run(args);
        }
    }
}
