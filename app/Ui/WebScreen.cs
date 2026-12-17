using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Oficina.Ui;

/// <summary>
/// Hosts the HTML screens in WebView2. It knows the page address and the message channel, and nothing about builds.
/// </summary>
sealed class WebScreen
{
    const string Origin = "https://oficina.local/";
    const string VirtualHost = "oficina.local";
    readonly WebView2 view;
    readonly string startPage;

    public event Action<JsonNode>? MessageReceived;

    public WebScreen(WebView2 view, string page = "index.html")
    {
        this.view = view;
        startPage = Origin + page;
    }

    /// <summary>Starts WebView2 and opens the first page. Throws WebView2RuntimeNotFoundException if WebView2 is missing.</summary>
    public async Task StartAsync(string userDataFolder, string screenFolder)
    {
        await view.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, userDataFolder));
        var core = view.CoreWebView2;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.SetVirtualHostNameToFolderMapping(VirtualHost, screenFolder, CoreWebView2HostResourceAccessKind.Deny);
        // Only our own pages may load; any other address is cancelled.
        core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith(Origin);
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.WebMessageReceived += (_, e) => MessageReceived?.Invoke(JsonNode.Parse(e.WebMessageAsJson)!);
        core.Navigate(startPage);
    }

    public void PostJson(string json) => view.CoreWebView2?.PostWebMessageAsJson(json);
}
