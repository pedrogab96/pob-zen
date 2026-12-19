using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.WinForms;

namespace Oficina.Ui;

/// <summary>
/// The price window that opens over the game (Ctrl+D): the item's affixes to pick, the values to ask, and the 20 cheapest listings of the trade site.
/// It is a borderless window on top of everything, with its own small page. Unlike the card, it takes the keyboard, because the values are typed in it.
/// The search itself is done by the same code as the app's window (TradePrice); this form only shows the page and moves it.
/// </summary>
sealed class TradeOverlay : Form
{
    const int WmNcLButtonDown = 0xA1, HtCaption = 2, Width0 = 500;

    static readonly Color See = Color.FromArgb(1, 2, 3); // the new window has no backing: this color of the form is see-through
    readonly WebView2 view = new() { Dock = DockStyle.Fill };
    readonly WebScreen screen;
    readonly MessageRouter router = new();
    readonly bool classic;
    string? waiting;
    bool ready;

    public TradeOverlay(Action<JsonNode> search, bool classic = false)
    {
        this.classic = classic;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        if (classic)
        {
            BackColor = Color.FromArgb(20, 22, 27);
            view.DefaultBackgroundColor = BackColor;
            Padding = new Padding(1);
            Paint += (_, e) => e.Graphics.DrawRectangle(new Pen(Color.FromArgb(104, 84, 56)), 0, 0, Width - 1, Height - 1);
        }
        else
        {
            BackColor = TransparencyKey = See;
            view.DefaultBackgroundColor = Color.Transparent;
        }
        Controls.Add(view);
        screen = classic ? new WebScreen(view, "trade-overlay.html") : new WebScreen(view, "app/trade-overlay.html"); // the old page stays one option away
        screen.MessageReceived += router.Route;
        router.On("overlayReady", _ => BeginInvoke(new Action(() => { ready = true; if (waiting != null) screen.PostJson(waiting); waiting = null; })));
        router.On("tradeSearch", search);
        router.On("overlayClose", _ => BeginInvoke(new Action(Hide)));
        router.On("overlayDrag", _ => BeginInvoke(new Action(() => { ReleaseCapture(); SendMessage(Handle, WmNcLButtonDown, HtCaption, 0); })));
    }

    /// <summary>Loads the page in the background so the first Ctrl+D does not wait for it.</summary>
    public async Task StartAsync(string dataFolder, string screenFolder)
    {
        _ = Handle;
        await screen.StartAsync(dataFolder, screenFolder);
    }

    /// <summary>Shows the item (an engine item with the lines of its effect on the build) and brings the window to the front.</summary>
    public void ShowItem(JsonNode item, IEnumerable<string> effect)
    {
        var json = new JsonObject { ["type"] = "tradeItem", ["item"] = item.DeepClone(), ["effect"] = new JsonArray(effect.Select(x => (JsonNode?)x).ToArray()) }.ToJsonString();
        if (ready) screen.PostJson(json); else waiting = json;
        if (!Visible)
        {
            var area = Screen.FromPoint(Cursor.Position).WorkingArea;
            var width = classic ? Width0 : (int)Math.Round(576 * DeviceDpi / 96.0); // the new window is 552px wide plus the frame and the scroll bar
            Size = new Size(width, Math.Min(area.Height - 40, (int)Math.Round(1160 * DeviceDpi / 96.0)));
            Location = new Point(Math.Max(area.Left, area.Left + area.Width / 2 - width - 20), area.Top + 20);
            Show();
        }
        Activate();
    }

    /// <summary>Hands the page an answer of the trade search.</summary>
    public void Post(JsonObject message)
    {
        if (!ready || IsDisposed) return;
        var json = message.ToJsonString();
        BeginInvoke(new Action(() => screen.PostJson(json)));
    }


    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);
}
