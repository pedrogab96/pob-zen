namespace Oficina.Engine;

/// <summary>
/// The engine folder next to the program: its version, and a tested new engine waiting for the next start ("engine-next").
/// </summary>
static class EngineFiles
{
    public static readonly string Folder = Path.Combine(AppContext.BaseDirectory, "engine");
    static readonly string Waiting = Folder + "-next", Old = Folder + "-old";

    public static string Version => ReadVersion(Folder) ?? "desconhecida";

    /// <summary>Version of the engine that comes in at the next start, or null.</summary>
    public static string? WaitingVersion => ReadVersion(Waiting);

    static string? ReadVersion(string folder)
    {
        var file = Path.Combine(folder, "version.txt");
        return File.Exists(file) ? File.ReadAllText(file).Trim() : null;
    }

    /// <summary>
    /// Runs at start, before the engine: puts the waiting engine in place. If its files are busy (another copy of the app is open),
    /// everything stays as it was and the swap waits for the next start.
    /// </summary>
    public static void ApplyWaiting()
    {
        if (!Directory.Exists(Waiting)) return;
        try
        {
            if (Directory.Exists(Old)) Directory.Delete(Old, true);
            Directory.Move(Folder, Old);
            try { Directory.Move(Waiting, Folder); }
            catch (IOException) { Directory.Move(Old, Folder); throw; }
            Directory.Delete(Old, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
        }
    }
}
