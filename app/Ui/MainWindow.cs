using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Oficina.Build;
using Oficina.Engine;
using Oficina.Poe;

namespace Oficina.Ui;

/// <summary>
/// The window. It connects the screen, the engine and the build files, and does no calculation itself.
/// Each message from the screen has one handler, registered in <see cref="RegisterScreenMessages"/>.
/// The user-facing texts (dialogs, error messages) stay in Portuguese; the code and the message names are in English.
/// </summary>
sealed class MainWindow : Form
{
    readonly WebView2 view = new() { Dock = DockStyle.Fill };
    readonly WebScreen screen;
    readonly IEngine engine;
    readonly BuildFiles files;
    readonly BuildSession session = new();
    readonly MessageRouter router = new();
    readonly Dialogs dialogs;
    readonly PoeAccount poe;
    readonly EngineUpdate engineUpdate;
    readonly string? initialFile;

    public MainWindow(IEngine engine, BuildFiles files, string? initialFile)
    {
        this.engine = engine;
        this.files = files;
        this.initialFile = initialFile;
        screen = new WebScreen(view);
        dialogs = new Dialogs(this);
        engineUpdate = new EngineUpdate(PostToScreen);
        poe = new PoeAccount(Path.Combine(DataFolder, "poe-oauth.json"), Path.Combine(DataFolder, "poe-token.bin"), Path.Combine(DataFolder, "poe-cache.json"));

        Text = AppInfo.Title;
        ClientSize = new Size(1360, 860);
        MinimumSize = new Size(1000, 640);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(20, 22, 27);
        Controls.Add(view);

        RegisterScreenMessages();
        screen.MessageReceived += router.Route;
        engine.Responded += line => PostToScreen(new JsonObject { ["type"] = "engine", ["data"] = JsonNode.Parse(line) });
        engine.Crashed += () => PostToScreen(new JsonObject { ["type"] = "engineCrashed" });

        Load += async (_, _) => await Prepare();
        FormClosing += (_, e) => e.Cancel = !CanDiscardChanges("Fechar mesmo assim?");
        FormClosed += (_, _) => { engine.Stop(); engineUpdate.Stop(); };
    }

    static string DataFolder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OficinaDeBuilds");

    async Task Prepare()
    {
        try
        {
            await screen.StartAsync(DataFolder, Path.Combine(AppContext.BaseDirectory, "screen"));
        }
        catch (WebView2RuntimeNotFoundException)
        {
            dialogs.Show("Falta o WebView2, uma parte do Windows que mostra as telas deste aplicativo.");
            Close();
        }
    }

    void RegisterScreenMessages()
    {
        router.On("screenReady", _ =>
        {
            engine.Start();
            if (initialFile != null) OpenBuild(initialFile);
        });
        router.On("engine", m => engine.Send(m["data"]!.ToJsonString()));
        router.On("restartEngine", _ => { engine.Stop(); engine.Start(); });
        router.On("pending", m => session.HasUnsavedChanges = (bool)m["value"]!);
        router.On("open", _ => BeginInvoke(new Action(ChooseAndOpenBuild)));
        router.On("poeSession", m => PostToScreen(new JsonObject { ["type"] = "poeSession", ["signedIn"] = poe.IsSignedIn }));
        router.On("poeSignOut", m => { poe.SignOut(); PostToScreen(new JsonObject { ["type"] = "poeSignedOut" }); });
        router.On("poeCharacters", m => _ = AskPoe(async () =>
        {
            var (characters, at) = await poe.ListCharactersAsync((bool?)m["askAgain"] ?? false);
            return new JsonObject { ["type"] = "poeCharacters", ["characters"] = characters, ["at"] = at.ToUnixTimeMilliseconds() };
        }));
        router.On("poeCharacter", m =>
        {
            var name = (string)m["name"]!;
            _ = AskPoe(async () =>
            {
                var (character, at, fromFile) = await poe.CharacterAsync(name, fresh: false);
                return new JsonObject { ["type"] = "poeCharacter", ["name"] = name, ["character"] = character, ["at"] = at.ToUnixTimeMilliseconds(), ["fromFile"] = fromFile };
            });
        });
        router.On("poeUpdate", m =>
        {
            var hash = (string)m["hash"]!;
            _ = AskPoe(async () =>
            {
                var name = await poe.NameByHashAsync(hash);
                var (character, _, _) = await poe.CharacterAsync(name, fresh: true);
                return new JsonObject { ["type"] = "poeUpdated", ["who"] = name, ["character"] = character };
            });
        });
        router.On("engineInfo", _ => PostToScreen(engineUpdate.Info()));
        router.On("engineLatest", m => _ = engineUpdate.LatestAsync());
        router.On("engineTest", m => engineUpdate.Run((string?)m["version"] ?? "", (bool?)m["use"] ?? false));
        router.On("save", m => BeginInvoke(new Action(() => SaveCopy((string)m["name"]!, (string)m["xml"]!))));
    }

    bool CanDiscardChanges(string question) =>
        !session.HasUnsavedChanges || dialogs.Confirm("Há mudanças que você não salvou. " + question);

    void ChooseAndOpenBuild()
    {
        if (!CanDiscardChanges("Abrir outra build mesmo assim?")) return;
        var path = dialogs.ChooseFileToOpen(files.Folder);
        if (path != null) OpenBuild(path);
    }

    void OpenBuild(string path)
    {
        try
        {
            path = Path.GetFullPath(path);
            var xml = BuildFiles.ReadText(path);
            PostToScreen(new JsonObject
            {
                ["type"] = "file", ["path"] = path, ["name"] = Path.GetFileNameWithoutExtension(path), ["xml"] = xml,
            });
            session.Open(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            ReportError("Não consegui ler o arquivo. " + e.Message);
        }
    }

    void SaveCopy(string buildName, string xml)
    {
        var path = dialogs.ChooseSaveFile(files.SuggestCopyName(buildName), files.Folder);
        if (path == null) return;
        if (session.IsOpenedFile(path))
        {
            ReportError("Esse é o arquivo que você abriu. Escolha outro nome: esta versão só salva em cópia.");
            return;
        }
        try
        {
            BuildFiles.WriteText(path, xml);
            PostToScreen(new JsonObject { ["type"] = "saved", ["path"] = path, ["xml"] = xml });
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            ReportError("Não consegui salvar. " + e.Message);
        }
    }

    /// <summary>Runs one request to the game's website and sends the answer to the screen. A failure goes to the screen as text.</summary>
    async Task AskPoe(Func<Task<JsonObject>> request)
    {
        try { PostToScreen(await request()); }
        catch (PoeException e) { PostToScreen(new JsonObject { ["type"] = "poeError", ["text"] = e.Message }); }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            PostToScreen(new JsonObject { ["type"] = "poeError", ["text"] = "Não consegui falar com o site do jogo. Veja a internet e tente de novo." });
        }
        catch (Exception e)
        {
            PostToScreen(new JsonObject { ["type"] = "poeError", ["text"] = "Algo deu errado ao falar com o site do jogo: " + e.GetType().Name + ": " + e.Message });
        }
    }

    void ReportError(string text) => PostToScreen(new JsonObject { ["type"] = "error", ["text"] = text });

    /// <summary>Sends a message to the screen. Events can come from other threads, so the send runs on the window's thread.</summary>
    void PostToScreen(JsonObject message)
    {
        if (!IsHandleCreated || IsDisposed) return;
        var json = message.ToJsonString();
        BeginInvoke(new Action(() => screen.PostJson(json)));
    }
}
