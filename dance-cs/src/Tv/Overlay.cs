// The app's own screens, drawn with NUI above the WebView: start screen, toast, room number, menu,
// and the "site did not open" screen. Plain views and labels only (no NUI focus, so no blue frame).
using System;
using System.Collections.Generic;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;

namespace TvDance
{
    public sealed class MenuItem
    {
        public string Text;
        public Action Do;
        public bool Header;
        public bool Enabled = true;
    }

    public sealed class Overlay
    {
        static readonly Color Bg = new Color(0.05f, 0.04f, 0.08f, 1f);
        static readonly Color Panel = new Color(0.05f, 0.04f, 0.08f, 0.93f);
        static readonly Color Pink = new Color(1f, 0.31f, 0.64f, 1f);
        static readonly Color Amber = new Color(1f, 0.70f, 0.25f, 1f);
        static readonly Color Grey = new Color(0.73f, 0.70f, 0.79f, 1f);
        static readonly Color Dim = new Color(0.45f, 0.42f, 0.52f, 1f);

        readonly Window win;
        readonly float W, H, k;

        View splash, splashFill;
        TextLabel splashTitle, splashSub, splashHint, splashNote;
        View toast; TextLabel toastText; long toastUntil;
        View room; TextLabel roomTitle, roomCode, roomHint; long roomUntil;
        View menu; readonly List<View> menuRows = new List<View>(); List<MenuItem> items; int sel;
        View error; TextLabel errTitle, errBody, errDetails; readonly List<TextLabel> errButtons = new List<TextLabel>(); int errSel;

        public bool SplashUp { get; private set; }
        public bool MenuUp { get; private set; }
        public bool ErrorUp { get; private set; }
        public bool RoomUp => room != null && roomUntil > 0;

        public Overlay(Window win, float w, float h)
        {
            this.win = win; W = w; H = h; k = w / 1920f;
        }

        float S(float v) => v * k;

        TextLabel Label(View parent, string text, float px, Color c, float x, float y, float w, float h,
                        HorizontalAlignment ha = HorizontalAlignment.Begin, bool multi = false)
        {
            var l = new TextLabel(text ?? "")
            {
                TextColor = c, PixelSize = S(px), MultiLine = multi,
                Position = new Position(S(x), S(y)), Size = new Size(S(w), S(h)),
                HorizontalAlignment = ha, VerticalAlignment = multi ? VerticalAlignment.Top : VerticalAlignment.Center,
            };
            parent.Add(l);
            return l;
        }

        View Box(View parent, Color c, float x, float y, float w, float h)
        {
            var v = new View { BackgroundColor = c, Position = new Position(S(x), S(y)), Size = new Size(S(w), S(h)) };
            if (parent != null) parent.Add(v); else win.Add(v);
            return v;
        }

        // ------------------------------------------------------------ start screen
        public void ShowSplash()
        {
            if (splash == null)
            {
                splash = Box(null, Bg, 0, 0, 1920, 1080);
                Box(splash, Pink, 860, 300, 40, 90);
                Box(splash, Amber, 920, 260, 40, 130);
                Box(splash, new Color(0.22f, 0.88f, 0.78f, 1f), 980, 230, 40, 160);
                Box(splash, new Color(0.56f, 0.48f, 1f, 1f), 1040, 280, 40, 110);
                splashTitle = Label(splash, "", 92, Color.White, 0, 420, 1920, 120, HorizontalAlignment.Center);
                splashSub = Label(splash, "", 34, Grey, 0, 560, 1920, 60, HorizontalAlignment.Center);
                Box(splash, new Color(1f, 1f, 1f, 0.12f), 660, 660, 600, 8);
                splashFill = Box(splash, Pink, 660, 660, 6, 8);
                splashHint = Label(splash, "", 26, Grey, 0, 900, 1920, 44, HorizontalAlignment.Center);
                splashNote = Label(splash, "", 22, Dim, 0, 960, 1920, 40, HorizontalAlignment.Center);
            }
            splashTitle.Text = Strings.Get("app");
            splashSub.Text = Strings.Get("opening");
            splashHint.Text = Strings.Get("splashHint");
            splashNote.Text = Strings.Get("unofficial");
            SetProgress(0);
            splash.Show();
            splash.RaiseToTop();
            SplashUp = true;
            KeepOrder();
        }

        public void SetProgress(float p)
        {
            if (splashFill == null) return;
            p = Math.Max(0.01f, Math.Min(1f, p));
            splashFill.Size = new Size(S(600 * p), S(8));
        }

        public void SplashSlow() { if (splashSub != null) splashSub.Text = Strings.Get("slow"); }

        public void HideSplash()
        {
            if (splash != null) splash.Hide();
            SplashUp = false;
        }

        // ------------------------------------------------------------ toast
        public void Toast(string text, int ms, long now)
        {
            if (toast == null)
            {
                toast = Box(null, Panel, 360, 900, 1200, 100);
                Box(toast, Pink, 0, 0, 8, 100);
                toastText = Label(toast, "", 32, Color.White, 40, 0, 1130, 100, HorizontalAlignment.Center);
            }
            toastText.Text = text ?? "";
            toast.Show();
            toast.RaiseToTop();
            toastUntil = now + ms;
            KeepOrder();
        }

        // ------------------------------------------------------------ room number
        public void ShowRoom(string code, int ms, long now)
        {
            if (room == null)
            {
                room = Box(null, Panel, 510, 36, 900, 230);
                Box(room, Amber, 0, 0, 900, 6);
                roomTitle = Label(room, "", 30, Amber, 0, 18, 900, 44, HorizontalAlignment.Center);
                roomCode = Label(room, "", 100, Color.White, 0, 56, 900, 120, HorizontalAlignment.Center);
                roomHint = Label(room, "", 26, Grey, 20, 176, 860, 44, HorizontalAlignment.Center);
            }
            roomTitle.Text = Strings.Get("room");
            if (string.IsNullOrEmpty(code))
            {
                roomCode.Text = "—";
                roomHint.Text = Strings.Get("roomNone");
            }
            else
            {
                roomCode.Text = Strings.Spaced(code);
                roomHint.Text = Strings.Get("roomHint");
            }
            room.Show();
            room.RaiseToTop();
            roomUntil = now + ms;
            KeepOrder();
        }

        public void HideRoom() { if (room != null) room.Hide(); roomUntil = 0; }

        // ------------------------------------------------------------ menu
        public void ShowMenu(List<MenuItem> list, int keepSel, string hint)
        {
            if (menu != null) { win.Remove(menu); menu.Dispose(); }
            menuRows.Clear();
            items = list;
            menu = Box(null, Panel, 1920 - 760, 0, 760, 1080);
            Box(menu, Pink, 0, 0, 6, 1080);
            Label(menu, Strings.Get("app") + " · " + Strings.Get("menu"), 40, Pink, 60, 50, 660, 70);
            float y = 150;
            for (int i = 0; i < list.Count; i++)
            {
                var it = list[i];
                var row = Box(menu, new Color(0, 0, 0, 0), 40, y, 680, it.Header ? 56 : 64);
                Label(row, it.Text, it.Header ? 24 : 32, it.Header ? Amber : (it.Enabled ? Color.White : Dim), 24, 0, 640, it.Header ? 56 : 64);
                menuRows.Add(row);
                y += it.Header ? 60 : 68;
            }
            Label(menu, hint, 22, Grey, 60, 1000, 660, 50, HorizontalAlignment.Begin, true);
            sel = Math.Max(0, Math.Min(keepSel, list.Count - 1));
            if (!Selectable(sel)) MoveMenu(1);
            Highlight();
            MenuUp = true;
            KeepOrder();
        }

        bool Selectable(int i) => i >= 0 && i < items.Count && !items[i].Header && items[i].Enabled;

        public void MoveMenu(int d)
        {
            if (items == null || items.Count == 0) return;
            int i = sel;
            for (int n = 0; n < items.Count; n++)
            {
                i = (i + d + items.Count) % items.Count;
                if (Selectable(i)) { sel = i; break; }
            }
            Highlight();
        }

        void Highlight()
        {
            for (int i = 0; i < menuRows.Count; i++)
                menuRows[i].BackgroundColor = i == sel ? new Color(1f, 0.31f, 0.64f, 0.85f) : new Color(0, 0, 0, 0);
        }

        public int MenuSel => sel;
        public MenuItem Selected => items != null && sel >= 0 && sel < items.Count ? items[sel] : null;

        public void HideMenu()
        {
            if (menu != null) { win.Remove(menu); menu.Dispose(); menu = null; }
            menuRows.Clear();
            MenuUp = false;
        }

        // ------------------------------------------------------------ "did not open"
        public void ShowError(string title, string body, string details)
        {
            if (error == null)
            {
                error = Box(null, Bg, 0, 0, 1920, 1080);
                Box(error, Pink, 160, 250, 12, 380);
                errTitle = Label(error, "", 64, Color.White, 210, 240, 1500, 100);
                errBody = Label(error, "", 34, Grey, 210, 370, 1500, 180, HorizontalAlignment.Begin, true);
                errDetails = Label(error, "", 24, Dim, 210, 560, 1500, 70, HorizontalAlignment.Begin, true);
                for (int i = 0; i < 3; i++)
                    errButtons.Add(Label(error, "", 34, Color.White, 210 + i * 400, 720, 360, 90, HorizontalAlignment.Center));
            }
            errTitle.Text = title;
            errBody.Text = body;
            errDetails.Text = details ?? "";
            errButtons[0].Text = Strings.Get("e.retry");
            errButtons[1].Text = Strings.Get("e.lang");
            errButtons[2].Text = Strings.Get("e.exit");
            if (!ErrorUp) errSel = 0;
            ErrorHighlight();
            error.Show();
            error.RaiseToTop();
            ErrorUp = true;
            KeepOrder();
        }

        public void MoveError(int d) { errSel = (errSel + d + 3) % 3; ErrorHighlight(); }
        public int ErrorSel => errSel;

        void ErrorHighlight()
        {
            for (int i = 0; i < errButtons.Count; i++)
            {
                errButtons[i].BackgroundColor = i == errSel ? Pink : new Color(1f, 1f, 1f, 0.08f);
            }
        }

        public void HideError() { if (error != null) error.Hide(); ErrorUp = false; }

        // ------------------------------------------------------------ common
        /// <summary>Menu and error screen above the room number and toast, which are above the splash.</summary>
        void KeepOrder()
        {
            if (room != null && roomUntil > 0) room.RaiseToTop();
            if (error != null && ErrorUp) error.RaiseToTop();
            if (menu != null && MenuUp) menu.RaiseToTop();
            if (toast != null && toastUntil > 0) toast.RaiseToTop();
        }

        public void Tick(long now)
        {
            if (toast != null && toastUntil > 0 && now > toastUntil) { toast.Hide(); toastUntil = 0; }
            if (room != null && roomUntil > 0 && now > roomUntil) { room.Hide(); roomUntil = 0; }
        }
    }
}
