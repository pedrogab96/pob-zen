using System.Drawing.Imaging;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;

namespace Oficina.Ui;

/// <summary>
/// Reads the game's screen (Windows' own text recognition, Portuguese and English) and finds the lines that name a priced item, such as the
/// rewards of the Expedition book of rune shapes ("1 Runa da Visão Maior") or the items of the Ritual. Each one gets its market value from poe.ninja.
/// Names are matched through the English name, so the game can be in either language. The screen is only looked at when asked (Ctrl+Shift+F).
/// </summary>
sealed class ScreenWorth(string catalogFile)
{
    const string Overview = "https://poe.ninja/poe2/api/economy/exchange/current/overview?type=";
    static readonly string[] Types = ["Currency", "Fragments", "Abyss", "UncutGems", "Essences", "SoulCores", "Idols", "Delirium", "Breach", "Ultimatum", "Runes", "Expedition", "Ritual", "Verisium"];
    static readonly TimeSpan Keep = TimeSpan.FromMinutes(10);

    public record Label(Rectangle Box, string Text, bool Known, double Worth = 0);
    /// <summary>Rows: the lines of the Expedition book, top to bottom, priced or not; empty when the screen shows no book. Column: where those lines are.</summary>
    public record Reading(Rectangle Area, List<Label> Labels, string? Problem, List<BookList.Row>? Rows = null, Rectangle Column = default);

    readonly HttpClient http = Client();
    Table? table;
    DateTime tableAt;
    Dictionary<string, string>? names; // normalised Portuguese name -> English name
    readonly Dictionary<string, string> written = []; // English name -> Portuguese name as the game writes it

    static HttpClient Client()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("OficinaDeBuilds/1.0");
        return client;
    }

    sealed record Table(Dictionary<string, double> Divine, double ExaltedPerDivine, double ChaosPerDivine);

    /// <summary><paramref name="ignore"/> is a part of the desktop to leave out: our own list, which stays on screen while it reads.</summary>
    public async Task<Reading> ReadAsync(Rectangle ignore = default)
    {
        var game = GameWindow();
        if (game == null) return new(Rectangle.Empty, [], "Deixe o Path of Exile 2 na frente e aperte de novo.");
        Bitmap shot;
        try { shot = new Bitmap(game.Value.Width, game.Value.Height); using var g = Graphics.FromImage(shot); g.CopyFromScreen(game.Value.Location, Point.Empty, game.Value.Size); }
        catch (Exception e) when (e is ExternalException or InvalidOperationException) { return new(game.Value, [], "Não consegui capturar a tela do jogo. Use o modo em janela ou janela sem borda."); }
        using (shot)
        {
            if (!ignore.IsEmpty) { using var g = Graphics.FromImage(shot); g.FillRectangle(Brushes.Black, new Rectangle(ignore.X - game.Value.X, ignore.Y - game.Value.Y, ignore.Width, ignore.Height)); }
            return await ReadAsync(shot, game.Value);
        }
    }

    /// <summary>Looks for priced items in a picture of the game's screen; <paramref name="area"/> is where that picture sits on the desktop.</summary>
    public async Task<Reading> ReadAsync(Bitmap shot, Rectangle area)
    {
        var priced = await TableAsync();
        if (priced == null) return new(area, [], "Sem cotação do poe.ninja agora. Tente de novo em instantes.");
        var lines = await RecognizeAsync(shot);
        if (lines == null) return new(area, [], "O Windows não tem o reconhecimento de texto em português ou inglês instalado.");
        var placed = lines.Select(l => (l.text, box: new Rectangle(l.box.X + area.X, l.box.Y + area.Y, l.box.Width, l.box.Height))).ToList();
        var labels = Match(placed, priced);
        var (rows, column) = Book(placed, area, priced);
        var lined = rows.Count == 0 ? [] : placed.Where(l => Math.Abs(l.box.Right - column) <= Close(area) * 2).Select(l => l.box).ToList();
        return new(area, labels, null, rows, lined.Count == 0 ? default : lined.Aggregate(Rectangle.Union));
    }

    // ---- the screen and its text

    static Rectangle? GameWindow()
    {
        var window = GetForegroundWindow();
        GetWindowThreadProcessId(window, out var pid);
        try { if (!System.Diagnostics.Process.GetProcessById((int)pid).ProcessName.StartsWith("PathOfExile", StringComparison.OrdinalIgnoreCase)) return null; }
        catch (ArgumentException) { return null; }
        if (!GetClientRect(window, out var size)) return null;
        var origin = new Point(0, 0);
        if (!ClientToScreen(window, ref origin)) return null;
        return new Rectangle(origin, new Size(size.Right, size.Bottom));
    }

    /// <summary>Every line of text with its box, from the Portuguese and English recognisers (the same line found twice is kept once). Null when neither is installed.</summary>
    static async Task<List<(string text, Rectangle box)>?> RecognizeAsync(Bitmap shot)
    {
        using var memory = new MemoryStream();
        shot.Save(memory, ImageFormat.Png);
        var found = new List<(string text, Rectangle box)>();
        var any = false;
        foreach (var tag in new[] { "pt-BR", "en-US" })
        {
            var engine = OcrEngine.TryCreateFromLanguage(new Windows.Globalization.Language(tag));
            if (engine == null) continue;
            any = true;
            memory.Position = 0;
            var decoder = await BitmapDecoder.CreateAsync(memory.AsRandomAccessStream());
            using var bitmap = await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied);
            var result = await engine.RecognizeAsync(bitmap);
            foreach (var line in result.Lines)
            {
                var words = line.Words.Select(w => w.BoundingRect).ToList();
                if (words.Count == 0) continue;
                var x = words.Min(r => r.X); var y = words.Min(r => r.Y);
                var box = new Rectangle((int)x, (int)y, (int)(words.Max(r => r.X + r.Width) - x), (int)(words.Max(r => r.Y + r.Height) - y));
                if (!found.Any(f => f.box.IntersectsWith(box) && Math.Abs(f.box.Y - box.Y) < box.Height / 2)) found.Add((line.Text, box));
            }
        }
        return any ? found : null;
    }

    // ---- names and values

    static string Norm(string text)
    {
        var plain = new StringBuilder();
        foreach (var c in text.Normalize(NormalizationForm.FormD))
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) plain.Append(char.ToLowerInvariant(c));
        return Regex.Replace(plain.ToString(), @"[^a-z0-9]+", " ").Trim();
    }

    List<Label> Match(IEnumerable<(string text, Rectangle box)> lines, Table priced)
    {
        names ??= LoadNames();
        var byName = ByName(priced);
        var everything = names; // known items, priced or not, to say "sem preço" for a reward that poe.ninja does not list
        var labels = new List<Label>();
        foreach (var (raw, box) in lines)
        {
            var (quantity, text, counted) = Split(raw);
            if (text.Length < 5) continue;
            var english = Find(text, byName);
            if (english != null) { labels.Add(new(box, Say(priced, english, quantity), true, priced.Divine[english] * Math.Max(1, quantity))); continue; }
            if (counted && everything.ContainsKey(text)) labels.Add(new(box, "sem preço", false));
        }
        return labels;
    }

    Dictionary<string, string> ByName(Table priced)
    {
        var byName = new Dictionary<string, string>(); // normalised name (any language) -> English name
        foreach (var en in priced.Divine.Keys) byName[Norm(en)] = en;
        foreach (var (pt, en) in names ??= LoadNames()) if (priced.Divine.ContainsKey(en)) byName[pt] = en;
        return byName;
    }

    /// <summary>"3 Orbe do Caos" is how many and what. The pictures of the runes, at the left, are sometimes read as letters before the number.</summary>
    static (int quantity, string text, bool counted) Split(string raw)
    {
        var text = Norm(raw);
        var lead = Regex.Match(text, @"^(?:\D{0,12}?\s)?(\d{1,3})\s+([a-z].{2,})$");
        return lead.Success ? (int.Parse(lead.Groups[1].Value), lead.Groups[2].Value, true) : (1, text, false);
    }

    /// <summary>
    /// The book writes its rewards in one column, aligned at the right, on the left half of the screen. The column is where at least two priced names end
    /// at the same place; the leftmost one, so that another program's price list on the right is not taken for the book.
    /// </summary>
    (List<BookList.Row> rows, int column) Book(List<(string text, Rectangle box)> lines, Rectangle area, Table priced)
    {
        var byName = ByName(priced);
        var close = Close(area);
        var named = lines.Where(l => Split(l.text) is var s && s.text.Length >= 5 && Find(s.text, byName) != null).Select(l => l.box.Right).ToList();
        var column = named.Where(r => r < area.X + area.Width * 0.55 && named.Count(o => Math.Abs(o - r) <= close) >= 2).DefaultIfEmpty(-1).Min();
        if (column < 0) return ([], column);
        var rows = new List<BookList.Row>();
        foreach (var (raw, box) in lines.Where(l => Math.Abs(l.box.Right - column) <= close * 2).OrderBy(l => l.box.Y))
        {
            var (quantity, text, counted) = Split(raw);
            if (text.Length < 5) continue;
            var english = Find(text, byName);
            if (english == null)
            {
                var from = Regex.Match(raw, @"\d");
                var shown = counted && from.Success ? raw[from.Index..].TrimStart("0123456789× ".ToCharArray()) : raw.Trim();
                rows.Add(new($"{(counted ? quantity : 0)}|{text}", counted ? quantity : 0, shown, null, 0));
                continue;
            }
            var name = written.TryGetValue(english, out var pt) && (" " + text + " ").Contains(" " + Norm(pt).Split(' ')[^1] + " ") ? pt : english;
            var worth = priced.Divine[english] * Math.Max(1, quantity);
            rows.Add(new($"{quantity}|{english}", quantity, name, Money(priced, worth), worth));
        }
        return (rows, column);
    }

    static int Close(Rectangle area) => Math.Max(6, area.Width / 100);

    /// <summary>The exact name, else the longest known name inside the line, else a near miss (the recogniser may swap a letter).</summary>
    static string? Find(string text, Dictionary<string, string> byName)
    {
        if (byName.TryGetValue(text, out var exact)) return exact;
        string? best = null; var length = 0;
        foreach (var (name, en) in byName)
            if (name.Length > length && name.Length >= 8 && (" " + text + " ").Contains(" " + name + " ")) { best = en; length = name.Length; }
        if (best != null) return best;
        var limit = 0.14;
        foreach (var (name, en) in byName)
        {
            if (name.Length < 10 || Math.Abs(name.Length - text.Length) > 2) continue;
            var d = Distance(text, name) / (double)Math.Max(name.Length, text.Length);
            if (d <= limit) { best = en; limit = d; }
        }
        if (best != null) return best;
        // The start of a line can be eaten (the recogniser read "Runa do Ermo..." as "I do Ermo..."): the tail alone is enough when it names one item only.
        var tail = Regex.Replace(text, @"^\S{1,4}\s+", "");
        if (tail.Length < 14 || tail == text) return null;
        string? only = null;
        foreach (var (name, en) in byName)
            if (name.EndsWith(" " + tail, StringComparison.Ordinal)) { if (only != null && only != en) return null; only = en; }
        return only;
    }

    static int Distance(string a, string b)
    {
        var row = Enumerable.Range(0, b.Length + 1).ToArray();
        for (var i = 1; i <= a.Length; i++)
        {
            var diagonal = row[0]; row[0] = i;
            for (var j = 1; j <= b.Length; j++)
            {
                var above = row[j];
                row[j] = Math.Min(Math.Min(row[j] + 1, row[j - 1] + 1), diagonal + (a[i - 1] == b[j - 1] ? 0 : 1));
                diagonal = above;
            }
        }
        return row[b.Length];
    }

    /// <summary>Same shape as the price list of the item window: the amount, then "×" and the picture of the coin. The coin is written as a token ({ex}, {div}) that the label draws as the game icon.
    /// A stack shows "6 × 2,36 = 14,2 ×{ex}": how many, the price of one, and the total.</summary>
    static string Say(Table t, string english, int quantity)
    {
        var one = t.Divine[english];
        return quantity > 1 && t.ExaltedPerDivine > 0 ? Money(t, one * quantity) + $" ({Number(one * t.ExaltedPerDivine)} cada)" : Money(t, one);
    }

    static string Number(double v) => (v >= 100 ? Math.Round(v) : v >= 10 ? Math.Round(v, 1) : Math.Round(v, 2)).ToString("#,0.##", CultureInfo.GetCultureInfo("pt-BR"));

    /// <summary>Always in exalted, so every line on the screen can be compared with the next; a value worth a divine or more adds the divine in brackets.
    /// Chaos is left out on purpose: in this league it is worth many exalted, and mixing the two made the lines hard to read.</summary>
    static string Money(Table t, double divine)
    {
        if (t.ExaltedPerDivine <= 0) return "{div} " + Number(divine); // no exalted rate: the divine is all there is
        var exalted = divine * t.ExaltedPerDivine;
        var text = exalted < 0.01 ? "{ex} < 0,01" : "{ex} " + Number(exalted);
        return divine >= 1 ? text + " ({div} " + Number(divine) + ")" : text;
    }

    Dictionary<string, string> LoadNames()
    {
        var all = new Dictionary<string, string>();
        try
        {
            foreach (var (pt, en) in JsonNode.Parse(File.ReadAllText(catalogFile))!["items"]!.AsObject())
                if ((string?)en is { } english) { all[Norm(pt)] = english; written[english] = pt; }
        }
        catch (Exception e) when (e is IOException or System.Text.Json.JsonException) { }
        return all;
    }

    // ---- poe.ninja

    async Task<Table?> TableAsync()
    {
        if (table != null && DateTime.UtcNow - tableAt < Keep) return table;
        try
        {
            var league = await NinjaLeagueAsync();
            if (league == null) return table;
            var bodies = await Task.WhenAll(Types.Select(async type =>
            {
                try { return await http.GetStringAsync(Overview + type + "&league=" + Uri.EscapeDataString(league)); }
                catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { return null; }
            }));
            var divine = new Dictionary<string, double>();
            double exalted = 0, chaos = 0;
            foreach (var body in bodies.OfType<string>())
            {
                var tree = JsonNode.Parse(body)!;
                if (tree["core"]?["rates"] is { } rate) { exalted = (double?)rate["exalted"] ?? exalted; chaos = (double?)rate["chaos"] ?? chaos; } // units of each currency one divine buys
                var worth = new Dictionary<string, double>();
                foreach (var line in tree["lines"]?.AsArray() ?? [])
                    if ((string?)line?["id"] is { } id && (double?)line["primaryValue"] is { } value) worth[id] = value;
                foreach (var item in tree["items"]?.AsArray() ?? [])
                    if ((string?)item?["id"] is { } id && (string?)item["name"] is { } name && worth.TryGetValue(id, out var v)) divine[name] = v;
            }
            if (divine.Count == 0) return table;
            table = new Table(divine, exalted, chaos);
            tableAt = DateTime.UtcNow;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException) { }
        return table;
    }

    /// <summary>The league poe.ninja shows first (the current economy league).</summary>
    async Task<string?> NinjaLeagueAsync()
    {
        try { return (string?)JsonNode.Parse(await http.GetStringAsync("https://poe.ninja/poe2/api/data/index-state"))?["economyLeagues"]?[0]?["name"]; }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException) { return null; }
    }

    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hWnd, out Rect rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hWnd, ref Point point);
}
