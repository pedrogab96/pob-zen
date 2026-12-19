using Oficina.Build;
using Oficina.Engine;
using Oficina.Ui;

namespace Oficina;

/// <summary>Name shown in the title bar and in dialogs.</summary>
static class AppInfo
{
    public const string Title = "Oficina de Builds";
}

static class Program
{
    /// <summary>
    /// Entry point. With the engine argument, this process runs the engine; otherwise it opens the window.
    /// This is the only place that chooses the concrete classes (composition root).
    /// </summary>
    [STAThread]
    static int Main(string[] args)
    {
        if (args is [EngineProcess.EngineArgument]) return EngineHost.Run();
        EngineFiles.ApplyWaiting(); // a tested new engine comes in here, before anything uses the engine folder
        ApplicationConfiguration.Initialize();
        // --classic opens the previous screen, kept until every area exists in the new one.
        Application.Run(new MainWindow(new EngineProcess(), new BuildFiles(), args.FirstOrDefault(a => !a.StartsWith("--")), args.Contains("--classic")));
        return 0;
    }
}
