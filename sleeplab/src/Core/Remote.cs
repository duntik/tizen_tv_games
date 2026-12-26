// Client of the TV's own remote-control service (the one phone remote apps use): a WebSocket to
// wss://127.0.0.1:8002/api/v2/channels/samsung.remote.control (ws://…:8001 as a fallback). The first
// connection makes the TV ask "Allow?"; the token it then sends is saved and used next time, so the question
// comes once. Used to send a harmless key / pointer move (variants 8a/8b) and to dismiss the screensaver.
using System;
using System.IO;
using System.Net.Security;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace SleepLab
{
    public class Remote
    {
        public enum St { Off, Connecting, WaitingAllow, Ready, Denied, Failed }

        public volatile St State = St.Off;
        public string Detail = "";
        public string Endpoint = "";
        public long ReadyAtMs = -1;
        public int Sent, Received;
        readonly string tokenPath;
        readonly string name;
        string token;
        ClientWebSocket ws;
        readonly SemaphoreSlim sendLock = new SemaphoreSlim(1, 1);
        CancellationTokenSource cts;
        public Func<string> LanIp = () => null;

        public Remote(string dataDir, string displayName)
        {
            tokenPath = Path.Combine(dataDir, "remote-token.txt");
            name = displayName;
            try { if (File.Exists(tokenPath)) token = File.ReadAllText(tokenPath).Trim(); } catch { }
        }

        public bool IsReady => State == St.Ready;

        public static string Url(string scheme, string host, int port, string displayName, string token)
        {
            var q = new System.Collections.Generic.List<string>();
            if (displayName != null) q.Add("name=" + Uri.EscapeDataString(Convert.ToBase64String(Encoding.UTF8.GetBytes(displayName))));
            if (!string.IsNullOrEmpty(token)) q.Add("token=" + Uri.EscapeDataString(token));
            return scheme + "://" + host + ":" + port + "/api/v2/channels/samsung.remote.control" + (q.Count > 0 ? "?" + string.Join("&", q) : "");
        }

        public static string KeyMessage(string key) => new JsonObject
        {
            ["method"] = "ms.remote.control",
            ["params"] = new JsonObject { ["Cmd"] = "Click", ["DataOfCmd"] = key, ["Option"] = "false", ["TypeOfRemote"] = "SendRemoteKey" },
        }.ToJsonString();

        public static string MoveMessage(int dx, int dy) => new JsonObject
        {
            ["method"] = "ms.remote.control",
            ["params"] = new JsonObject
            {
                ["Cmd"] = "Move",
                ["Position"] = new JsonObject { ["x"] = dx, ["y"] = dy, ["Time"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString() },
                ["TypeOfRemote"] = "ProcessMouseDevice",
            },
        }.ToJsonString();

        /// <summary>Connects in the background, trying the secure port first, then the plain one, on 127.0.0.1 and the LAN address.</summary>
        public void Start()
        {
            if (State == St.Connecting || State == St.WaitingAllow || State == St.Ready) return;
            cts = new CancellationTokenSource();
            Task.Run(Connect);
        }

        public int TimeOuts;
        volatile bool gotTimeOut;

        // v1 on the TV: every wss://127.0.0.1:8002 connection got {"event":"ms.channel.timeOut"} at once and no question
        // appeared. v2 tries the documented variations one after another: an ASCII name, the TV's LAN address instead
        // of 127.0.0.1, the plain port 8001, no name at all. A variation that does not time out at once is waited on.
        async Task Connect()
        {
            State = St.Connecting;
            var lan = LanIp();
            var tries = new System.Collections.Generic.List<(string scheme, string host, int port, string name)>
            {
                ("wss", "127.0.0.1", 8002, name),
                ("wss", "127.0.0.1", 8002, "SleepLab"),
            };
            if (!string.IsNullOrEmpty(lan)) tries.Add(("wss", lan, 8002, "SleepLab"));
            tries.Add(("ws", "127.0.0.1", 8001, "SleepLab"));
            if (!string.IsNullOrEmpty(lan)) tries.Add(("ws", lan, 8001, "SleepLab"));
            tries.Add(("wss", "127.0.0.1", 8002, null));
            foreach (var t in tries)
            {
                if (cts.IsCancellationRequested) return;
                gotTimeOut = false;
                bool opened = await TryOne(t.scheme, t.host, t.port, t.name);
                if (State == St.Denied || State == St.Ready || State == St.Off) return;
                Log.W("remote: variation " + t.scheme + "://" + t.host + ":" + t.port + " name=" + (t.name ?? "(none)") + " -> " + (opened ? (gotTimeOut ? "timeOut at once" : "closed") : "no connection"));
                await Task.Delay(1500);
            }
            if (State != St.Denied) { State = St.Failed; Log.W("remote: no variation worked (" + TimeOuts + " immediate timeOuts): a TV setting probably blocks new devices"); }
        }

        /// <returns>true if the socket opened (the TV answered on this endpoint)</returns>
        async Task<bool> TryOne(string scheme, string host, int port, string displayName)
        {
            string url = Url(scheme, host, port, displayName, token);
            var c = new ClientWebSocket();
            bool opened = false;
            try
            {
                // the TV's certificate is self-signed
                c.Options.RemoteCertificateValidationCallback = (s, cert, chain, err) => true;
                Endpoint = scheme + "://" + host + ":" + port;
                Log.W("remote: connecting " + Endpoint + (string.IsNullOrEmpty(token) ? " (no token yet)" : " (with token)"));
                using (var to = CancellationTokenSource.CreateLinkedTokenSource(cts.Token))
                {
                    to.CancelAfter(5000);
                    await c.ConnectAsync(new Uri(url), to.Token);
                }
                opened = true;
                Log.W("remote: socket open " + Endpoint + ", waiting for the TV's answer (the TV may ask «Allow?»)");
                ws = c;
                State = St.WaitingAllow;
                var buf = new byte[16384];
                while (c.State == WebSocketState.Open && !cts.IsCancellationRequested)
                {
                    var sb = new StringBuilder();
                    WebSocketReceiveResult r;
                    do
                    {
                        r = await c.ReceiveAsync(new ArraySegment<byte>(buf), cts.Token);
                        if (r.MessageType == WebSocketMessageType.Close) break;
                        sb.Append(Encoding.UTF8.GetString(buf, 0, r.Count));
                    } while (!r.EndOfMessage);
                    if (r.MessageType == WebSocketMessageType.Close)
                    {
                        Log.W("remote: closed by the TV: " + c.CloseStatus + " " + c.CloseStatusDescription);
                        break;
                    }
                    Received++;
                    OnMessage(sb.ToString());
                }
            }
            catch (Exception e)
            {
                Detail = Endpoint + ": " + e.GetType().Name + ": " + e.Message;
                Log.W("remote: " + Detail);
            }
            bool wasReady = State == St.Ready;
            if (ws == c) ws = null;
            try { c.Dispose(); } catch { }
            if (State == St.Denied) return true;
            if (wasReady)
            {
                // the connection worked and then dropped: reconnect quietly
                State = St.Off;
                Log.W("remote: connection lost, reconnecting in 3 s");
                _ = Task.Delay(3000).ContinueWith(_ => Start());
                return true;
            }
            if (State == St.WaitingAllow) State = St.Connecting;
            return opened;
        }

        void OnMessage(string m)
        {
            Log.W("remote <- " + (m.Length > 400 ? m.Substring(0, 400) + "…" : m));
            string ev = null;
            JsonNode j = null;
            try { j = JsonNode.Parse(m); ev = (string)j?["event"]; } catch { }
            if (ev == "ms.channel.connect")
            {
                try
                {
                    var t = (string)j?["data"]?["token"];
                    if (!string.IsNullOrEmpty(t) && t != token) { token = t; File.WriteAllText(tokenPath, t); Log.W("remote: token saved"); }
                }
                catch (Exception e) { Log.W("remote: token: " + e.Message); }
                State = St.Ready;
                ReadyAtMs = Log.Ms;
                Detail = Endpoint;
                Log.W("remote: READY via " + Endpoint);
            }
            else if (ev == "ms.channel.unauthorized")
            {
                State = St.Denied;
                Detail = "TV said unauthorized (Deny pressed, or remote access off in settings)";
                Log.W("remote: " + Detail);
            }
            else if (ev == "ms.channel.timeOut")
            {
                Detail = "the TV's question timed out";
                TimeOuts++;
                gotTimeOut = true;
                Log.W("remote: " + Detail);
            }
        }

        public bool SendKey(string key) => Send(KeyMessage(key), "key " + key);
        public bool SendMove(int dx, int dy) => Send(MoveMessage(dx, dy), "move " + dx + "," + dy);

        bool Send(string json, string what)
        {
            var c = ws;
            if (c == null || State != St.Ready || c.State != WebSocketState.Open) { Log.W("remote: cannot send " + what + " (state " + State + ")"); return false; }
            Task.Run(async () =>
            {
                await sendLock.WaitAsync();
                try
                {
                    await c.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(json)), WebSocketMessageType.Text, true, CancellationToken.None);
                    Sent++;
                    Log.W("remote -> " + what);
                }
                catch (Exception e) { Log.W("remote: send " + what + ": " + e.GetType().Name + ": " + e.Message); }
                finally { sendLock.Release(); }
            });
            return true;
        }

        public void Stop()
        {
            try { cts?.Cancel(); } catch { }
            try { ws?.Abort(); } catch { }
            State = St.Off;
        }
    }
}
