using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Oficina.Ui;

/// <summary>
/// Turns an item of the trade site (the data the site itself loads for a listing) into the text the game copies with Ctrl+C,
/// which is what the engine reads. Only what the site gives is written; nothing is guessed.
/// </summary>
static class TradeItemText
{
    // The site marks words with "[Armour]" or "[Armour|Armour Rating]"; the game's text has only the shown word.
    static readonly Regex Markup = new(@"\[(?:[^\]|]*\|)?([^\]]*)\]");

    static string Clean(string? text) => Markup.Replace(text ?? "", "$1").Trim();

    // A mod is plain text on one version of the site and an object with a "description" (and its kind in "domain") on the other.
    static (string Text, string Domain) ModOf(JsonNode? mod) => mod switch
    {
        JsonObject o => (Clean((string?)o["description"]), (string?)o["domain"] ?? ""),
        JsonValue v when v.TryGetValue<string>(out var s) => (Clean(s), ""),
        _ => ("", ""),
    };

    public static string? From(JsonNode item)
    {
        var typeLine = Clean((string?)item["typeLine"]);
        if (typeLine == "") return null;
        var rarity = (string?)item["rarity"] ?? "Normal";
        var name = Clean((string?)item["name"]);
        var text = new List<string> { "Rarity: " + rarity };
        if (name != "") text.Add(name);
        text.Add(typeLine);

        var properties = new List<string>();
        foreach (var property in item["properties"]?.AsArray() ?? [])
        {
            var values = property?["values"]?.AsArray().Select(v => Clean((string?)v?[0])).Where(v => v != "").ToList();
            if (values == null || values.Count == 0) continue;
            properties.Add($"{Clean((string?)property!["name"])}: {string.Join(", ", values)}");
        }
        var sections = new List<List<string>> { properties };
        if (item["sockets"]?.AsArray() is { Count: > 0 } sockets) sections.Add([$"Sockets: {string.Join(' ', sockets.Select(_ => "S"))}"]);
        if (item["ilvl"] != null) sections.Add([$"Item Level: {(int)item["ilvl"]!}"]);

        var mods = new List<string>();
        foreach (var (key, tag) in new[] { ("enchantMods", " (enchant)"), ("runeMods", " (rune)"), ("implicitMods", " (implicit)"),
            ("fracturedMods", " (fractured)"), ("desecratedMods", " (desecrated)"), ("craftedMods", " (crafted)"), ("explicitMods", "") })
            foreach (var mod in item[key]?.AsArray() ?? [])
            {
                var (line, domain) = ModOf(mod);
                if (line == "") continue;
                mods.Add(line + (tag != "" ? tag : domain is "fractured" or "desecrated" ? $" ({domain})" : ""));
            }
        sections.Add(mods);

        foreach (var section in sections.Where(s => s.Count > 0))
        {
            text.Add("--------");
            text.AddRange(section);
        }
        return string.Join('\n', text);
    }
}
