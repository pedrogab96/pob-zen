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
    readonly TradePrice tradePrice;
    readonly string? initialFile;
    GameHotkey? gameHotkey;
    readonly Shortcuts shortcuts = new(Path.Combine(DataFolder, "shortcuts.json"));
    MobalyticsSite? mobalytics;
    readonly ItemOverlay overlay = new();
    readonly WorthLabels worthLabels = new();
    readonly BookList book = new();
    bool readingScreen;
    Rectangle bookColumn; // where the book's rewards were at the last reading
    readonly ScreenWorth screenWorth = new(Path.Combine(AppContext.BaseDirectory, "screen", "catalog", "pt.json"));
    readonly TradeOverlay tradeOverlay;
    readonly TradeBrowser tradeBrowser;
    readonly Updater updater;

    public MainWindow(IEngine engine, BuildFiles files, string? initialFile, bool classic = false)
    {
        this.engine = engine;
        this.files = files;
        this.initialFile = initialFile;
        screen = classic ? new WebScreen(view) : new WebScreen(view, "app/index.html"); // the old screen stays one option away
        dialogs = new Dialogs(this);
        tradePrice = new TradePrice(message => { PostToScreen(message); tradeOverlay!.Post(message); }, Path.Combine(DataFolder, "trade"));
        tradeOverlay = new TradeOverlay(m => _ = tradePrice.SearchAsync(m.AsObject()), classic);
        tradeBrowser = new TradeBrowser(this, DataFolder,
            text => PostToScreen(new JsonObject { ["type"] = "tradeItemText", ["text"] = text }), ReportError,
            percent => PostToScreen(new JsonObject { ["type"] = "tradeZoom", ["percent"] = percent }),
            address => PostToScreen(new JsonObject { ["type"] = "tradeAddress", ["url"] = address }),
            found => PostToScreen(new JsonObject { ["type"] = "tradeListings", ["items"] = new JsonArray(found.Select(x => (JsonNode?)new JsonObject { ["id"] = x.Id, ["text"] = x.Text }).ToArray()) }));
        tradeBrowser.Rates = tradePrice.RatesAsync;
        poe = new PoeAccount(Path.Combine(DataFolder, "poe-oauth.json"), Path.Combine(DataFolder, "poe-token.bin"), Path.Combine(DataFolder, "poe-cache.json"));

        updater = new Updater(PostToScreen);

        Text = AppInfo.Title;
        ClientSize = new Size(1360, 860);
        MinimumSize = new Size(1000, 640);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(20, 22, 27);
        Controls.Add(view);

        RegisterScreenMessages();
        worthLabels.Panel.ScanKey = shortcuts[Shortcuts.Screen].ToString();
        screen.MessageReceived += router.Route;
        engine.Responded += line => PostToScreen(new JsonObject { ["type"] = "engine", ["data"] = JsonNode.Parse(line) });
        engine.Crashed += () => PostToScreen(new JsonObject { ["type"] = "engineCrashed" });

        Load += async (_, _) => await Prepare();
        HandleCreated += (_, _) => gameHotkey ??= new GameHotkey(Handle, shortcuts);
        FormClosing += (_, e) => e.Cancel = !CanDiscardChanges("Fechar mesmo assim?");
        worthLabels.Panel.Dismissed += book.Clear;
        worthLabels.Panel.ScanRequested += () => _ = ShowScreenWorth();
        worthLabels.Panel.PositionFile = Path.Combine(DataFolder, "book-list-position.txt");
        FormClosed += (_, _) => { engine.Stop(); gameHotkey?.Dispose(); overlay.Dispose(); worthLabels.Dispose(); tradeOverlay.Dispose(); tradeBrowser.Dispose(); };
    }

    protected override void WndProc(ref Message m)
    {
        base.WndProc(ref m);
        if (m.Msg != GameHotkey.WmHotkey) return;
        var action = (int)m.WParam - 1;
        if (action == Shortcuts.Screen) _ = ShowScreenWorth();
        else _ = ShowGameItem(store: action == Shortcuts.Store);
    }

    /// <summary>The shortcuts in the game: copy the item under the mouse, then show a card over the game with its price and effect
    /// or keep it in the build's item list. The game stays in front.</summary>
    async Task ShowGameItem(bool store)
    {
        var text = await GameHotkey.CopyItemAsync();
        if (text == null) { overlay.ShowItem("Nenhum item", ["Pare o mouse sobre o item e aperte o atalho de novo."]); return; }
        overlay.ShowItem(store ? "Salvando o item…" : "Lendo o item…", ["Um momento."]);
        PostToScreen(new JsonObject { ["type"] = "gameItem", ["text"] = text, ["store"] = store });
    }

    /// <summary>The screen values shortcut: reads the game's screen. The Expedition book of rune shapes gets a list beside it: scroll the book and press again to add the
    /// rewards that came into view; Esc or a walking key closes it. Elsewhere (the Ritual) the market value is written beside each item.</summary>
    async Task ShowScreenWorth()
    {
        if (readingScreen) return;
        readingScreen = true;
        worthLabels.Panel.Busy = true;
        try { await ReadScreenWorth(); }
        finally { readingScreen = false; worthLabels.Panel.Busy = false; }
    }

    async Task ReadScreenWorth()
    {
        var listed = worthLabels.Panel.Visible;
        overlay.Hide();
        worthLabels.Hide();
        var covering = listed && worthLabels.Panel.Bounds.IntersectsWith(bookColumn); // dragged over the rewards: it steps aside to let them be read
        if (covering) worthLabels.Panel.Hide();
        await Task.Delay(80); // the card and the labels must be gone before the screen is looked at
        var read = await screenWorth.ReadAsync(listed && !covering ? worthLabels.Panel.Bounds : default); // else the list stays, so it does not blink
        if (covering) worthLabels.Panel.Show();
        if (read.Problem != null) { overlay.ShowItem("Preço das recompensas", [read.Problem]); return; }
        if (read.Labels.Count == 0) { overlay.ShowItem("Nada para valorizar", ["Abra o livro de Formas Rúnicas (Expedição) ou a tela do Ritual e aperte " + shortcuts[Shortcuts.Screen] + "."]); return; }
        if (read.Rows is not { Count: > 0 } page) { worthLabels.ShowLabels(read.Area, read.Labels); return; } // no book: values beside each item
        var fits = book.Add(page);
        if (!fits && !listed) { book.Clear(); fits = book.Add(page); } // the list was not on screen: this is another book
        bookColumn = read.Column;
        worthLabels.Panel.ShowList(read.Area, read.Column, read.Column.Right, book.Rows, !fits);
    }

    static string DataFolder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OficinaDeBuilds");

    async Task Prepare()
    {
        try
        {
            await screen.StartAsync(DataFolder, Path.Combine(AppContext.BaseDirectory, "screen"));
            await tradeOverlay.StartAsync(DataFolder, Path.Combine(AppContext.BaseDirectory, "screen"));
            _ = tradePrice.WarmUp();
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
            Task.Run(updater.CheckAsync); // a newer release shows a notice; nothing happens unless the user presses the button
            if (initialFile != null) OpenBuild(initialFile, remember: false);
            else if (LastBuildPath() is { } last) OpenBuild(last, remember: false); // reopens the build of the last session, if its file is still there
            else if (LastSnapshot() is { } snap) PostToScreen(new JsonObject { ["type"] = "file", ["path"] = "", ["name"] = snap.Name, ["xml"] = snap.Xml, ["compare"] = false }); // a build imported by code or from the game
        });
        router.On("updateInstall", _ => BeginInvoke(new Action(async () => await updater.DownloadAsync())));
        router.On("updateApply", _ => BeginInvoke(new Action(() =>
        {
            if (!CanDiscardChanges("Atualizar fecha o aplicativo. Fechar mesmo assim?")) return; // the notice stays: the person can save and press the button again
            if (updater.Apply()) { session.HasUnsavedChanges = false; Close(); }
        })));
        router.On("rememberBuild", m => RememberSnapshot((string)m["name"]!, (string)m["xml"]!));
        router.On("engine", m => engine.Send(m["data"]!.ToJsonString()));
        router.On("restartEngine", _ => { engine.Stop(); engine.Start(); });
        router.On("pending", m => session.HasUnsavedChanges = (bool)m["value"]!);
        router.On("open", m => BeginInvoke(new Action(() => ChooseAndOpenBuild((bool?)m["compare"] ?? false))));
        router.On("mobalyticsFetch", m => BeginInvoke(new Action(async () => await ReadGuide((string)m["url"]!))));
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
        router.On("overlay", m => BeginInvoke(new Action(() => overlay.ShowItem((string)m["title"]!, m["lines"]!.AsArray().Select(x => (string)x!)))));
        router.On("tradeOverlay", m => BeginInvoke(new Action(() => { overlay.Hide(); tradeOverlay.ShowItem(m["item"]!, m["lines"]!.AsArray().Select(x => (string)x!)); })));
        router.On("price", m => _ = tradePrice.LookupAsync((string)m["name"]!, (string)m["baseName"]!));
        router.On("tradeSearch", m => _ = tradePrice.SearchAsync(m.AsObject()));
        router.On("tradeBounds", m => BeginInvoke(new Action(() =>
        {
            if (!(bool)m["visible"]!) { tradeBrowser.Hide(); return; }
            tradeBrowser.Show(new Rectangle((int)m["x"]!, (int)m["y"]!, (int)m["w"]!, (int)m["h"]!), (string?)m["url"]);
        })));
        router.On("tradeEffects", m => BeginInvoke(new Action(() => tradeBrowser.ShowEffects(m["items"]!.AsArray()))));
        router.On("tradeRefresh", _ => BeginInvoke(new Action(tradeBrowser.Refresh)));
        router.On("tradeNav", m => BeginInvoke(new Action(() =>
        {
            if ((string?)m["url"] is { } url) tradeBrowser.Navigate(url); else tradeBrowser.Go((string)m["action"]!);
        })));
        router.On("shortcutsGet", _ => SendShortcuts());
        router.On("shortcutSet", m => ChangeShortcut((string)m["id"]!, new((bool)m["ctrl"]!, (bool)m["alt"]!, (bool)m["shift"]!, (int)m["key"]!)));
        router.On("shortcutsReset", _ => ApplyShortcuts(shortcuts.Reset(), null));
        router.On("save", m => BeginInvoke(new Action(() => SaveBuild((string)m["name"]!, (string)m["xml"]!, (string)m["path"]!, (bool)m["ask"]!))));
    }

    void ChangeShortcut(string id, Shortcuts.Combo combo)
    {
        var action = Shortcuts.ActionOf(id);
        if (action < 0 || gameHotkey == null) return;
        var refusal = shortcuts.Refusal(action, combo)
            ?? (combo != shortcuts[action] && !gameHotkey.IsFree(combo) ? $"O Windows ou outro programa já usa {combo}. Escolha outra combinação." : null);
        if (refusal != null) { SendShortcuts(id, refusal); return; }
        ApplyShortcuts(shortcuts.Set(action, combo), id);
    }

    void ApplyShortcuts(bool saved, string? id)
    {
        gameHotkey?.Reload();
        worthLabels.Panel.ScanKey = shortcuts[Shortcuts.Screen].ToString();
        SendShortcuts(id, saved ? null : "Vale até fechar o aplicativo: não consegui gravar no disco.");
    }

    void SendShortcuts(string? id = null, string? error = null)
    {
        if (gameHotkey == null) return;
        PostToScreen(new JsonObject { ["type"] = "shortcuts", ["items"] = shortcuts.ToScreen(gameHotkey.IsFree), ["id"] = id, ["error"] = error });
    }

    bool CanDiscardChanges(string question) =>
        !session.HasUnsavedChanges || dialogs.Confirm("Há mudanças que você não salvou. " + question);

    /// <summary>With <paramref name="compare"/> the file is only read to be compared, so unsaved changes are not at risk.</summary>
    void ChooseAndOpenBuild(bool compare)
    {
        if (!compare && !CanDiscardChanges("Abrir outra build mesmo assim?")) return;
        var path = dialogs.ChooseFileToOpen(files.Folder);
        if (path != null) OpenBuild(path, compare);
    }

    void OpenBuild(string path, bool compare = false, bool remember = true)
    {
        try
        {
            path = Path.GetFullPath(path);
            var xml = BuildFiles.ReadText(path);
            if (!compare && remember) RememberBuild(path);
            PostToScreen(new JsonObject
            {
                ["type"] = "file", ["path"] = path, ["name"] = Path.GetFileNameWithoutExtension(path), ["xml"] = xml, ["compare"] = compare,
            });
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            ReportError("Não consegui ler o arquivo. " + e.Message);
        }
    }

    static string LastBuildFile => Path.Combine(DataFolder, "last-build.txt");

    static void RememberBuild(string path)
    {
        if (Environment.GetEnvironmentVariable("OFICINA_NO_RESTORE") == "1") return;
        try { Directory.CreateDirectory(DataFolder); File.WriteAllText(LastBuildFile, path); File.Delete(SnapshotFile); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // not remembering is harmless
    }

    static string SnapshotFile => Path.Combine(DataFolder, "last-build.xml");

    /// <summary>A build that has no file yet (code, game import) is kept as a copy so the next start can reopen it; it replaces the remembered file.</summary>
    static void RememberSnapshot(string name, string xml)
    {
        if (Environment.GetEnvironmentVariable("OFICINA_NO_RESTORE") == "1") return;
        try { Directory.CreateDirectory(DataFolder); File.WriteAllText(SnapshotFile, xml); File.WriteAllText(SnapshotFile + ".name", name); File.Delete(LastBuildFile); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    static (string Name, string Xml)? LastSnapshot()
    {
        if (Environment.GetEnvironmentVariable("OFICINA_NO_RESTORE") == "1") return null;
        try { return File.Exists(SnapshotFile) ? (File.Exists(SnapshotFile + ".name") ? File.ReadAllText(SnapshotFile + ".name") : "Build importada", File.ReadAllText(SnapshotFile)) : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    static string? LastBuildPath()
    {
        if (Environment.GetEnvironmentVariable("OFICINA_NO_RESTORE") == "1") return null; // the tests start with no build
        try { return File.Exists(LastBuildFile) && File.ReadAllText(LastBuildFile).Trim() is { Length: > 0 } p && File.Exists(p) ? p : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>"Salvar" writes to the file the build came from (<paramref name="path"/>); with no file it creates one in the "builds" folder next to the program. Only "Salvar como" asks where.</summary>
    void SaveBuild(string buildName, string xml, string path, bool ask)
    {
        if (ask)
        {
            var chosen = dialogs.ChooseSaveFile(files.SuggestCopyName(buildName), files.Folder);
            if (chosen == null) return;
            path = chosen;
        }
        try
        {
            if (path == "") path = BuildFiles.NewFilePath(buildName); // "Salvar" never asks; only "Salvar como" does
            BuildFiles.WriteText(path, xml);
            RememberBuild(path);
            PostToScreen(new JsonObject { ["type"] = "saved", ["path"] = path, ["name"] = Path.GetFileNameWithoutExtension(path), ["xml"] = xml });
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

    /// <summary>Reads a guide of mobalytics.gg and sends its build to the screen. A failure goes to the screen as text.</summary>
    async Task ReadGuide(string address)
    {
        try
        {
            var build = await (mobalytics ??= new MobalyticsSite(this, DataFolder)).ReadAsync(address);
            build["type"] = "mobalyticsBuild";
            build["url"] = address;
            PostToScreen(build);
        }
        catch (InvalidOperationException e) { PostToScreen(new JsonObject { ["type"] = "mobalyticsError", ["text"] = e.Message }); }
        catch (Exception e)
        {
            PostToScreen(new JsonObject { ["type"] = "mobalyticsError", ["text"] = "Não consegui ler o guia: " + e.Message });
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
