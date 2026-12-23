using System.Drawing.Drawing2D;

namespace Oficina.Ui;

/// <summary>The list of every reward read from the Expedition book. It opens beside the book, can be dragged anywhere (the place is remembered)
/// and takes clicks but never the keyboard. Measures and colours are the ones of PoE Overlay 2's list of Runeshape Combinations.</summary>
sealed class BookPanel : Form
{
    const int WsExNoActivate = 0x08000000, WsExToolWindow = 0x80;
    const string NoFit = "Role um pouco para trás até duas recompensas se repetirem.";
    static readonly Color Back = Color.FromArgb(10, 10, 9), RowBack = Color.FromArgb(17, 17, 14), RowEdge = Color.FromArgb(35, 34, 29),
        HeadBack = Color.FromArgb(49, 48, 42), HeadEdge = Color.FromArgb(22, 21, 18), Ink = Color.FromArgb(230, 230, 223), Soft = Color.FromArgb(203, 201, 191),
        Faint = Color.FromArgb(159, 157, 138), Good = Color.FromArgb(47, 208, 59), Bad = Color.FromArgb(232, 13, 13), Gold = Color.FromArgb(118, 109, 78),
        GoldInk = Color.FromArgb(255, 227, 199);

    public event Action? Dismissed;
    public event Action? ScanRequested;
    IReadOnlyList<BookList.Row> rows = [];
    bool byPrice, unfit, busy, over;
    float scale = 1;
    int first;
    Rectangle closeBox, sortBox, scanBox, game;
    Point? grab; // where the pointer holds the window while it is dragged
    Point from;

    /// <summary>Keeps the place the user dragged the list to, as a distance from the game's corner. Null: nothing is remembered.</summary>
    public string? PositionFile;

    /// <summary>The shortcut the button names.</summary>
    public string ScanKey { set { scanKey = value; Invalidate(); } }
    string scanKey = "Ctrl+Shift+F";

    public BookPanel()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Back;
        Opacity = 0.95;
        DoubleBuffered = true;
    }

    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams
    {
        get { var p = base.CreateParams; p.ExStyle |= WsExNoActivate | WsExToolWindow; return p; }
    }

    int S(float measure) => (int)Math.Round(measure * scale);
    // From the top: padding, title, gap, the table's header and rows of 32, the warning when there is one, gap, the button, padding.
    int Outside => S(12 + 24 + 8 + 32 + (unfit ? 8 + 19 : 0) + 8 + 30 + 12);
    int Fitting => Math.Max(1, (Height - Outside) / S(32));

    /// <summary>While the screen is being read the button says so and does nothing.</summary>
    public bool Busy { set { busy = value; Invalidate(); } }

    /// <param name="book">Where the rewards are on the screen.</param>
    /// <param name="clear">The first column free of the book.</param>
    public void ShowList(Rectangle gameArea, Rectangle book, int clear, IReadOnlyList<BookList.Row> list, bool didNotFit)
    {
        game = gameArea;
        rows = list;
        unfit = didNotFit;
        scale = Math.Clamp(Math.Max(DeviceDpi / 96f, game.Height / 1440f), 1f, 2.5f); // as PoE Overlay 2: the size Windows uses
        var width = S(424);
        var height = Math.Min(Outside + S(32) * rows.Count, (int)(game.Height * 0.85));
        // On screen it stays where it is; else where the user last left it; else right beside the book, level with its first reward.
        var at = Visible ? Location : Saved() ?? new Point(clear + S(12), book.Top - S(12 + 24 + 8 + 32));
        at.X = Math.Clamp(at.X, game.Left, Math.Max(game.Left, game.Right - width));
        at.Y = Math.Clamp(at.Y, game.Top, Math.Max(game.Top, game.Bottom - height));
        Bounds = new Rectangle(at, new Size(width, height));
        first = Math.Clamp(first, 0, Math.Max(0, rows.Count - Fitting));
        Show();
        Invalidate();
    }

    public void Dismiss()
    {
        if (!Visible) return;
        Hide();
        first = 0;
        Dismissed?.Invoke();
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        if (closeBox.Contains(e.Location)) { Dismiss(); return; }
        if (scanBox.Contains(e.Location)) { if (!busy) ScanRequested?.Invoke(); return; }
        if (sortBox.Contains(e.Location)) { byPrice = !byPrice; first = 0; Invalidate(); return; }
        grab = e.Location;
        from = Location;
        Capture = true;
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        if (grab is not { } held)
        {
            var onScan = scanBox.Contains(e.Location);
            Cursor = onScan || closeBox.Contains(e.Location) || sortBox.Contains(e.Location) ? Cursors.Hand : Cursors.SizeAll;
            if (onScan != over) { over = onScan; Invalidate(); }
            return;
        }
        var pointer = PointToScreen(e.Location);
        Location = new Point(pointer.X - held.X, pointer.Y - held.Y);
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        if (grab == null) return;
        grab = null;
        Capture = false;
        if (Location != from) Save();
    }

    Point? Saved()
    {
        try
        {
            if (PositionFile != null && File.Exists(PositionFile) && File.ReadAllText(PositionFile).Split(' ') is [var x, var y]
                && int.TryParse(x, out var dx) && int.TryParse(y, out var dy)) return new Point(game.Left + dx, game.Top + dy);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return null;
    }

    void Save()
    {
        if (PositionFile == null) return;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(PositionFile)!);
            File.WriteAllText(PositionFile, $"{Left - game.Left} {Top - game.Top}");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    protected override void OnMouseWheel(MouseEventArgs e)
    {
        first = Math.Clamp(first - Math.Sign(e.Delta) * 3, 0, Math.Max(0, rows.Count - Fitting));
        Invalidate();
    }

    protected override void OnMouseLeave(EventArgs e)
    {
        if (over) { over = false; Invalidate(); }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        using var font = new Font("Segoe UI", 12 * scale, FontStyle.Regular, GraphicsUnit.Pixel);
        using var strong = new Font("Segoe UI Semibold", 12 * scale, FontStyle.Regular, GraphicsUnit.Pixel);
        using var action = new Font("Segoe UI", 14 * scale, FontStyle.Regular, GraphicsUnit.Pixel);

        void Text(string text, Font f, Color color, Rectangle box, TextFormatFlags align = TextFormatFlags.Left) =>
            TextRenderer.DrawText(g, text, f, box, color, align | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix);
        void Fill(Color color, Rectangle box) { using var brush = new SolidBrush(color); g.FillRectangle(brush, box); }

        var pad = S(12);
        var wide = Width - pad * 2;
        Text($"Formas Rúnicas · {rows.Count}", strong, Ink, new Rectangle(pad, pad, wide - S(24), S(24)));
        closeBox = new Rectangle(Width - pad - S(24), pad, S(24), S(24));
        Text("✕", action, Faint, closeBox, TextFormatFlags.HorizontalCenter);

        int number = S(38), price = S(132), tall = S(32);
        var reward = wide - number - price;
        var y = pad + S(24 + 8);
        Fill(HeadBack, new Rectangle(pad, y, wide, tall));
        Fill(HeadEdge, new Rectangle(pad, y + tall - 1, wide, 1));
        Text("#", strong, Soft, new Rectangle(pad, y, number, tall), TextFormatFlags.HorizontalCenter);
        Text("Combinações rúnicas", strong, Soft, new Rectangle(pad + number, y, reward, tall));
        sortBox = new Rectangle(pad + number + reward, y, price, tall);
        Text(byPrice ? "Preço ↓" : "Preço", strong, byPrice ? Ink : Soft, new Rectangle(sortBox.X, y, price - S(8), tall), TextFormatFlags.Right);
        y += tall;

        var top = rows.Where(r => r.Price != null).Select(r => r.Worth).DefaultIfEmpty(0).Max();
        var numbered = rows.Select((row, i) => (row, place: i + 1));
        if (byPrice) numbered = numbered.OrderByDescending(r => r.row.Worth);
        var shown = numbered.Skip(first).Take(Fitting).ToList();
        foreach (var (row, place) in shown)
        {
            Fill(RowBack, new Rectangle(pad, y, wide, tall));
            Fill(RowEdge, new Rectangle(pad, y + tall - 1, wide, 1));
            Text(place.ToString(), font, Soft, new Rectangle(pad, y, number, tall), TextFormatFlags.HorizontalCenter);
            Text(row.Quantity > 0 ? $"{row.Quantity}×{row.Name}" : row.Name, font, row.Price != null ? Soft : Faint, new Rectangle(pad + number, y, reward - S(6), tall));
            var color = row.Price == null ? Faint : top > 0 && row.Worth == top ? Good : Ink;
            Price(g, row.Price ?? "—", strong, color, new Rectangle(sortBox.X, y, price - S(8), tall), Text);
            y += tall;
        }
        if (shown.Count < rows.Count) // where the visible part is in the whole list
        {
            var track = shown.Count * tall;
            Fill(Gold, new Rectangle(Width - pad + S(4), y - track + track * first / rows.Count, S(3), track * shown.Count / rows.Count));
        }

        if (unfit) Text(NoFit, font, Bad, new Rectangle(pad, y + S(8), wide, S(19)), TextFormatFlags.HorizontalCenter);
        scanBox = new Rectangle(pad, Height - pad - S(30), wide, S(30));
        using (var round = Rounded(scanBox, S(4)))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (over && !busy) { using var wash = new SolidBrush(Color.FromArgb(50, Gold)); g.FillPath(wash, round); }
            using var line = new Pen(Gold);
            g.DrawPath(line, round);
        }
        Text(busy ? "Lendo…" : $"Ler mais ({scanKey})", action, busy ? Faint : GoldInk, scanBox, TextFormatFlags.HorizontalCenter);
    }

    /// <summary>Right aligned, the amount before its coin ("24,7 ◆"), as PoE Overlay 2 writes it.</summary>
    void Price(Graphics g, string price, Font font, Color color, Rectangle box, Action<string, Font, Color, Rectangle, TextFormatFlags> text)
    {
        var pieces = WorthLabels.Pieces(System.Text.RegularExpressions.Regex.Replace(price, @"(\{ex\}|\{div\}) ((?:< )?[\d.,]+)", "$2 $1"));
        var coin = S(16);
        int Wide(string piece) => WorthLabels.Coins.TryGetValue(piece, out var picture) ? (picture == null ? 0 : coin)
            : TextRenderer.MeasureText(g, piece, font, Size.Empty, TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix).Width;
        var x = box.Right - pieces.Sum(Wide);
        foreach (var piece in pieces)
        {
            var width = Wide(piece);
            if (WorthLabels.Coins.TryGetValue(piece, out var picture)) { if (picture != null) g.DrawImage(picture, x, box.Y + (box.Height - coin) / 2, coin, coin); }
            else text(piece, font, color, new Rectangle(x, box.Y, width + 1, box.Height), TextFormatFlags.Left);
            x += width;
        }
    }

    static GraphicsPath Rounded(Rectangle box, int corner)
    {
        var path = new GraphicsPath();
        var d = corner * 2;
        path.AddArc(box.X, box.Y, d, d, 180, 90);
        path.AddArc(box.Right - d - 1, box.Y, d, d, 270, 90);
        path.AddArc(box.Right - d - 1, box.Bottom - d - 1, d, d, 0, 90);
        path.AddArc(box.X, box.Bottom - d - 1, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }
}
