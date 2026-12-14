namespace Oficina.Build;

/// <summary>
/// What the window knows about the open build: the file it came from and whether it has unsaved changes.
/// This version only saves copies, so the file that was opened is never written.
/// </summary>
sealed class BuildSession
{
    string? openedPath;

    public bool HasUnsavedChanges { get; set; }

    /// <summary>Remembers the full path of the file that was opened.</summary>
    public void Open(string fullPath) => openedPath = fullPath;

    public bool IsOpenedFile(string path) =>
        openedPath != null && string.Equals(Path.GetFullPath(path), openedPath, StringComparison.OrdinalIgnoreCase);
}
