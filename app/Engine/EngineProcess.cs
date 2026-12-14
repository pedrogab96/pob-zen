using System.Diagnostics;
using System.Text;

namespace Oficina.Engine;

/// <summary>
/// Runs the engine in a child process started from this same program.
/// One JSON line goes in; each reply comes out as a line that starts with "@@".
/// </summary>
sealed class EngineProcess : IEngine
{
    /// <summary>Command-line argument that makes this program run as the engine.</summary>
    public const string EngineArgument = "--engine";

    Process? process;

    public event Action<string>? Responded;
    public event Action? Crashed;

    public void Start()
    {
        var child = new Process
        {
            StartInfo = new ProcessStartInfo(Environment.ProcessPath!, EngineArgument)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                StandardInputEncoding = new UTF8Encoding(false),
                StandardOutputEncoding = Encoding.UTF8,
            },
            EnableRaisingEvents = true,
        };
        child.OutputDataReceived += (_, e) =>
        {
            if (child == process && e.Data?.StartsWith("@@") == true) Responded?.Invoke(e.Data[2..]);
        };
        child.Exited += (_, _) => { if (child == process) Crashed?.Invoke(); };
        process = child;
        child.Start();
        child.BeginOutputReadLine();
    }

    public void Send(string requestJson)
    {
        // If the engine has just died, the Crashed event tells the window.
        try
        {
            process?.StandardInput.WriteLine(requestJson);
            process?.StandardInput.Flush();
        }
        catch (Exception e) when (e is IOException or InvalidOperationException)
        {
        }
    }

    public void Stop()
    {
        var old = process;
        process = null; // cleared first, so a stop we asked for does not raise Crashed
        try { old?.Kill(); } catch (InvalidOperationException) { }
    }
}
