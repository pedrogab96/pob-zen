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

    readonly WebView2 view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(20, 22, 27) };
    readonly WebScreen screen;
    readonly MessageRouter router = new();
    string? waiting;
    bool ready;

    public TradeOverlay(Action<JsonNode> search)
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(20, 22, 27);
        Padding = new Padding(1);
        Paint += (_, e) => e.Graphics.DrawRectangle(new Pen(Color.FromArgb(104, 84, 56)), 0, 0, Width - 1, Height - 1);
        Controls.Add(view);
        screen = new WebScreen(view, "trade-overlay.html");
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
            Size = new Size(Width0, Math.Min(area.Height - 40, 920));
            Location = new Point(Math.Max(area.Left, area.Left + area.Width / 2 - Width0 - 20), area.Top + 20);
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
