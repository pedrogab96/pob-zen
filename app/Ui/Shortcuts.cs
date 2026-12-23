using System.Text.Json;
using System.Text.Json.Nodes;

namespace Oficina.Ui;

/// <summary>The key combination of each action in the game: the defaults, what the user chose (kept in a small file) and what is accepted.</summary>
sealed class Shortcuts
{
    /// <summary>"Key" is the Windows virtual key code.</summary>
    public readonly record struct Combo(bool Ctrl, bool Alt, bool Shift, int Key)
    {
        /// <summary>The modifiers as RegisterHotKey wants them.</summary>
        public int Modifiers => (Alt ? 0x1 : 0) | (Ctrl ? 0x2 : 0) | (Shift ? 0x4 : 0);

        public override string ToString() => (Ctrl ? "Ctrl+" : "") + (Alt ? "Alt+" : "") + (Shift ? "Shift+" : "")
            + (Key is >= 0x70 and <= 0x7B ? "F" + (Key - 0x6F) : ((char)Key).ToString());
    }

    public const int Look = 0, Store = 1, Screen = 2;
    static readonly (string Id, string Name, Combo Default)[] Actions =
    [
        ("look", "Preço do item", new(true, false, false, 'D')),
        ("store", "Salvar item", new(true, true, false, 'D')),
        ("screen", "Preço das recompensas", new(true, false, true, 'F')),
    ];
    public static int Count => Actions.Length;

    readonly Combo[] chosen = Actions.Select(a => a.Default).ToArray();
    readonly string file;

    public Shortcuts(string file)
    {
        this.file = file;
        try
        {
            if (!File.Exists(file) || JsonNode.Parse(File.ReadAllText(file)) is not JsonObject saved) return;
            for (var i = 0; i < Actions.Length; i++)
                if (saved[Actions[i].Id] is JsonObject s)
                {
                    var combo = new Combo((bool)s["ctrl"]!, (bool)s["alt"]!, (bool)s["shift"]!, (int)s["key"]!);
                    if (Refusal(i, combo) == null) chosen[i] = combo; // a file edited by hand never brings a combination that is not accepted
                }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or FormatException or NullReferenceException) { } // unreadable: the defaults
    }

    public Combo this[int action] => chosen[action];
    public static int ActionOf(string id) => Array.FindIndex(Actions, a => a.Id == id);

    /// <summary>Why the combination cannot be used for the action, in the user's language; null when it can.</summary>
    public string? Refusal(int action, Combo combo)
    {
        var function = combo.Key is >= 0x70 and <= 0x7B;
        if (!function && combo.Key is not (>= '0' and <= '9' or >= 'A' and <= 'Z')) return "Use uma letra, um número ou uma tecla de F1 a F12.";
        if (!function && !combo.Ctrl && !combo.Alt) return "Junte Ctrl ou Alt: a tecla sozinha atrapalharia o jogo.";
        if (combo.Ctrl && combo.Key == 'C') return "Ctrl+C é usado para copiar o item. Escolha outra tecla.";
        if (combo.Alt && !combo.Ctrl && combo.Key == 0x73) return "Alt+F4 fecha o jogo. Escolha outra combinação.";
        for (var i = 0; i < Actions.Length; i++)
            if (i != action && chosen[i] == combo) return $"{combo} já é o atalho de “{Actions[i].Name}”.";
        return null;
    }

    /// <summary>Keeps the combination. Answers false when it could not be written to disk (it still holds until the app closes).</summary>
    public bool Set(int action, Combo combo)
    {
        chosen[action] = combo;
        return Save();
    }

    public bool Reset()
    {
        for (var i = 0; i < Actions.Length; i++) chosen[i] = Actions[i].Default;
        return Save();
    }

    bool Save()
    {
        var json = new JsonObject();
        for (var i = 0; i < Actions.Length; i++)
            json[Actions[i].Id] = new JsonObject { ["ctrl"] = chosen[i].Ctrl, ["alt"] = chosen[i].Alt, ["shift"] = chosen[i].Shift, ["key"] = chosen[i].Key };
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            File.WriteAllText(file, json.ToJsonString());
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    /// <summary>The list for the settings screen. <paramref name="free"/> tells whether Windows would give the combination to this app.</summary>
    public JsonArray ToScreen(Func<Combo, bool> free) => new(Actions.Select((a, i) => (JsonNode?)new JsonObject
    {
        ["id"] = a.Id, ["label"] = chosen[i].ToString(), ["isDefault"] = chosen[i] == a.Default, ["busy"] = !free(chosen[i]),
    }).ToArray());
}
