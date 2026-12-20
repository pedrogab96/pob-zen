using System.Diagnostics;
using System.IO.Compression;
using System.Net.Http.Headers;
using System.Reflection;
using System.Text.Json.Nodes;

namespace Oficina.Ui;

/// <summary>
/// Looks for a newer release on GitHub and, when the user asks, downloads it and swaps the app's files after the app closes.
/// Nothing here runs on its own beyond the check: the download and the swap start only from the "Atualizar" button.
/// </summary>
sealed class Updater
{
    const string LatestUrl = "https://api.github.com/repos/pedrogab96/pob-zen/releases/latest";
    const string AssetName = "OficinaDeBuilds-win-x64.zip";
    static readonly HttpClient http = Make();

    readonly Action<JsonObject> post;
    string? assetUrl;
    bool installing;

    public Updater(Action<JsonObject> post) => this.post = post;

    static HttpClient Make()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromMinutes(30) };
        client.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("OficinaDeBuilds", CurrentVersion().ToString(3)));
        return client;
    }

    public static Version CurrentVersion() => Assembly.GetExecutingAssembly().GetName().Version ?? new Version(0, 0, 0);

    /// <summary>Tag such as "v0.3.0" to a version; null when it is not a version.</summary>
    public static Version? ParseTag(string? tag) =>
        Version.TryParse((tag ?? "").TrimStart('v', 'V').Split('-', '+')[0], out var v) ? v : null;

    /// <summary>Asks GitHub for the latest release. Silent on any failure (offline, rate limit): the app works the same without it.</summary>
    public async Task CheckAsync()
    {
        try
        {
            var release = JsonNode.Parse(await http.GetStringAsync(LatestUrl));
            if (release == null || (bool?)release["draft"] == true || (bool?)release["prerelease"] == true) return;
            var latest = ParseTag((string?)release["tag_name"]);
            if (latest == null || latest <= CurrentVersion()) return;
            assetUrl = release["assets"]?.AsArray()
                .FirstOrDefault(a => (string?)a?["name"] == AssetName)?["browser_download_url"]?.GetValue<string>();
            if (assetUrl == null) return;
            post(new JsonObject { ["type"] = "updateAvailable", ["version"] = latest.ToString(3), ["current"] = CurrentVersion().ToString(3), ["notes"] = Notes((string?)release["body"]) });
        }
        catch { /* no network or no answer: no notice */ }
    }

    /// <summary>The list under the "Novidades" heading of the release notes (or, with no such heading, the first plain lines). Short, without list marks.</summary>
    public static JsonArray Notes(string? body)
    {
        var lines = (body ?? "").Split('\n').Select(l => l.Trim()).ToList();
        var from = lines.FindIndex(l => l.StartsWith('#') && l.Contains("novidades", StringComparison.OrdinalIgnoreCase));
        var section = from >= 0 ? lines.Skip(from + 1).TakeWhile(l => !l.StartsWith('#')) : lines.Where(l => !l.StartsWith('#'));
        var items = section.Select(l => l.TrimStart('-', '*', ' ')).Where(l => l.Length > 0).Take(8)
            .Select(l => l.Length > 300 ? l[..300] + "…" : l);
        return new JsonArray(items.Select(l => (JsonNode?)JsonValue.Create(l)).ToArray());
    }

    static JsonObject Progress(int percent, string step) => new() { ["type"] = "updateProgress", ["percent"] = percent, ["step"] = step };

    /// <summary>Unpacks the package file by file (85% to 99%), so the bar keeps moving. A name that would leave the folder is refused.</summary>
    void Unpack(string zip, string folder)
    {
        var root = Path.GetFullPath(folder) + Path.DirectorySeparatorChar;
        using var archive = ZipFile.OpenRead(zip);
        int count = archive.Entries.Count, n = 0, last = -1;
        foreach (var entry in archive.Entries)
        {
            var path = Path.GetFullPath(Path.Combine(folder, entry.FullName));
            if (!path.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("O pacote baixado tem um caminho inválido.");
            if (entry.Name.Length == 0) Directory.CreateDirectory(path);
            else { Directory.CreateDirectory(Path.GetDirectoryName(path)!); entry.ExtractToFile(path, true); }
            var percent = 85 + ++n * 14 / count;
            if (percent != last) { last = percent; post(Progress(percent, "unpack")); }
        }
    }

    string? readyFolder;

    /// <summary>Starts the swap of the files, which waits for this app to close. True when it started; the caller closes the app.</summary>
    public bool Apply()
    {
        if (readyFolder == null) return false;
        try
        {
            var script = Path.Combine(Path.GetTempPath(), "OficinaDeBuilds-update", "swap.ps1");
            File.WriteAllText(script, SwapScript);
            Process.Start(new ProcessStartInfo("powershell.exe")
            {
                ArgumentList = { "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", script,
                    "-ProcessId", Environment.ProcessId.ToString(), "-Source", readyFolder,
                    "-Target", AppContext.BaseDirectory.TrimEnd('\\'), "-Exe", Path.GetFileName(Environment.ProcessPath!),
                    "-AppArgs", string.Join(" ", Environment.GetCommandLineArgs().Skip(1).Select(a => "\"" + a + "\"")) },
                CreateNoWindow = true, UseShellExecute = false,
            });
            return true;
        }
        catch (Exception e)
        {
            post(new JsonObject { ["type"] = "updateError", ["text"] = "Não consegui aplicar a atualização. " + e.Message });
            return false;
        }
    }

    /// <summary>Downloads and unpacks the new package, then tells the screen it is ready. The app stays open until the person asks to restart (<see cref="Apply"/>).</summary>
    public async Task<bool> DownloadAsync()
    {
        if (installing || assetUrl == null) return false;
        installing = true;
        var work = Path.Combine(Path.GetTempPath(), "OficinaDeBuilds-update");
        try
        {
            if (Directory.Exists(work)) Directory.Delete(work, true);
            Directory.CreateDirectory(work);
            var zip = Path.Combine(work, "package.zip");
            using (var response = await http.GetAsync(assetUrl, HttpCompletionOption.ResponseHeadersRead))
            {
                response.EnsureSuccessStatusCode();
                var total = response.Content.Headers.ContentLength ?? 0;
                await using var source = await response.Content.ReadAsStreamAsync();
                await using var target = File.Create(zip);
                var buffer = new byte[1 << 16];
                long done = 0; var last = -1;
                int read;
                while ((read = await source.ReadAsync(buffer)) > 0)
                {
                    await target.WriteAsync(buffer.AsMemory(0, read));
                    done += read;
                    var percent = total > 0 ? (int)(done * 85 / total) : 0; // the last 15% is unpacking
                    if (percent != last) { last = percent; post(Progress(percent, "download")); }
                }
            }
            var files = Path.Combine(work, "files");
            await Task.Run(() => Unpack(zip, files));
            File.Delete(zip);
            var exe = Directory.EnumerateFiles(files, "OficinaDeBuilds.exe", SearchOption.AllDirectories).FirstOrDefault()
                ?? throw new InvalidDataException("O pacote baixado não tem o OficinaDeBuilds.exe.");
            readyFolder = Path.GetDirectoryName(exe)!;
            post(new JsonObject { ["type"] = "updateReady" });
            return true;
        }
        catch (Exception e)
        {
            installing = false;
            try { Directory.Delete(work, true); } catch { }
            post(new JsonObject { ["type"] = "updateError", ["text"] = "Não consegui baixar a atualização. " + e.Message });
            return false;
        }
    }

    // Waits for the app to close, copies the new files over the old ones (user files such as builds are not in the package, so they stay) and opens the app again.
    const string SwapScript = """
        param([int]$ProcessId, [string]$Source, [string]$Target, [string]$Exe, [string]$AppArgs = '')
        try { Wait-Process -Id $ProcessId -Timeout 60 -ErrorAction SilentlyContinue } catch {}
        robocopy $Source $Target /E /R:5 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -lt 8) { if ($AppArgs) { Start-Process (Join-Path $Target $Exe) -ArgumentList $AppArgs } else { Start-Process (Join-Path $Target $Exe) } }
        Remove-Item (Split-Path $PSCommandPath) -Recurse -Force -ErrorAction SilentlyContinue
        """;
}
