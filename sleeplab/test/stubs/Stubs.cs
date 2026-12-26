// Compile-only stand-ins for the Tizen APIs the app uses, written from the TizenFX API10 sources
// (Tizen.NUI Window/WindowEvent/NUIConstants, Tizen.System Device, Tizen.Applications.Common,
// Tizen.Multimedia(.MediaPlayer)). They do nothing; the real build is the GitHub workflow.
#pragma warning disable CS0067, CS1591
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace Tizen.Applications
{
    public class DirectoryInfo { public string Data => "/tmp/"; public string Resource => "/tmp/"; }
    public static class AppControlOperations { public const string Default = "http://tizen.org/appcontrol/operation/default"; }
    public class AppControl
    {
        public string ApplicationId { get; set; }
        public string Operation { get; set; }
        public static void SendLaunchRequest(AppControl launchRequest) { }
    }
    public class AppControlReceivedEventArgs : EventArgs { }
    public class ApplicationRunningContext
    {
        public enum AppState { Undefined = 0, Foreground, Background, Service, Terminated }
        public string ApplicationId => "";
        public int ProcessId => 0;
        public AppState State => AppState.Undefined;
    }
    public class ApplicationLaunchedEventArgs : EventArgs { public ApplicationRunningContext ApplicationRunningContext { get; } }
    public class ApplicationTerminatedEventArgs : EventArgs { public ApplicationRunningContext ApplicationRunningContext { get; } }
    public static class ApplicationManager
    {
        public static event EventHandler<ApplicationLaunchedEventArgs> ApplicationLaunched;
        public static event EventHandler<ApplicationTerminatedEventArgs> ApplicationTerminated;
        public static Task<IEnumerable<ApplicationRunningContext>> GetRunningApplicationsAsync() => Task.FromResult<IEnumerable<ApplicationRunningContext>>(new ApplicationRunningContext[0]);
    }
}

namespace Tizen.System
{
    public enum PowerLock { Cpu, DisplayNormal, DisplayDim }
    public static class Power
    {
        public static void RequestLock(PowerLock type, int timeout) { }
        public static void ReleaseLock(PowerLock type) { }
    }
    public enum DisplayState { Normal, Dim, Off }
    public class DisplayStateChangedEventArgs : EventArgs { public DisplayState State { get; } }
    public class Display
    {
        public static DisplayState State { get; set; }
        public static event EventHandler<DisplayStateChangedEventArgs> StateChanged;
    }
}

namespace Tizen.Multimedia
{
    public enum PlayerState { Idle = 1, Ready, Playing, Paused, Preparing }
    public enum PlayerError { None }
    public enum PlaybackInterruptionReason { ResourceConflict }
    public class PlayerErrorOccurredEventArgs : EventArgs { public PlayerError Error { get; } }
    public class PlaybackInterruptedEventArgs : EventArgs { public PlaybackInterruptionReason Reason { get; } }
    public abstract class MediaSource { }
    public class MediaUriSource : MediaSource { public MediaUriSource(string uri) { } }
    public class Display { public Display(Tizen.NUI.Window window) { } }
    public class Player : IDisposable
    {
        public event EventHandler<EventArgs> PlaybackCompleted;
        public event EventHandler<PlaybackInterruptedEventArgs> PlaybackInterrupted;
        public event EventHandler<PlayerErrorOccurredEventArgs> ErrorOccurred;
        public PlayerState State => PlayerState.Idle;
        public Display Display { get; set; }
        public bool IsLooping { get; set; }
        public bool Muted { get; set; }
        public void SetSource(MediaSource s) { }
        public virtual Task PrepareAsync() => Task.CompletedTask;
        public virtual void Start() { }
        public virtual void Stop() { }
        public virtual void Unprepare() { }
        public void Dispose() { }
    }
}

namespace Tizen.NUI
{
    using Tizen.NUI.BaseComponents;

    public delegate R EventHandlerWithReturnType<T, U, R>(T source, U e);
    public enum ScreenOffMode { Timout, Never }
    public class Path { }   // exists in Tizen.NUI: clashes with System.IO.Path

    public class NUIApplication
    {
        public static string Version => "";            // Application.Version in Tizen
        public static void Post(Action a) { }          // CoreApplication.Post in Tizen
        public Tizen.Applications.DirectoryInfo DirectoryInfo { get; } = new Tizen.Applications.DirectoryInfo();
        protected virtual void OnCreate() { }
        protected virtual void OnPause() { }
        protected virtual void OnResume() { }
        protected virtual void OnTerminate() { }
        protected virtual void OnAppControlReceived(Tizen.Applications.AppControlReceivedEventArgs e) { }
        public void Exit() { }
        public void Run(string[] args) { }
    }

    public class Color { public Color(float r, float g, float b, float a) { } }
    public class Position { public Position(float x, float y) { } }
    public class Size { public Size(float w, float h) { } }
    public class Size2D { public int Width { get; set; } public int Height { get; set; } }

    public class Key
    {
        public enum StateType { Down, Up, Unknown }
        public string KeyPressedName { get; }
        public StateType State { get; }
    }

    public class Window
    {
        public static Window Instance { get; } = new Window();
        public Color BackgroundColor { get; set; }
        public Size2D WindowSize { get; } = new Size2D();
        public void Add(View v) { }
        public int GetNativeId() => 0;
        public bool SetScreenOffMode(ScreenOffMode m) => true;
        public ScreenOffMode GetScreenOffMode() => ScreenOffMode.Timout;
        public void KeepRendering(float seconds) { }
        public uint GetSupportedAuxiliaryHintCount() => 0;
        public string GetSupportedAuxiliaryHint(uint i) => "";
        public uint AddAuxiliaryHint(string hint, string value) => 0;
        public bool RemoveAuxiliaryHint(uint id) => true;
        public string GetAuxiliaryHintValue(uint id) => "";
        public void Raise() { }
        public void Activate() { }
        public class KeyEventArgs : EventArgs { public Key Key { get; set; } }
        public class FocusChangedEventArgs : EventArgs { public bool FocusGained { get; set; } }
        public class VisibilityChangedEventArgs : EventArgs { public bool Visibility { get; } }
        public class TouchEventArgs : EventArgs { }
        public class WheelEventArgs : EventArgs { }
        public event EventHandler<KeyEventArgs> KeyEvent;
        public event EventHandler<FocusChangedEventArgs> FocusChanged;
        public event EventHandler<VisibilityChangedEventArgs> VisibilityChanged;
        public event EventHandler<TouchEventArgs> TouchEvent;
        public event EventHandler<WheelEventArgs> WheelEvent;
        internal IntPtr GetNativeWindowHandler() => IntPtr.Zero;
    }

    public class Timer
    {
        public class TickEventArgs : EventArgs { }
        public Timer(uint ms) { }
        public event EventHandlerWithReturnType<object, TickEventArgs, bool> Tick;
        public void Start() { }
    }

    public class WebSettings { public bool JavaScriptEnabled { get; set; } }
    public class WebConsoleMessage { public string Text { get; } }
    public class WebViewPageLoadEventArgs : EventArgs { public string PageUrl { get; } }
    public class WebViewConsoleMessageReceivedEventArgs : EventArgs { public WebConsoleMessage ConsoleMessage { get; } }
}

namespace Tizen.NUI.BaseComponents
{
    using Tizen.NUI;

    public class View : IDisposable
    {
        public Position Position { get; set; }
        public Size Size { get; set; }
        public bool Focusable { get; set; }
        public void Dispose() { }
    }

    public class TextLabel : View
    {
        public TextLabel(string text) { }
        public string Text { get; set; }
        public Color TextColor { get; set; }
        public float PixelSize { get; set; }
    }

    public class WebView : View
    {
        public delegate void JavaScriptMessageHandler(string message);
        public WebView() { }
        public WebView(string[] args) { }
        public WebSettings Settings { get; }
        public event EventHandler<WebViewPageLoadEventArgs> PageLoadFinished;
        public event EventHandler<WebViewConsoleMessageReceivedEventArgs> ConsoleMessageReceived;
        public void LoadUrl(string url) { }
        public void EvaluateJavaScript(string script) { }
        public void AddJavaScriptMessageHandler(string objectName, JavaScriptMessageHandler handler) { }
    }
}
