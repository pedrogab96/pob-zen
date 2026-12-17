using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Oficina.Ui;

/// <summary>
/// The trade site of the game inside the app. It sits over the main screen where the "Trade" tab leaves room.
/// It remembers the listings the site itself loads, and a button added to each listing sends one of them to the app as item text.
/// </summary>
sealed class TradeBrowser
{
    const string Site = "https://www.pathofexile.com/";
    const string AddButton = """
        (() => {
          if (window.__oficina) return; window.__oficina = true;
          const mark = () => document.querySelectorAll('.resultset .row[data-id]').forEach(row => {
            if (row.querySelector('.oficina-copy')) return;
            const b = document.createElement('button');
            b.className = 'oficina-copy'; b.textContent = 'Copiar para o app';
            b.style.cssText = 'position:absolute;right:6px;bottom:6px;z-index:50;padding:3px 8px;background:#2f6f4f;color:#fff;border:1px solid #5fbf8f;border-radius:3px;cursor:pointer;font-size:12px';
            b.onclick = e => { e.stopPropagation(); window.chrome.webview.postMessage({ copy: row.dataset.id }); };
            if (getComputedStyle(row).position === 'static') row.style.position = 'relative';
            row.appendChild(b);
          });
          new MutationObserver(mark).observe(document, { childList: true, subtree: true });
          mark();
        })();
        """;

    readonly Control parent;
    readonly string dataFolder;
    readonly Action<string> onCopied;
    readonly Action<string> onProblem;
    readonly Action<int> onZoom;
    readonly Action<string> onAddress;
    readonly Dictionary<string, JsonNode> listings = new();
    WebView2? view;
    string? pendingUrl;

    public TradeBrowser(Control parent, string dataFolder, Action<string> onCopied, Action<string> onProblem, Action<int> onZoom, Action<string> onAddress)
    {
        this.parent = parent;
        this.dataFolder = dataFolder;
        this.onCopied = onCopied;
        this.onProblem = onProblem;
        this.onZoom = onZoom;
        this.onAddress = onAddress;
    }

    /// <summary>Shows the browser inside this rectangle (window pixels), starting it the first time.</summary>
    public async void Show(Rectangle bounds, string? url = null)
    {
        if (url != null) pendingUrl = url;
        if (view == null)
        {
            view = new WebView2 { Visible = false };
            parent.Controls.Add(view);
            await view.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, dataFolder));
            Configure(view.CoreWebView2);
            view.CoreWebView2.Navigate(pendingUrl ?? Site + "trade2/search/poe2");
            pendingUrl = null;
        }
        else if (pendingUrl != null && view.CoreWebView2 != null)
        {
            view.CoreWebView2.Navigate(pendingUrl);
            pendingUrl = null;
        }
        view.Bounds = bounds;
        view.Visible = true;
        view.BringToFront();
    }

    public void Hide() { if (view != null) view.Visible = false; }

    public void Navigate(string url) { if (view?.CoreWebView2 != null) view.CoreWebView2.Navigate(url); else pendingUrl = url; }

    public void Go(string action)
    {
        var core = view?.CoreWebView2;
        if (core == null) return;
        if (action == "back" && core.CanGoBack) core.GoBack();
        else if (action == "forward" && core.CanGoForward) core.GoForward();
        else if (action == "reload") core.Reload();
        else if (action == "zoomIn") view!.ZoomFactor = Math.Min(3, Math.Round(view.ZoomFactor + 0.1, 1));
        else if (action == "zoomOut") view!.ZoomFactor = Math.Max(0.3, Math.Round(view.ZoomFactor - 0.1, 1));
        else if (action == "zoomReset") view!.ZoomFactor = 1;
        if (action.StartsWith("zoom")) onZoom((int)Math.Round(view!.ZoomFactor * 100));
    }

    public void Dispose() => view?.Dispose();

    void Configure(CoreWebView2 core)
    {
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith("https://");
        core.SourceChanged += (_, _) => onAddress(core.Source);
        core.NewWindowRequested += (_, e) => { e.Handled = true; if (e.Uri.StartsWith("https://")) core.Navigate(e.Uri); };
        core.AddWebResourceRequestedFilter(Site + "api/trade2/fetch/*", CoreWebView2WebResourceContext.All);
        core.WebResourceResponseReceived += (_, e) => Remember(e.Response);
        core.AddScriptToExecuteOnDocumentCreatedAsync(AddButton);
        core.WebMessageReceived += (_, e) =>
        {
            var id = (string?)JsonNode.Parse(e.WebMessageAsJson)?["copy"];
            if (id == null) return;
            var text = listings.TryGetValue(id, out var item) ? TradeItemText.From(item) : null;
            if (text == null) onProblem("Não achei os dados deste anúncio. Atualize a busca no navegador e tente de novo.");
            else onCopied(text);
        };
    }

    async void Remember(CoreWebView2WebResourceResponseView response)
    {
        try
        {
            if (response.StatusCode != 200) return;
            var json = JsonNode.Parse(await new StreamReader(await response.GetContentAsync()).ReadToEndAsync());
            foreach (var entry in json?["result"]?.AsArray() ?? [])
            {
                var id = (string?)entry?["id"];
                var item = entry?["item"];
                if (id == null || item == null) continue;
                if (listings.Count > 500) listings.Clear();
                listings[id] = item.DeepClone();
            }
        }
        catch { /* a listing that cannot be read just has no copy button result */ }
    }
}
