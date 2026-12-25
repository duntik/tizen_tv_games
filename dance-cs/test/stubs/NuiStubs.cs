// Compile-only stand-ins for the Tizen.NUI / Tizen.System members the app uses, written from the
// TizenFX API10 sources (src/Tizen.NUI/src/public|internal/WebView/*.cs, Window/WindowEvent.cs).
// They let `dotnet build test/StubCheck.csproj` type-check src/Tv offline (nuget.org is not reachable
// here). They do nothing; the real build is the GitHub workflow against Tizen.NET 10.0.0.17508.
#pragma warning disable CS0067, CS1591
using System;

namespace Tizen.Applications
{
    public class DirectoryInfo { public string Data => "/tmp/"; public string Resource => "/tmp/"; }
}

namespace Tizen.System
{
    public enum PowerLock { Cpu, DisplayNormal, DisplayDim }
    public static class Power
    {
        public static void RequestLock(PowerLock type, int timeout) { }
        public static void ReleaseLock(PowerLock type) { }
    }
}

namespace Tizen.NUI
{
    using Tizen.NUI.BaseComponents;

    public delegate R ReturnTypeEventHandler<T, U, R>(T source, U e);
    public delegate R EventHandlerWithReturnType<T, U, R>(T source, U e);

    public class NUIApplication
    {
        public Tizen.Applications.DirectoryInfo DirectoryInfo { get; } = new Tizen.Applications.DirectoryInfo();
        protected virtual void OnCreate() { }
        protected virtual void OnPause() { }
        protected virtual void OnResume() { }
        protected virtual void OnTerminate() { }
        public void Exit() { }
        public void Run(string[] args) { }
    }

    public class Disposable : IDisposable { public void Dispose() { } }

    public class Color
    {
        public Color(float r, float g, float b, float a) { }
        public static readonly Color White = new Color(1, 1, 1, 1);
    }
    public class Position { public Position(float x, float y) { } }
    public class Size { public Size(float w, float h) { } }
    public class Size2D { public int Width { get; set; } public int Height { get; set; } }
    public enum HorizontalAlignment { Begin, Center, End }
    public enum VerticalAlignment { Top, Center, Bottom }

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
        public void Remove(View v) { }
        public class KeyEventArgs : EventArgs { public Key Key { get; set; } }
        public event EventHandler<KeyEventArgs> KeyEvent;
        public event ReturnTypeEventHandler<object, KeyEventArgs, bool> InterceptKeyEvent;
    }

    public class FocusManager
    {
        public static FocusManager Instance { get; } = new FocusManager();
        public View FocusIndicator { get; set; }
        public bool SetCurrentFocusView(View v) => true;
    }

    public class Timer
    {
        public class TickEventArgs : EventArgs { }
        public Timer(uint ms) { }
        public event EventHandlerWithReturnType<object, TickEventArgs, bool> Tick;
        public void Start() { }
        public void Stop() { }
    }

    public class WebSettings : Disposable
    {
        public bool JavaScriptEnabled { get; set; }
        public bool SpatialNavigationEnabled { get; set; }
        public bool MixedContentsAllowed { get; set; }
    }

    public class WebContext : Disposable
    {
        public enum CacheModelType { DocumentViewer, DocumentBrowser, PrimaryWebBrowser }
        public enum ApplicationType { WebBrowser, HbbTv, WebRuntime, Other }
        public CacheModelType CacheModel { get; set; }
        public bool CacheEnabled { get; set; }
        public ApplicationType AppType { get; set; }
        public string ProxyUrl { get; set; }
    }

    public class WebCookieManager : Disposable
    {
        public enum CookieAcceptPolicyType { Always, Never, NoThirdParty }
        public enum CookiePersistentStorageType { Text, SqlLite }
        public CookieAcceptPolicyType CookieAcceptPolicy { get; set; }
        public void SetPersistentStorage(string path, CookiePersistentStorageType storageType) { }
    }

    public class WebPageLoadError : Disposable
    {
        public enum ErrorType { None, Internal, Network }
        public enum ErrorCode { Unknown, Canceled, CantSupportMimetype, FailedFileIo, CannotConnect, CannotLookupHost, FailedTlsHandshake, InvalidCertificate, RequestTimeout, TooManyRedirects, TooManyRequests, BadUrl, UnsupportedScheme, Authentication, InternalServer, Other }
        public string Url { get; }
        public ErrorCode Code { get; }
        public string Description { get; }
        public ErrorType Type { get; }
    }

    public class WebConsoleMessage : Disposable
    {
        public enum SeverityLevel { Empty, Log, Warning, Error, Debug, Info }
        public string Source { get; }
        public uint Line { get; }
        public SeverityLevel Level { get; }
        public string Text { get; }
    }

    public class WebViewPageLoadEventArgs : EventArgs { public WebView WebView { get; } public string PageUrl { get; } }
    public class WebViewPageLoadErrorEventArgs : EventArgs { public WebPageLoadError PageLoadError { get; } }
    public class WebViewUrlChangedEventArgs : EventArgs { public string NewPageUrl { get; } }
    public class WebViewConsoleMessageReceivedEventArgs : EventArgs { public WebConsoleMessage ConsoleMessage { get; } }
}

namespace Tizen.NUI.BaseComponents
{
    using Tizen.NUI;

    public class View : IDisposable
    {
        public Position Position { get; set; }
        public Size Size { get; set; }
        public Color BackgroundColor { get; set; }
        public bool Focusable { get; set; }
        public void Add(View child) { }
        public void Remove(View child) { }
        public void Show() { }
        public void Hide() { }
        public void RaiseToTop() { }
        public void Dispose() { }
    }

    public class TextLabel : View
    {
        public TextLabel(string text) { }
        public string Text { get; set; }
        public Color TextColor { get; set; }
        public float PixelSize { get; set; }
        public bool MultiLine { get; set; }
        public HorizontalAlignment HorizontalAlignment { get; set; }
        public VerticalAlignment VerticalAlignment { get; set; }
    }

    public class WebView : View
    {
        public delegate void JavaScriptMessageHandler(string message);
        public delegate void JavaScriptAlertCallback(string message);
        public delegate void JavaScriptConfirmCallback(string message);
        public delegate void JavaScriptPromptCallback(string message1, string message2);

        public WebView() { }
        public WebView(string[] args) { }

        public WebSettings Settings { get; }
        public WebContext Context { get; }
        public WebCookieManager CookieManager { get; }
        public string Url { get; set; }
        public string UserAgent { get; set; }
        public string Title { get; }
        public float LoadProgressPercentage { get; }
        public bool VideoHoleEnabled { get; set; }
        public bool KeyEventsEnabled { get; set; }

        public event EventHandler<WebViewPageLoadEventArgs> PageLoadStarted;
        public event EventHandler<WebViewPageLoadEventArgs> PageLoading;
        public event EventHandler<WebViewPageLoadEventArgs> PageLoadFinished;
        public event EventHandler<WebViewPageLoadErrorEventArgs> PageLoadError;
        public event EventHandler<WebViewUrlChangedEventArgs> UrlChanged;
        public event EventHandler<WebViewConsoleMessageReceivedEventArgs> ConsoleMessageReceived;
        public event EventHandler<EventArgs> FrameRendered;

        public void LoadUrl(string url) { }
        public void GoBack() { }
        public bool CanGoBack() => false;
        public bool AddCustomHeader(string name, string value) => true;
        public bool RemoveCustomHeader(string name) => true;
        public void EvaluateJavaScript(string script) { }
        public void EvaluateJavaScript(string script, JavaScriptMessageHandler handler) { }
        public void AddJavaScriptMessageHandler(string objectName, JavaScriptMessageHandler handler) { }
        public void RegisterJavaScriptAlertCallback(JavaScriptAlertCallback callback) { }
        public void JavaScriptAlertReply() { }
        public void RegisterJavaScriptConfirmCallback(JavaScriptConfirmCallback callback) { }
        public void JavaScriptConfirmReply(bool confirmed) { }
        public void RegisterJavaScriptPromptCallback(JavaScriptPromptCallback callback) { }
        public void JavaScriptPromptReply(string result) { }
    }
}
