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
          // What each listing would change in the open build: the app sends {id: {text, tone}}, the page writes it on the row.
          const effects = {}, colors = { better: '#7be0a4', worse: '#ff8a8a', mixed: '#f0d37a', same: '#c9ccd3', info: '#9aa0ab' };
          const paint = row => {
            const fx = effects[row.dataset.id] || { text: 'Calculando efeito…', tone: 'info' };
            let note = row.querySelector('.oficina-effect');
            if (!note) {
              note = document.createElement('div');
              note.className = 'oficina-effect'; note.setAttribute('role', 'status');
              note.style.cssText = 'position:absolute;left:6px;bottom:6px;z-index:50;max-width:30%;padding:3px 8px;background:rgba(15,17,21,.92);border:1px solid #3a3f4a;border-radius:3px;font-size:12px;line-height:1.3';
              row.appendChild(note);
            }
            // Only when it changed: writing the text is itself a change the observer below sees, and would repeat forever.
            if (note.textContent !== fx.text) note.textContent = fx.text;
            if (note.dataset.tone !== fx.tone) { note.dataset.tone = fx.tone; note.style.color = colors[fx.tone] || colors.info; }
          };
          const mark = () => document.querySelectorAll('.resultset .row[data-id]').forEach(row => {
            if (getComputedStyle(row).position === 'static') row.style.position = 'relative';
            paint(row);
            if (row.querySelector('.oficina-copy')) return;
            const b = document.createElement('button');
            b.className = 'oficina-copy'; b.textContent = 'Copiar para o app';
            b.style.cssText = 'position:absolute;right:6px;bottom:6px;z-index:50;padding:3px 8px;background:#2f6f4f;color:#fff;border:1px solid #5fbf8f;border-radius:3px;cursor:pointer;font-size:12px';
            b.onclick = e => { e.stopPropagation(); window.chrome.webview.postMessage({ copy: row.dataset.id }); };
            row.appendChild(b);
          });
          window.__oficinaEffects = list => { for (const fx of list) effects[fx.id] = fx; mark(); };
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
    readonly Action<IReadOnlyList<(string Id, string Text)>> onListings;
    readonly Dictionary<string, JsonNode> listings = new();
    WebView2? view;
    string? pendingUrl;

    public TradeBrowser(Control parent, string dataFolder, Action<string> onCopied, Action<string> onProblem, Action<int> onZoom, Action<string> onAddress,
        Action<IReadOnlyList<(string Id, string Text)>> onListings)
    {
        this.parent = parent;
        this.dataFolder = dataFolder;
        this.onCopied = onCopied;
        this.onProblem = onProblem;
        this.onZoom = onZoom;
        this.onAddress = onAddress;
        this.onListings = onListings;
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

    /// <summary>Writes the effect of each listing on its row (a JSON list of {id, text, tone}).</summary>
    public void ShowEffects(JsonArray effects)
    {
        if (view?.CoreWebView2 is { } core) _ = core.ExecuteScriptAsync("window.__oficinaEffects && window.__oficinaEffects(" + effects.ToJsonString() + ")");
    }

    /// <summary>Sends the listings now on the page again, for the effect to be worked out with the build as it is now.</summary>
    public async void Refresh()
    {
        var core = view?.CoreWebView2;
        if (core == null) return;
        try
        {
            var shown = JsonNode.Parse(await core.ExecuteScriptAsync("JSON.stringify([...document.querySelectorAll('.resultset .row[data-id]')].map(r => r.dataset.id))"))?.GetValue<string>();
            var ids = JsonNode.Parse(shown ?? "[]")!.AsArray().Select(x => (string?)x).Where(x => x != null).ToList();
            SendListings(ids!);
        }
        catch { /* the page is not ready: the listings are sent when the site loads them */ }
    }

    void SendListings(IEnumerable<string> ids)
    {
        var found = new List<(string Id, string Text)>();
        foreach (var id in ids)
            if (listings.TryGetValue(id, out var item) && TradeItemText.From(item) is { } text) found.Add((id, text));
        if (found.Count > 0) onListings(found);
    }

    public void Dispose() => view?.Dispose();

    void Configure(CoreWebView2 core)
    {
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith("https://");
        core.SourceChanged += (_, _) => onAddress(core.Source);
        core.NewWindowRequested += (_, e) => { e.Handled = true; if (e.Uri.StartsWith("https://")) core.Navigate(e.Uri); };
        core.AddWebResourceRequestedFilter("https://*/api/trade*/fetch/*", CoreWebView2WebResourceContext.All); // any address of the site (www.pathofexile.com, pathofexile2.com, regions) and either api name
        core.WebResourceResponseReceived += (_, e) => Remember(e.Response);
        core.AddScriptToExecuteOnDocumentCreatedAsync(AddButton);
        core.WebMessageReceived += (_, e) =>
        {
            var id = (string?)JsonNode.Parse(e.WebMessageAsJson)?["copy"];
            if (id == null) return;
            string? text = null;
            try { text = listings.TryGetValue(id, out var item) ? TradeItemText.From(item) : null; }
            catch (Exception) { text = null; } // an item shape that is not understood is told to the person, not swallowed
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
            var loaded = new List<string>();
            foreach (var entry in json?["result"]?.AsArray() ?? [])
            {
                var id = (string?)entry?["id"];
                var item = entry?["item"];
                if (id == null || item == null) continue;
                if (listings.Count > 500) listings.Clear();
                listings[id] = item.DeepClone();
                loaded.Add(id);
            }
            SendListings(loaded);
        }
        catch { /* a listing that cannot be read just has no copy button result */ }
    }
}
