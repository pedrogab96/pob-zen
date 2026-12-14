using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Oficina;

static class Programa
{
    [STAThread]
    static int Main(string[] args)
    {
        if (args is ["--motor"]) return Motor.Hospedar();
        ApplicationConfiguration.Initialize();
        Application.Run(new Janela(args.FirstOrDefault()));
        return 0;
    }
}

sealed class Janela : Form
{
    const string Titulo = "Oficina de Builds";
    const string Filtro = "Build do Path of Building (*.xml)|*.xml";
    readonly WebView2 web = new() { Dock = DockStyle.Fill };
    readonly Motor motor = new();
    readonly string? arquivoInicial;
    string? original;   // arquivo aberto: esta versão nunca grava em cima dele
    bool pendente;      // há mudança sem salvar

    public Janela(string? arquivo)
    {
        arquivoInicial = arquivo;
        Text = Titulo;
        ClientSize = new Size(1360, 860);
        MinimumSize = new Size(1000, 640);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(20, 22, 27);
        Controls.Add(web);
        motor.Resposta += linha => NaTela(new JsonObject { ["tipo"] = "motor", ["dados"] = JsonNode.Parse(linha) });
        motor.Caiu += () => NaTela(new JsonObject { ["tipo"] = "motorCaiu" });
        Load += async (_, _) => await Preparar();
        FormClosing += (_, e) => e.Cancel = !PodeDescartar("Fechar mesmo assim?");
        FormClosed += (_, _) => motor.Parar();
    }

    async Task Preparar()
    {
        try
        {
            var dados = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OficinaDeBuilds");
            await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, dados));
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show(this, "Falta o WebView2, uma parte do Windows que mostra as telas deste aplicativo.", Titulo);
            Close();
            return;
        }
        var c = web.CoreWebView2;
        c.Settings.AreDevToolsEnabled = false;
        c.Settings.IsStatusBarEnabled = false;
        c.SetVirtualHostNameToFolderMapping("oficina.local", Path.Combine(AppContext.BaseDirectory, "tela"), CoreWebView2HostResourceAccessKind.Deny);
        c.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith("https://oficina.local/");
        c.NewWindowRequested += (_, e) => e.Handled = true;
        c.WebMessageReceived += (_, e) => Receber(JsonNode.Parse(e.WebMessageAsJson)!);
        c.Navigate("https://oficina.local/index.html");
    }

    void Receber(JsonNode m)
    {
        switch ((string?)m["tipo"])
        {
            case "telaPronta":
                motor.Iniciar();
                if (arquivoInicial != null) Abrir(arquivoInicial);
                break;
            case "motor": motor.Pedir(m["dados"]!.ToJsonString()); break;
            case "reiniciarMotor": motor.Parar(); motor.Iniciar(); break;
            case "pendente": pendente = (bool)m["valor"]!; break;
            case "abrir": BeginInvoke(EscolherArquivo); break;
            case "salvar": BeginInvoke(() => Salvar((string)m["nome"]!, (string)m["xml"]!)); break;
        }
    }

    static string PastaDeBuilds()
    {
        var p = Path.Combine(AppContext.BaseDirectory, "builds");
        return Directory.Exists(p) ? p : "";
    }

    static string NomeDaCopia(string nome)
    {
        nome = Regex.Replace(nome, @" - editada( \d+)?$", "");
        for (var i = 1; ; i++)
        {
            var copia = $"{nome} - editada{(i > 1 ? " " + i : "")}.xml";
            if (!File.Exists(Path.Combine(PastaDeBuilds(), copia))) return copia;
        }
    }

    bool PodeDescartar(string pergunta) => !pendente || MessageBox.Show(this, "Há mudanças que você não salvou. " + pergunta, Titulo,
        MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;

    void EscolherArquivo()
    {
        if (!PodeDescartar("Abrir outra build mesmo assim?")) return;
        using var d = new OpenFileDialog { Title = "Abrir build", Filter = Filtro, InitialDirectory = PastaDeBuilds() };
        if (d.ShowDialog(this) == DialogResult.OK) Abrir(d.FileName);
    }

    void Abrir(string caminho)
    {
        try
        {
            caminho = Path.GetFullPath(caminho);
            var xml = File.ReadAllText(caminho).Replace("\r\n", "\n"); // o PoB lê em modo texto
            NaTela(new JsonObject { ["tipo"] = "arquivo", ["caminho"] = caminho, ["nome"] = Path.GetFileNameWithoutExtension(caminho), ["xml"] = xml });
            original = caminho;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Erro("Não consegui ler o arquivo. " + e.Message); }
    }

    void Salvar(string nome, string xml)
    {
        using var d = new SaveFileDialog { Title = "Salvar cópia da build", Filter = Filtro, InitialDirectory = PastaDeBuilds(), FileName = NomeDaCopia(nome) };
        if (d.ShowDialog(this) != DialogResult.OK) return;
        if (string.Equals(Path.GetFullPath(d.FileName), original, StringComparison.OrdinalIgnoreCase))
        {
            Erro("Esse é o arquivo que você abriu. Escolha outro nome: esta versão só salva em cópia.");
            return;
        }
        try
        {
            File.WriteAllText(d.FileName, xml);
            NaTela(new JsonObject { ["tipo"] = "salvo", ["caminho"] = d.FileName, ["xml"] = xml });
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Erro("Não consegui salvar. " + e.Message); }
    }

    void Erro(string texto) => NaTela(new JsonObject { ["tipo"] = "erro", ["texto"] = texto });

    void NaTela(JsonObject m)
    {
        if (!IsHandleCreated || IsDisposed) return;
        var json = m.ToJsonString();
        BeginInvoke(() => web.CoreWebView2?.PostWebMessageAsJson(json));
    }
}
