using System.Diagnostics;
using System.Runtime.InteropServices;

namespace Oficina.Ui;

/// <summary>
/// The shortcuts in the game (the user can change them, see Shortcuts), taken only while Path of Exile 2 is in front (so they keep working in other programs):
/// By default Ctrl+D looks at the item under the mouse (price window and effect on the build), Ctrl+Alt+D keeps it in the build's item list, Ctrl+Shift+F (a key that does not walk: D moves the character and closes the book) writes the value of the items the screen shows (Expedition and Ritual).
/// Both copy the item with the game's own Ctrl+C and hand its text to the window.
/// </summary>
sealed class GameHotkey : IDisposable
{
    public const int WmHotkey = 0x0312;
    // The id of a hot key is the action (Shortcuts.Look and so on) plus one.
    const int KeyC = 0x43, KeyShift = 0x10, KeyCtrl = 0x11, KeyAlt = 0x12, KeyUp = 2, TryId = 99;
    const int CopyWaitMs = 600;

    readonly IntPtr window;
    readonly System.Windows.Forms.Timer watch = new() { Interval = 250 };
    bool taken;
    readonly Shortcuts shortcuts;
    readonly bool[] held = new bool[Shortcuts.Count];

    public GameHotkey(IntPtr window, Shortcuts shortcuts)
    {
        this.window = window;
        this.shortcuts = shortcuts;
        watch.Tick += (_, _) => Follow();
        watch.Start();
    }

    /// <summary>Takes the shortcut while the game is in front and gives it back when it is not.</summary>
    void Follow()
    {
        if (!GameInFront()) { if (taken) { Release(); taken = false; } return; }
        taken = true;
        // Each shortcut on its own, retried on every tick until it is ours: a busy one must not hold back the others.
        for (var i = 0; i < Shortcuts.Count; i++)
            if (!held[i]) held[i] = RegisterHotKey(window, i + 1, shortcuts[i].Modifiers, shortcuts[i].Key);
    }

    /// <summary>Gives the shortcuts back so the next tick takes the ones now chosen.</summary>
    public void Reload() { if (taken) { Release(); taken = false; } }

    /// <summary>Whether Windows would give this app the combination now: false when another program holds it.</summary>
    public bool IsFree(Shortcuts.Combo combo)
    {
        Reload();
        if (!RegisterHotKey(window, TryId, combo.Modifiers, combo.Key)) return false;
        UnregisterHotKey(window, TryId);
        return true;
    }

    public static bool GameInFront()
    {
        GetWindowThreadProcessId(GetForegroundWindow(), out var pid);
        try { return Process.GetProcessById((int)pid).ProcessName.StartsWith("PathOfExile", StringComparison.OrdinalIgnoreCase); }
        catch (ArgumentException) { return false; }
    }

    /// <summary>Copies the item under the mouse and returns its text, or null when the game gave no item. The clipboard is put back as it was.</summary>
    public static async Task<string?> CopyItemAsync()
    {
        var before = Clipboard.ContainsText() ? Clipboard.GetText() : null;
        try
        {
            Clipboard.Clear();
            // Ctrl is pressed again on purpose: it may already be up, and a bare C opens the game's character panel.
            // Alt and Shift are let go first: with one down the game gets Ctrl+Alt+C or Ctrl+Shift+C, which copies nothing.
            keybd_event(KeyAlt, 0, KeyUp, 0);
            keybd_event(KeyShift, 0, KeyUp, 0);
            keybd_event(KeyCtrl, 0, 0, 0);
            keybd_event(KeyC, 0, 0, 0);
            keybd_event(KeyC, 0, KeyUp, 0);
            keybd_event(KeyCtrl, 0, KeyUp, 0);
            for (var waited = 0; waited < CopyWaitMs; waited += 50)
            {
                await Task.Delay(50);
                if (Clipboard.ContainsText() && LooksLikeItem(Clipboard.GetText())) return Clipboard.GetText();
            }
            return null;
        }
        finally
        {
            if (before != null) Clipboard.SetText(before); else Clipboard.Clear();
        }
    }

    // The game writes "Item Class:" or, in Portuguese, "Classe do Item:" on the first line of every item.
    static bool LooksLikeItem(string text) => text.StartsWith("Item Class:") || text.StartsWith("Classe do Item:") || text.Contains("Rarity:") || text.Contains("Raridade:");

    void Release() { for (var i = 0; i < Shortcuts.Count; i++) UnregisterHotKey(window, i + 1); Array.Clear(held); }

    public void Dispose() { watch.Dispose(); if (taken) Release(); }

    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, int modifiers, int key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hWnd, int id);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, int flags, int extra);
}
