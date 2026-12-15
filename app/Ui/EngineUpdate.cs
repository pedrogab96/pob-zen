using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Oficina.Engine;

namespace Oficina.Ui;

/// <summary>
/// The "Motor" window's work. It tries an official engine version with the project's own tool (tools/update-engine.mjs):
/// the tool downloads it, runs the 4 engine tests and compares the numbers; with "use", it also leaves the new engine
/// waiting for the next start, and only when every test passed. It needs the development folder (tests, Node and Python),
/// so an installed copy only shows the version in use. Nothing is downloaded unless the person asks.
/// </summary>
sealed partial class EngineUpdate(Action<JsonObject> post)
{
    const string Releases = "https://api.github.com/repos/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/latest";
    static readonly string AppFolder = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", ".."));
    static readonly string Tool = Path.Combine(AppFolder, "tools", "update-engine.mjs");
    Process? running;

    [GeneratedRegex(@"^v\d+\.\d+\.\d+$")]
    private static partial Regex VersionPattern();

    public JsonObject Info() => new()
    {
        ["type"] = "engineInfo", ["version"] = EngineFiles.Version, ["waiting"] = EngineFiles.WaitingVersion,
        ["available"] = File.Exists(Tool), ["running"] = running != null,
    };

    /// <summary>Asks the official repository for its latest version number. Only a check: nothing is downloaded.</summary>
    public async Task LatestAsync()
    {
        string? version = null;
        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
            http.DefaultRequestHeaders.UserAgent.ParseAdd("OficinaDeBuilds");
            version = (string?)JsonNode.Parse(await http.GetStringAsync(Releases))?["tag_name"];
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
        }
        post(new JsonObject { ["type"] = "engineLatest", ["version"] = version });
    }

    /// <summary>Runs the tool for one version. Each line of its output goes to the screen; at the end, the comparison.</summary>
    public void Run(string version, bool use)
    {
        if (running != null) return;
        if (!VersionPattern().IsMatch(version)) { Done(false, "Escreva a versão como no site do Path of Building, ex.: v0.26.0."); return; }
        if (!File.Exists(Tool)) { Done(false, "Esta opção só funciona na pasta de desenvolvimento do app, onde ficam os testes do motor."); return; }
        var info = new ProcessStartInfo("node")
        {
            WorkingDirectory = AppFolder, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
        };
        info.ArgumentList.Add(Tool);
        info.ArgumentList.Add(version);
        if (use) info.ArgumentList.Add("--use");
        string? report = null;
        var errors = new StringBuilder();
        var process = new Process { StartInfo = info, EnableRaisingEvents = true };
        process.OutputDataReceived += (_, e) =>
        {
            if (e.Data == null) return;
            if (e.Data.StartsWith("REPORT ")) report = e.Data[7..];
            else post(new JsonObject { ["type"] = "engineUpdateLine", ["text"] = e.Data });
        };
        process.ErrorDataReceived += (_, e) => { if (e.Data != null) errors.AppendLine(e.Data); };
        process.Exited += (_, _) =>
        {
            process.WaitForExit(); // the last output lines arrive before this returns
            var ok = process.ExitCode == 0;
            running = null;
            var problem = Regex.Match(errors.ToString(), @"Error: (.+)").Groups[1].Value;
            Done(ok, ok ? null : problem.Length > 0 ? problem : "O teste parou. " + errors.ToString().Trim(), report);
        };
        try
        {
            process.Start();
            running = process;
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
        }
        catch (Win32Exception)
        {
            Done(false, "Não achei o Node.js neste computador. Ele é preciso para rodar os testes do motor.");
        }
    }

    void Done(bool ok, string? problem, string? report = null) => post(new JsonObject
    {
        ["type"] = "engineUpdateDone", ["ok"] = ok, ["problem"] = problem, ["waiting"] = EngineFiles.WaitingVersion,
        ["report"] = report != null && File.Exists(report) ? JsonNode.Parse(File.ReadAllText(report)) : null,
    });

    /// <summary>Stops a test still running, with everything it started.</summary>
    public void Stop()
    {
        try { running?.Kill(entireProcessTree: true); } catch (InvalidOperationException) { }
    }
}
