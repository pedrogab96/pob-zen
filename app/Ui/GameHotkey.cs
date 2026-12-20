using System.Diagnostics;
using System.Runtime.InteropServices;

namespace Oficina.Ui;

/// <summary>
/// The shortcuts in the game, taken only while Path of Exile 2 is in front (so they keep working in other programs):
/// Ctrl+D looks at the item under the mouse (price window and effect on the build), Ctrl+Alt+D keeps it in the build's item list, Ctrl+Shift+F (a key that does not walk: D moves the character and closes the book) writes the value of the items the screen shows (Expedition and Ritual).
/// Both copy the item with the game's own Ctrl+C and hand its text to the window.
/// </summary>
sealed class GameHotkey : IDisposable
{
    public const int WmHotkey = 0x0312;
    public const int LookId = 1, StoreId = 2, ScreenId = 3;
    const int ModControl = 0x2, ModAlt = 0x1, ModShift = 0x4, KeyD = 0x44, KeyF = 0x46, KeyC = 0x43, KeyCtrl = 0x11, KeyAlt = 0x12, KeyUp = 2;
    const int CopyWaitMs = 600;

    readonly IntPtr window;
    readonly System.Windows.Forms.Timer watch = new() { Interval = 250 };
    bool taken;
    static readonly (int id, int mods, int key)[] Shortcuts = [(LookId, ModControl, KeyD), (StoreId, ModControl | ModAlt, KeyD), (ScreenId, ModControl | ModShift, KeyF)];
    readonly bool[] held = new bool[Shortcuts.Length];

    public GameHotkey(IntPtr window)
    {
        this.window = window;
        watch.Tick += (_, _) => Follow();
        watch.Start();
    }

    /// <summary>Takes the shortcut while the game is in front and gives it back when it is not.</summary>
    void Follow()
    {
        if (!GameInFront()) { if (taken) { Release(); taken = false; } return; }
        taken = true;
        // Each shortcut on its own, retried on every tick until it is ours: a busy one must not hold back the others.
        for (var i = 0; i < Shortcuts.Length; i++)
            if (!held[i]) held[i] = RegisterHotKey(window, Shortcuts[i].id, Shortcuts[i].mods, Shortcuts[i].key);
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
            // Alt is let go first: with it down the game gets Ctrl+Alt+C, which copies nothing.
            keybd_event(KeyAlt, 0, KeyUp, 0);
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

    void Release() { foreach (var shortcut in Shortcuts) UnregisterHotKey(window, shortcut.id); Array.Clear(held); }

    public void Dispose() { watch.Dispose(); if (taken) Release(); }

    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, int modifiers, int key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hWnd, int id);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, int flags, int extra);
}
