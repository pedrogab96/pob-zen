namespace Oficina.Ui;

/// <summary>
/// The small card that appears over the game next to the mouse when an item is looked at (Ctrl+D): item name, effect on the build and price.
/// It never takes the keyboard from the game, and goes away on its own after a while or with a click on it.
/// </summary>
sealed class ItemOverlay : Form
{
    const int WsExNoActivate = 0x08000000, WsExToolWindow = 0x80;
    static readonly TimeSpan Stay = TimeSpan.FromSeconds(20);

    readonly Label title = new() { AutoSize = true, MaximumSize = new Size(360, 0), ForeColor = Color.FromArgb(222, 202, 158), Font = new Font("Segoe UI Semibold", 11f), Padding = new Padding(0, 0, 0, 6) };
    readonly Label body = new() { AutoSize = true, MaximumSize = new Size(360, 0), ForeColor = Color.FromArgb(230, 226, 214), Font = new Font("Segoe UI", 10f) };
    readonly System.Windows.Forms.Timer hide = new() { Interval = (int)Stay.TotalMilliseconds };

    public ItemOverlay()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(20, 22, 27);
        Padding = new Padding(12);
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        var stack = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, AutoSize = true, WrapContents = false };
        stack.Controls.Add(title);
        stack.Controls.Add(body);
        Controls.Add(stack);
        foreach (var part in new Control[] { this, stack, title, body }) part.Click += (_, _) => Hide();
        hide.Tick += (_, _) => Hide();
        Paint += (_, e) => e.Graphics.DrawRectangle(new Pen(Color.FromArgb(104, 84, 56)), 0, 0, Width - 1, Height - 1);
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get { var p = base.CreateParams; p.ExStyle |= WsExNoActivate | WsExToolWindow; return p; }
    }

    /// <summary>Shows or updates the card. It opens beside the mouse and stays where it opened while it is updated.</summary>
    public void ShowItem(string heading, IEnumerable<string> lines)
    {
        title.Text = heading;
        body.Text = string.Join(Environment.NewLine, lines);
        if (!Visible)
        {
            var at = Cursor.Position;
            var area = Screen.FromPoint(at).WorkingArea;
            Location = new Point(Math.Min(at.X + 24, area.Right - 400), Math.Min(at.Y + 16, area.Bottom - 220));
            Show();
        }
        hide.Stop();
        hide.Start();
    }
}
