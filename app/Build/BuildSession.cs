namespace Oficina.Build;

/// <summary>What the window knows about the open build: whether it has unsaved changes.</summary>
sealed class BuildSession
{
    public bool HasUnsavedChanges { get; set; }
}
