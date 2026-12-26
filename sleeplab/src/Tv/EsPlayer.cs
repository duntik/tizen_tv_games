// Variant 6: Samsung's ESPlayer (libesplusplayer.so) driven directly, the way OmegaTube plays video (see
// omegatube core/src/player/esplayer_api.*). A tiny black H.264 stream (res/media/black.h264) is fed in a
// loop on the video plane, video only, no sound. Struct layouts follow OmegaTube's declarations (with the
// same 64-byte reserve at the end of each struct, always zero).
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace SleepLab
{
    class EsPlayer : IDisposable
    {
        const string Lib = "libesplusplayer.so";
        const int STREAM_VIDEO = 1, DISPLAY_OVERLAY = 1, DISPLAY_MODE_LETTER_BOX = 0, VIDEO_H264 = 2;
        const int SUBMIT_NOT_PREPARED = 0, SUBMIT_FULL = 3, SUBMIT_SUCCESS = 4;

        [StructLayout(LayoutKind.Sequential)]
        struct Reserve64 { public ulong a, b, c, d, e, f, g, h; }

        [StructLayout(LayoutKind.Sequential)]
        struct EsPacket
        {
            public int type;
            public IntPtr buffer;
            public uint buffer_size;
            public ulong pts, duration;
            public IntPtr matroska_color_info;
            public uint hdr10p_metadata_size;
            public IntPtr hdr10p_metadata;
            public Reserve64 reserved;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct VideoStreamInfo
        {
            public IntPtr codec_data;
            public uint codec_data_length;
            public int mime_type;
            public uint width, height, max_width, max_height, framerate_num, framerate_den;
            public Reserve64 reserved;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct AppInfo { public IntPtr id, version, type; }

        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void ErrorCb(int error, IntPtr user);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void TypeCb(int type, IntPtr user);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void DoneCb([MarshalAs(UnmanagedType.I1)] bool ok, IntPtr user);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void VoidCb(IntPtr user);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void BufferCb(int type, int status, IntPtr user);

        [DllImport(Lib)] static extern IntPtr esplusplayer_create();
        [DllImport(Lib)] static extern int esplusplayer_open(IntPtr h);
        [DllImport(Lib)] static extern int esplusplayer_close(IntPtr h);
        [DllImport(Lib)] static extern int esplusplayer_destroy(IntPtr h);
        [DllImport(Lib)] static extern int esplusplayer_prepare_async(IntPtr h);
        [DllImport(Lib)] static extern int esplusplayer_start(IntPtr h);
        [DllImport(Lib)] static extern int esplusplayer_stop(IntPtr h);
        [DllImport(Lib)] static extern int esplusplayer_get_state(IntPtr h);
        [DllImport(Lib)] static extern int esplusplayer_set_ecore_display(IntPtr h, int type, IntPtr window, int x, int y, int w, int hh);
        [DllImport(Lib)] static extern int esplusplayer_set_display_mode(IntPtr h, int mode);
        [DllImport(Lib)] static extern int esplusplayer_set_app_info(IntPtr h, ref AppInfo info);
        [DllImport(Lib)] static extern int esplusplayer_set_video_stream_info(IntPtr h, ref VideoStreamInfo info);
        [DllImport(Lib)] static extern int esplusplayer_submit_packet(IntPtr h, ref EsPacket p);
        [DllImport(Lib)] static extern int esplusplayer_get_playing_time(IntPtr h, out ulong ms);
        [DllImport(Lib)] static extern int esplusplayer_set_error_cb(IntPtr h, ErrorCb cb, IntPtr user);
        [DllImport(Lib)] static extern int esplusplayer_set_eos_cb(IntPtr h, VoidCb cb, IntPtr user);
        [DllImport(Lib)] static extern int esplusplayer_set_ready_to_prepare_cb(IntPtr h, TypeCb cb, IntPtr user);
        [DllImport(Lib)] static extern int esplusplayer_set_prepare_async_done_cb(IntPtr h, DoneCb cb, IntPtr user);
        [DllImport(Lib)] static extern int esplusplayer_set_buffer_status_cb(IntPtr h, BufferCb cb, IntPtr user);
        [DllImport(Lib)] static extern int esplusplayer_set_resource_conflicted_cb(IntPtr h, VoidCb cb, IntPtr user);

        IntPtr handle;
        Thread feeder, control;
        volatile bool running, readyToFeed, prepared, prepareFailed;
        // the delegates handed to native code must stay alive
        ErrorCb onError; TypeCb onReady; DoneCb onDone; VoidCb onEos, onConflict; BufferCb onBuffer;
        IntPtr codecData, appId, appVer, appType;
        H264Stream stream;
        int submitted;

        public string Status = "";

        /// <summary>Starts playback. Returns false (with Status) if a step failed before playback could begin.</summary>
        public bool Start(string mediaFile, IntPtr ecoreWindow, int w, int h, string appIdStr)
        {
            stream = AnnexB.Parse(File.ReadAllBytes(mediaFile));
            Log.W("esplayer: stream " + stream.Frames.Count + " frames, avcC " + stream.AvcC.Length + " bytes, window " + ecoreWindow);
            handle = esplusplayer_create();
            if (handle == IntPtr.Zero) { Status = "create failed"; return false; }
            onError = (e, u) => Log.W("esplayer: ERROR cb " + e + " (0x" + e.ToString("x") + ")");
            onReady = (t, u) => { Log.W("esplayer: ready_to_prepare(" + t + ")"); if (t == STREAM_VIDEO) readyToFeed = true; };
            onDone = (ok, u) => { Log.W("esplayer: prepare_done ok=" + ok); if (ok) prepared = true; else prepareFailed = true; };
            onEos = u => Log.W("esplayer: eos");
            onConflict = u => Log.W("esplayer: RESOURCE CONFLICT (another player has the decoder)");
            onBuffer = (t, s, u) => { };
            R("set_error_cb", esplusplayer_set_error_cb(handle, onError, IntPtr.Zero));
            R("set_eos_cb", esplusplayer_set_eos_cb(handle, onEos, IntPtr.Zero));
            R("set_ready_to_prepare_cb", esplusplayer_set_ready_to_prepare_cb(handle, onReady, IntPtr.Zero));
            R("set_prepare_async_done_cb", esplusplayer_set_prepare_async_done_cb(handle, onDone, IntPtr.Zero));
            R("set_buffer_status_cb", esplusplayer_set_buffer_status_cb(handle, onBuffer, IntPtr.Zero));
            R("set_resource_conflicted_cb", esplusplayer_set_resource_conflicted_cb(handle, onConflict, IntPtr.Zero));
            int rc = R("open", esplusplayer_open(handle));
            if (rc != 0) { Status = "open " + rc; return false; }
            appId = Marshal.StringToHGlobalAnsi(appIdStr); appVer = Marshal.StringToHGlobalAnsi("1.0.0"); appType = Marshal.StringToHGlobalAnsi("MSE");
            var ai = new AppInfo { id = appId, version = appVer, type = appType };
            R("set_app_info", esplusplayer_set_app_info(handle, ref ai));
            if (ecoreWindow != IntPtr.Zero)
            {
                R("set_ecore_display", esplusplayer_set_ecore_display(handle, DISPLAY_OVERLAY, ecoreWindow, 0, 0, w, h));
                R("set_display_mode", esplusplayer_set_display_mode(handle, DISPLAY_MODE_LETTER_BOX));
            }
            else Log.W("esplayer: no ecore window, no display set");
            codecData = Marshal.AllocHGlobal(stream.AvcC.Length);
            Marshal.Copy(stream.AvcC, 0, codecData, stream.AvcC.Length);
            var vi = new VideoStreamInfo
            {
                codec_data = codecData, codec_data_length = (uint)stream.AvcC.Length, mime_type = VIDEO_H264,
                width = 640, height = 360, max_width = 1920, max_height = 1080, framerate_num = 10, framerate_den = 1,
            };
            rc = R("set_video_stream_info", esplusplayer_set_video_stream_info(handle, ref vi));
            if (rc != 0) { Status = "video info " + rc; return false; }
            running = true;
            feeder = new Thread(Feed) { IsBackground = true, Name = "es-feed" };
            feeder.Start();
            rc = R("prepare_async", esplusplayer_prepare_async(handle));
            if (rc != 0) { Status = "prepare " + rc; running = false; return false; }
            control = new Thread(Control) { IsBackground = true, Name = "es-control" };
            control.Start();
            Status = "preparing";
            return true;
        }

        int R(string what, int rc)
        {
            Log.W("esplayer: " + what + " -> " + rc);
            return rc;
        }

        void Control()
        {
            long t0 = Log.Ms;
            while (running && !prepared && !prepareFailed && Log.Ms - t0 < 15000) Thread.Sleep(20);
            if (!running) return;
            if (!prepared) { Status = prepareFailed ? "prepare failed" : "prepare timeout"; Log.W("esplayer: " + Status); return; }
            int rc = R("start", esplusplayer_start(handle));
            Status = rc == 0 ? "playing" : "start " + rc;
            long lastLog = 0;
            while (running)
            {
                Thread.Sleep(500);
                if (Log.Ms - lastLog > 30000)
                {
                    lastLog = Log.Ms;
                    ulong pos = 0;
                    try { esplusplayer_get_playing_time(handle, out pos); } catch { }
                    int st = -1;
                    try { st = esplusplayer_get_state(handle); } catch { }
                    Log.W("esplayer: state " + st + ", position " + pos + " ms, submitted " + submitted + " frames");
                }
            }
        }

        void Feed()
        {
            while (running && !readyToFeed) Thread.Sleep(5);
            Log.W("esplayer: feeding");
            const ulong frameMs = 100;
            ulong pts = 0;
            int i = 0;
            while (running)
            {
                var f = stream.Frames[i];
                i = (i + 1) % stream.Frames.Count;
                // keep at most ~2 s ahead of the playback position (before start: fill up to 2 s)
                while (running)
                {
                    ulong pos = 0;
                    if (prepared) { try { esplusplayer_get_playing_time(handle, out pos); } catch { } }
                    if (pts <= pos + 2000) break;
                    Thread.Sleep(30);
                }
                if (!running) break;
                var h = GCHandle.Alloc(f.Data, GCHandleType.Pinned);
                try
                {
                    var p = new EsPacket { type = STREAM_VIDEO, buffer = h.AddrOfPinnedObject(), buffer_size = (uint)f.Data.Length, pts = pts, duration = frameMs };
                    for (int tries = 0; running; tries++)
                    {
                        int st = esplusplayer_submit_packet(handle, ref p);
                        if (st == SUBMIT_SUCCESS) { submitted++; break; }
                        if (st == SUBMIT_FULL || st == SUBMIT_NOT_PREPARED) { Thread.Sleep(10); continue; }
                        if (tries == 0) Log.W("esplayer: submit status " + st + " at pts " + pts);
                        break;
                    }
                }
                finally { h.Free(); }
                pts += frameMs;
            }
        }

        public void Dispose()
        {
            running = false;
            try { feeder?.Join(1000); } catch { }
            try { control?.Join(1000); } catch { }
            if (handle != IntPtr.Zero)
            {
                Log.Try("esplayer stop", () => R("stop", esplusplayer_stop(handle)));
                Log.Try("esplayer close", () => R("close", esplusplayer_close(handle)));
                Log.Try("esplayer destroy", () => R("destroy", esplusplayer_destroy(handle)));
                handle = IntPtr.Zero;
            }
            foreach (var p in new[] { codecData, appId, appVer, appType }) if (p != IntPtr.Zero) Marshal.FreeHGlobal(p);
            codecData = appId = appVer = appType = IntPtr.Zero;
            Status = "off";
        }
    }
}
