namespace Oficina.Ui;

/// <summary>
/// The rewards of the Expedition book, gathered over several readings: the book scrolls, so one look at the screen sees only part of it.
/// A new page is fitted to what was already read by the rows both show (at least two in a row, as PoE Overlay II does).
/// </summary>
sealed class BookList
{
    /// <summary>One line of the book. Key tells two lines apart; Price is null when the reward has no market value.</summary>
    public record Row(string Key, int Quantity, string Name, string? Price, double Worth);

    List<Row> rows = [];
    public IReadOnlyList<Row> Rows => rows;
    public void Clear() => rows = [];

    /// <summary>Joins a page to the list. False, and nothing changes, when the page does not fit in one single place.</summary>
    public bool Add(IReadOnlyList<Row> page)
    {
        if (page.Count == 0) return true;
        if (rows.Count == 0) { rows = [.. page]; return true; }
        int best = 0, at = 0; var tie = false;
        // "offset" is where the first row of the page falls in the list; negative when the book was scrolled up past the top of what is known.
        for (var offset = 2 - page.Count; offset <= rows.Count - 2; offset++)
        {
            int from = Math.Max(0, offset), to = Math.Min(rows.Count, offset + page.Count);
            int same = 0, run = 0, longest = 0;
            for (var i = from; i < to; i++)
            {
                if (rows[i].Key == page[i - offset].Key) { same++; longest = Math.Max(longest, ++run); } else run = 0;
            }
            // A row cut by the edge of the book may be read wrong, so a small part of the overlap is allowed to differ.
            if (longest < 2 || same < (to - from) * 0.7) continue;
            if (same > best) { best = same; at = offset; tie = false; }
            else if (same == best) tie = true;
        }
        if (best == 0 || tie) return false;
        var merged = new List<Row>();
        for (var i = Math.Min(0, at); i < Math.Max(rows.Count, at + page.Count); i++)
        {
            Row? known = i >= 0 && i < rows.Count ? rows[i] : null, seen = i >= at && i - at < page.Count ? page[i - at] : null;
            var keep = known == null || (known.Price == null && seen?.Price != null) ? seen : known;
            if (keep != null) merged.Add(keep);
        }
        rows = merged;
        return true;
    }
}
