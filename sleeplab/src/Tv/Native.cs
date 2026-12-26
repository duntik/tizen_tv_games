// Native calls used by the variants and the discovery. Every call site wraps them in try/catch: a missing
// library or symbol is a DllNotFoundException / EntryPointNotFoundException, logged and skipped.
using System;
using System.Runtime.InteropServices;

namespace SleepLab
{
    static class Native
    {
        // ---------------------------------------------------------------- capi-system-device (deviced)
        const string Device = "libcapi-system-device.so.0";
        public const int POWER_LOCK_CPU = 0, POWER_LOCK_DISPLAY = 1, POWER_LOCK_DISPLAY_DIM = 2;
        [DllImport(Device, EntryPoint = "device_power_request_lock", CallingConvention = CallingConvention.Cdecl)]
        public static extern int DevicePowerRequestLock(int type, int timeoutMs);
        [DllImport(Device, EntryPoint = "device_power_release_lock", CallingConvention = CallingConvention.Cdecl)]
        public static extern int DevicePowerReleaseLock(int type);
        [DllImport(Device, EntryPoint = "device_display_change_state", CallingConvention = CallingConvention.Cdecl)]
        public static extern int DeviceDisplayChangeState(int state);   // 0 normal, 1 dim, 2 off
        [DllImport(Device, EntryPoint = "device_display_get_state", CallingConvention = CallingConvention.Cdecl)]
        public static extern int DeviceDisplayGetState(out int state);

        // ---------------------------------------------------------------- efl-util
        const string EflUtil = "libcapi-ui-efl-util.so.0";
        public const int EFL_UTIL_SCREEN_MODE_DEFAULT = 0, EFL_UTIL_SCREEN_MODE_ALWAYS_ON = 1;
        [DllImport(EflUtil, EntryPoint = "efl_util_set_window_screen_mode", CallingConvention = CallingConvention.Cdecl)]
        public static extern int EflUtilSetWindowScreenMode(IntPtr window, int mode);
        [DllImport(EflUtil, EntryPoint = "efl_util_get_window_screen_mode", CallingConvention = CallingConvention.Cdecl)]
        public static extern int EflUtilGetWindowScreenMode(IntPtr window, out int mode);
        public const uint EFL_UTIL_INPUT_DEVTYPE_TOUCHSCREEN = 1, EFL_UTIL_INPUT_DEVTYPE_KEYBOARD = 2, EFL_UTIL_INPUT_DEVTYPE_POINTER = 4;
        [DllImport(EflUtil, EntryPoint = "efl_util_input_initialize_generator", CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr EflUtilInputInitializeGenerator(uint devType);
        [DllImport(EflUtil, EntryPoint = "efl_util_input_deinitialize_generator", CallingConvention = CallingConvention.Cdecl)]
        public static extern int EflUtilInputDeinitializeGenerator(IntPtr h);
        [DllImport(EflUtil, EntryPoint = "efl_util_input_generate_key", CallingConvention = CallingConvention.Cdecl)]
        public static extern int EflUtilInputGenerateKey(IntPtr h, [MarshalAs(UnmanagedType.LPStr)] string keyName, int pressed);

        [DllImport("libcapi-base-common.so.0", EntryPoint = "get_last_result", CallingConvention = CallingConvention.Cdecl)]
        public static extern int GetLastResult();

        // ---------------------------------------------------------------- ecore-wl2 (window handle, key grabs)
        const string Wl2 = "libecore_wl2.so.1";
        [DllImport(Wl2, EntryPoint = "ecore_wl2_window_keygrab_set", CallingConvention = CallingConvention.Cdecl)]
        [return: MarshalAs(UnmanagedType.I1)]
        public static extern bool WindowKeygrabSet(IntPtr window, [MarshalAs(UnmanagedType.LPStr)] string key, int mod, int notMod, int priority, int mode);

        // ---------------------------------------------------------------- capi-screensaver (TV)
        // Prototypes from the TV's own .NET wrapper (Tizen.TV.Application.Window.Interop.Screensaver, logged by the
        // v1 discovery): int screensaver_reset_timeout(void); int screensaver_always_on(unsigned char enable);
        // int screensaver_override_reset(unsigned char enable); int screensaver_init(void); void screensaver_fini(void).
        // libwebapis_avplay (the web player) calls screensaver_reset_timeout() every 30 s while it plays.
        const string Saver = "libcapi-screensaver.so";
        [DllImport(Saver, EntryPoint = "screensaver_reset_timeout", CallingConvention = CallingConvention.Cdecl)]
        public static extern int ScreensaverResetTimeout();
        [DllImport(Saver, EntryPoint = "screensaver_always_on", CallingConvention = CallingConvention.Cdecl)]
        public static extern int ScreensaverAlwaysOn(byte enable);
        [DllImport(Saver, EntryPoint = "screensaver_override_reset", CallingConvention = CallingConvention.Cdecl)]
        public static extern int ScreensaverOverrideReset(byte enable);
        [DllImport(Saver, EntryPoint = "screensaver_init", CallingConvention = CallingConvention.Cdecl)]
        public static extern int ScreensaverInit();
        [DllImport(Saver, EntryPoint = "screensaver_fini", CallingConvention = CallingConvention.Cdecl)]
        public static extern void ScreensaverFini();

        // ---------------------------------------------------------------- vconf
        const string Vconf = "libvconf.so.0";
        [DllImport(Vconf, EntryPoint = "vconf_get_int", CallingConvention = CallingConvention.Cdecl)]
        public static extern int VconfGetInt([MarshalAs(UnmanagedType.LPStr)] string key, out int value);
        [DllImport(Vconf, EntryPoint = "vconf_get_bool", CallingConvention = CallingConvention.Cdecl)]
        public static extern int VconfGetBool([MarshalAs(UnmanagedType.LPStr)] string key, out int value);
        [DllImport(Vconf, EntryPoint = "vconf_get_str", CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr VconfGetStr([MarshalAs(UnmanagedType.LPStr)] string key);
        [DllImport(Vconf, EntryPoint = "vconf_set_int", CallingConvention = CallingConvention.Cdecl)]
        public static extern int VconfSetInt([MarshalAs(UnmanagedType.LPStr)] string key, int value);
        [DllImport(Vconf, EntryPoint = "vconf_set_bool", CallingConvention = CallingConvention.Cdecl)]
        public static extern int VconfSetBool([MarshalAs(UnmanagedType.LPStr)] string key, int value);

        // ---------------------------------------------------------------- GIO (D-Bus), read-only use plus filtered calls
        const string Gio = "libgio-2.0.so.0";
        const string Glib = "libglib-2.0.so.0";
        public const int G_BUS_TYPE_SYSTEM = 1, G_BUS_TYPE_SESSION = 2;
        [DllImport(Gio, EntryPoint = "g_bus_get_sync", CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr GBusGetSync(int busType, IntPtr cancellable, out IntPtr error);
        [DllImport(Gio, EntryPoint = "g_dbus_connection_call_sync", CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr GDbusConnectionCallSync(IntPtr conn,
            [MarshalAs(UnmanagedType.LPStr)] string busName, [MarshalAs(UnmanagedType.LPStr)] string objectPath,
            [MarshalAs(UnmanagedType.LPStr)] string iface, [MarshalAs(UnmanagedType.LPStr)] string method,
            IntPtr parameters, IntPtr replyType, int flags, int timeoutMs, IntPtr cancellable, out IntPtr error);
        [DllImport(Glib, EntryPoint = "g_variant_print", CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr GVariantPrint(IntPtr v, int typeAnnotate);
        [DllImport(Glib, EntryPoint = "g_variant_unref", CallingConvention = CallingConvention.Cdecl)]
        public static extern void GVariantUnref(IntPtr v);
        [DllImport(Glib, EntryPoint = "g_variant_parse", CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr GVariantParse(IntPtr type, [MarshalAs(UnmanagedType.LPStr)] string text, IntPtr limit, IntPtr endptr, out IntPtr error);
        [DllImport(Glib, EntryPoint = "g_variant_type_new", CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr GVariantTypeNew([MarshalAs(UnmanagedType.LPStr)] string type);
        [DllImport(Glib, EntryPoint = "g_variant_get_child_value", CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr GVariantGetChildValue(IntPtr v, UIntPtr index);
        [DllImport(Glib, EntryPoint = "g_variant_get_string", CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr GVariantGetString(IntPtr v, IntPtr length);
        [DllImport(Glib, EntryPoint = "g_error_free", CallingConvention = CallingConvention.Cdecl)]
        public static extern void GErrorFree(IntPtr e);
        [DllImport(Glib, EntryPoint = "g_free", CallingConvention = CallingConvention.Cdecl)]
        public static extern void GFree(IntPtr p);

        /// <summary>GError's message (struct { GQuark domain; gint code; gchar *message; }), freed.</summary>
        public static string TakeError(IntPtr err)
        {
            if (err == IntPtr.Zero) return null;
            string m;
            try
            {
                int code = Marshal.ReadInt32(err, 4);
                m = "(" + code + ") " + Marshal.PtrToStringUTF8(Marshal.ReadIntPtr(err, 8));
            }
            catch (Exception e) { m = "unreadable GError: " + e.Message; }
            try { GErrorFree(err); } catch { }
            return m;
        }

        public static string TakeGString(IntPtr p)
        {
            if (p == IntPtr.Zero) return null;
            var s = Marshal.PtrToStringUTF8(p);
            try { GFree(p); } catch { }
            return s;
        }

        /// <summary>Calls a D-Bus method; args as GVariant text with its type, e.g. ("(i)", "(0,)"), or nulls.</summary>
        public static string DbusCall(IntPtr conn, string dest, string path, string iface, string method, string argType, string argText, int timeoutMs, out string error)
        {
            error = null;
            IntPtr parms = IntPtr.Zero;
            if (argType != null)
            {
                var t = GVariantTypeNew(argType);
                parms = GVariantParse(t, argText, IntPtr.Zero, IntPtr.Zero, out var perr);
                if (parms == IntPtr.Zero) { error = "args: " + TakeError(perr); return null; }
            }
            var r = GDbusConnectionCallSync(conn, dest, path, iface, method, parms, IntPtr.Zero, 0, timeoutMs, IntPtr.Zero, out var err);
            if (r == IntPtr.Zero) { error = TakeError(err) ?? "no reply"; return null; }
            string text = TakeGString(GVariantPrint(r, 0));
            GVariantUnref(r);
            return text;
        }

        /// <summary>The (s) reply of Introspect as plain XML.</summary>
        public static string DbusIntrospect(IntPtr conn, string dest, string path, out string error)
        {
            error = null;
            var r = GDbusConnectionCallSync(conn, dest, path, "org.freedesktop.DBus.Introspectable", "Introspect", IntPtr.Zero, IntPtr.Zero, 0, 1500, IntPtr.Zero, out var err);
            if (r == IntPtr.Zero) { error = TakeError(err) ?? "no reply"; return null; }
            try
            {
                var child = GVariantGetChildValue(r, UIntPtr.Zero);
                var xml = Marshal.PtrToStringUTF8(GVariantGetString(child, IntPtr.Zero));
                GVariantUnref(child);
                return xml;
            }
            finally { GVariantUnref(r); }
        }
    }
}
