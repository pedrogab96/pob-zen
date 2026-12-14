using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Oficina.Build;
using Oficina.Engine;

namespace Oficina.Ui;

/// <summary>
/// The window. It connects the screen, the engine and the build files, and does no calculation itself.
/// Each message from the screen has one handler, registered in <see cref="RegisterScreenMessages"/>.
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
    readonly string? initialFile;

    public MainWindow(IEngine engine, BuildFiles files, string? initialFile)
    {
        this.engine = engine;
        this.files = files;
        this.initialFile = initialFile;
        screen = new WebScreen(view);
        dialogs = new Dialogs(this);

        Text = AppInfo.Title;
        ClientSize = new Size(1360, 860);
        MinimumSize = new Size(1000, 640);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(20, 22, 27);
        Controls.Add(view);

        RegisterScreenMessages();
        screen.MessageReceived += router.Route;
        engine.Responded += line => PostToScreen(new JsonObject { ["tipo"] = "motor", ["dados"] = JsonNode.Parse(line) });
        engine.Crashed += () => PostToScreen(new JsonObject { ["tipo"] = "motorCaiu" });

        Load += async (_, _) => await Prepare();
        FormClosing += (_, e) => e.Cancel = !CanDiscardChanges("Fechar mesmo assim?");
        FormClosed += (_, _) => engine.Stop();
    }

    async Task Prepare()
    {
        try
        {
            var dataFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OficinaDeBuilds");
            await screen.StartAsync(dataFolder, Path.Combine(AppContext.BaseDirectory, "screen"));
        }
        catch (WebView2RuntimeNotFoundException)
        {
            dialogs.Show("Falta o WebView2, uma parte do Windows que mostra as telas deste aplicativo.");
            Close();
        }
    }

    void RegisterScreenMessages()
    {
        router.On("telaPronta", _ =>
        {
            engine.Start();
            if (initialFile != null) OpenBuild(initialFile);
        });
        router.On("motor", m => engine.Send(m["dados"]!.ToJsonString()));
        router.On("reiniciarMotor", _ => { engine.Stop(); engine.Start(); });
        router.On("pendente", m => session.HasUnsavedChanges = (bool)m["valor"]!);
        router.On("abrir", _ => BeginInvoke(new Action(ChooseAndOpenBuild)));
        router.On("salvar", m => BeginInvoke(new Action(() => SaveCopy((string)m["nome"]!, (string)m["xml"]!))));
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
                ["tipo"] = "arquivo", ["caminho"] = path, ["nome"] = Path.GetFileNameWithoutExtension(path), ["xml"] = xml,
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
            PostToScreen(new JsonObject { ["tipo"] = "salvo", ["caminho"] = path, ["xml"] = xml });
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            ReportError("Não consegui salvar. " + e.Message);
        }
    }

    void ReportError(string text) => PostToScreen(new JsonObject { ["tipo"] = "erro", ["texto"] = text });

    /// <summary>Sends a message to the screen. Events can come from other threads, so the send runs on the window's thread.</summary>
    void PostToScreen(JsonObject message)
    {
        if (!IsHandleCreated || IsDisposed) return;
        var json = message.ToJsonString();
        BeginInvoke(new Action(() => screen.PostJson(json)));
    }
}
