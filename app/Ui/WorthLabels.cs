namespace Oficina.Ui;

/// <summary>
/// The values written over the game: one small label beside each line the screen reader recognised. The window covers the game, lets every click
/// through and never takes the keyboard. It goes away on its own after a while, at a click or a turn of the wheel (the book scrolls under it), or with
/// Esc and the walking keys, which also close the list of the book (<see cref="Panel"/>).
/// </summary>
sealed class WorthLabels : Form
{
    const int WsExNoActivate = 0x08000000, WsExToolWindow = 0x80, WsExTransparent = 0x20, WsExLayered = 0x80000;
    static readonly TimeSpan Stay = TimeSpan.FromSeconds(30);
    static readonly Color See = Color.FromArgb(1, 2, 3);

    readonly System.Windows.Forms.Timer hide = new() { Interval = (int)Stay.TotalMilliseconds };
    readonly System.Windows.Forms.Timer follow = new() { Interval = 250 };
    List<ScreenWorth.Label> labels = [];

    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);

    // Any click, Esc or a walking key (W A S D) closes the labels. Two hooks only watch (each one always passes the input on to the game),
    // and they exist only while the labels are on screen.
    delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);
    [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, HookProc proc, IntPtr module, uint thread);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr wParam, IntPtr lParam);
    [System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] static extern IntPtr GetModuleHandle(string? name);
    IntPtr mouseHook, keyHook;
    HookProc? mouseProc, keyProc;
    // Esc and W A S D: the keys that leave the book or walk the character.
    static readonly HashSet<int> Closing = [0x1B, 0x57, 0x41, 0x53, 0x44];

    void Close() => BeginInvoke(new Action(() => { hide.Stop(); Hide(); }));

    /// <summary>The list of the Expedition book, watched by the same hooks.</summary>
    public readonly BookPanel Panel = new();

    protected override void OnVisibleChanged(EventArgs e)
    {
        base.OnVisibleChanged(e);
        Watch();
    }

    void Watch()
    {
        var on = Visible || Panel.Visible;
        if (on && mouseHook == IntPtr.Zero)
        {
            mouseProc = (code, wParam, lParam) =>
            {
                // left button, right button or wheel, outside the list (a low level mouse hook starts its data with the point)
                if (code >= 0 && ((int)wParam is 0x201 or 0x204 or 0x20A) && !(Panel.Visible && Panel.Bounds.Contains(System.Runtime.InteropServices.Marshal.ReadInt32(lParam), System.Runtime.InteropServices.Marshal.ReadInt32(lParam, 4)))) Close();
                return CallNextHookEx(mouseHook, code, wParam, lParam);
            };
            keyProc = (code, wParam, lParam) =>
            {
                // Ctrl or Alt held means a shortcut (Ctrl+D and the like), not walking.
                if (code >= 0 && ((int)wParam == 0x100) && Closing.Contains(System.Runtime.InteropServices.Marshal.ReadInt32(lParam))
                    && (GetAsyncKeyState(0x11) & 0x8000) == 0 && (GetAsyncKeyState(0x12) & 0x8000) == 0) { Close(); BeginInvoke(new Action(Panel.Dismiss)); }
                return CallNextHookEx(keyHook, code, wParam, lParam);
            };
            mouseHook = SetWindowsHookEx(14, mouseProc, GetModuleHandle(null), 0); // WH_MOUSE_LL
            keyHook = SetWindowsHookEx(13, keyProc, GetModuleHandle(null), 0);     // WH_KEYBOARD_LL
        }
        else if (!on) Unhook();
    }

    void Unhook()
    {
        if (mouseHook != IntPtr.Zero) { UnhookWindowsHookEx(mouseHook); mouseHook = IntPtr.Zero; }
        if (keyHook != IntPtr.Zero) { UnhookWindowsHookEx(keyHook); keyHook = IntPtr.Zero; }
    }

    protected override void Dispose(bool disposing)
    {
        Unhook();
        Panel.Dispose();
        base.Dispose(disposing);
    }
    float ink = 12;

    public WorthLabels()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = TransparencyKey = See;
        DoubleBuffered = true;
        hide.Tick += (_, _) => Hide();
        // Only over the game: the moment another window comes to the front, the labels go.
        follow.Tick += (_, _) => { if ((Visible || Panel.Visible) && !GameHotkey.GameInFront()) { hide.Stop(); Hide(); Panel.Hide(); } };
        Panel.VisibleChanged += (_, _) => { _ = Handle; Watch(); };
        follow.Start();
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get { var p = base.CreateParams; p.ExStyle |= WsExNoActivate | WsExToolWindow | WsExTransparent | WsExLayered; return p; }
    }

    public void ShowLabels(Rectangle area, List<ScreenWorth.Label> found)
    {
        labels = found;
        // One size for every label, from the height of the game window (about 1.15% of it: 16 px on a 1440p screen), so it follows the monitor.
        ink = Math.Clamp(area.Height * 0.0115f, 11f, 30f);
        Bounds = area;
        Show();
        Invalidate();
        hide.Stop();
        hide.Start();
    }

    int Coin => (int)Math.Round(ink * 1.45f);

    static StringFormat Plain()
    {
        var plain = (StringFormat)StringFormat.GenericTypographic.Clone();
        plain.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
        return plain;
    }

    float PieceWidth(Graphics g, Font font, string piece)
    {
        if (Coins.TryGetValue(piece, out var picture)) return picture == null ? 0 : Coin + 2;
        using var plain = Plain();
        return g.MeasureString(piece, font, int.MaxValue, plain).Width;
    }

    int PillWidth(Graphics g, Font font, string text) => (int)Math.Ceiling(Pieces(text).Sum(p => PieceWidth(g, font, p))) + 14;

    // The coin pictures of the game, the same ones the item price list shows.
    internal static readonly Dictionary<string, Image?> Coins = new()
    {
        ["{ex}"] = Load("CurrencyAddModToRare.png"),
        ["{div}"] = Load("CurrencyModValues.png"),
    };

    static Image? Load(string file)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "screen", "catalog", "icons", "Art", "2DItems", "Currency", file);
        try { return File.Exists(path) ? Image.FromFile(path) : null; } catch (Exception) { return null; }
    }

    /// <summary>The text cut at its coin tokens: pieces of words and the coin that follows each.</summary>
    internal static List<string> Pieces(string text) => System.Text.RegularExpressions.Regex.Split(text, @"(\{ex\}|\{div\})").Where(p => p.Length > 0).ToList();

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        var g = e.Graphics;
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
        using var font = new Font("Segoe UI Semibold", ink, FontStyle.Regular, GraphicsUnit.Pixel);
        var plain = StringFormat.GenericTypographic; plain.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
        var coin = Coin;
        var best = labels.Count > 1 ? labels.Where(l => l.Known).MaxBy(l => l.Worth) : null; // the row worth the most on this page
        foreach (var label in labels)
        {
            var isBest = best != null && label == best && best.Worth > 0;
            var box = new Rectangle(label.Box.X - Left, label.Box.Y - Top, label.Box.Width, label.Box.Height);
            var pieces = Pieces(label.Text);
            var width = PillWidth(g, font, label.Text);
            var high = Math.Max((int)Math.Ceiling(font.GetHeight(g)), coin);
            var pill = new Rectangle(box.Right + 12, box.Y + (box.Height - high) / 2 - 3, width, high + 6);
            if (pill.Right > ClientSize.Width) pill.X = Math.Max(0, ClientSize.Width - pill.Width);
            using var fill = new SolidBrush(Color.FromArgb(255, 20, 22, 27));
            using var edge = isBest ? new Pen(Color.FromArgb(255, 214, 64), 2) : new Pen(label.Known ? Color.FromArgb(104, 84, 56) : Color.FromArgb(90, 90, 90));
            g.FillRectangle(fill, pill);
            g.DrawRectangle(edge, pill);
            using var ink2 = new SolidBrush(label.Known ? Color.FromArgb(240, 222, 170) : Color.FromArgb(160, 160, 160));
            var x = pill.X + 7f;
            foreach (var piece in pieces)
            {
                if (Coins.TryGetValue(piece, out var picture)) { if (picture != null) { g.DrawImage(picture, x, pill.Y + (pill.Height - coin) / 2f, coin, coin); x += coin + 2; } continue; }
                g.DrawString(piece, font, ink2, x, pill.Y + (pill.Height - font.GetHeight(g)) / 2f, plain);
                x += g.MeasureString(piece, font, int.MaxValue, plain).Width;
            }
        }
    }
}
