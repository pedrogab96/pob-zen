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
              note.style.cssText = 'position:absolute;left:6px;bottom:6px;z-index:50;max-width:34%;white-space:pre-line;padding:2px 8px;background:rgba(15,17,21,.92);border:1px solid #3a3f4a;border-radius:3px;font-size:12px;line-height:1.3';
              row.appendChild(note);
            }
            // Only when it changed: writing the text is itself a change the observer below sees, and would repeat forever.
            if (note.textContent !== fx.text) note.textContent = fx.text;
            note.title = fx.hint || '';
            if (note.dataset.tone !== fx.tone) { note.dataset.tone = fx.tone; note.style.color = colors[fx.tone] || colors.info; }
          };
          const mark = () => { markRows(); sortRows(); };
          const markRows = () => document.querySelectorAll('.resultset .row[data-id]').forEach(row => {
            if (getComputedStyle(row).position === 'static') row.style.position = 'relative';
            paint(row);
            paintWorth(row);
            if (row.querySelector('.oficina-copy')) return;
            const b = document.createElement('button');
            b.className = 'oficina-copy'; b.textContent = 'Copiar para o app';
            b.style.cssText = 'position:absolute;right:6px;bottom:6px;z-index:50;padding:3px 8px;background:#2f6f4f;color:#fff;border:1px solid #5fbf8f;border-radius:3px;cursor:pointer;font-size:12px';
            b.onclick = e => { e.stopPropagation(); window.chrome.webview.postMessage({ copy: row.dataset.id }); };
            row.appendChild(b);
          });
          // The price of each listing in chaos, exalted and divine: the app sends {id: {amount, currency}} and the value of each currency in divine (poe.ninja).
          const prices = {}; let worth = null;
          const NAMES = { chaos: 'Caos', exalted: 'Exalted', divine: 'Divine' };
          const fmt = n => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 1 ? 3 : n < 100 ? 2 : 0 });
          // One color per currency (text on the dark row: all of them above 7:1); rgb is for the tinted pill behind it.
          const TONES = { chaos: ['#ff9a5c', '255,154,92'], exalted: ['#ffd45e', '255,212,94'], divine: ['#8fd3ff', '143,211,255'] };
          // [{coin, text}] for the currencies the listing is not already priced in. Empty when a rate is missing.
          const equivalent = row => {
            const p = prices[row.dataset.id];
            if (!worth || !p || !(worth[p.currency] > 0)) return null;
            return Object.keys(NAMES).filter(c => c !== p.currency && worth[c] > 0).map(c => ({ coin: c, value: fmt(p.amount * worth[p.currency] / worth[c]) }));
          };
          const paintWorth = row => {
            const list = equivalent(row);
            let note = row.querySelector('.oficina-worth');
            if (list && list.length === 0) { note?.remove(); return; }
            if (!list && !prices[row.dataset.id]) { note?.remove(); return; }
            const sig = list ? list.map(x => x.coin + x.value).join('|') : 'sem';
            if (note && note.dataset.sig === sig) return;
            if (!note) {
              note = document.createElement('div');
              note.className = 'oficina-worth'; note.setAttribute('role', 'note'); note.title = 'Valor convertido com as cotações do poe.ninja';
              const price = row.querySelector('[data-field="price"], .price');
              if (price) { note.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;margin:8px 0 2px;padding:0;font-size:15px;line-height:1.3'; note.style.fontFamily = getComputedStyle(price).fontFamily; price.insertAdjacentElement('afterend', note); }
              else { note.style.cssText = 'position:absolute;left:50%;bottom:6px;transform:translateX(-50%);z-index:50;display:flex;gap:6px;font-size:15px;line-height:1.3'; row.appendChild(note); }
            }
            note.dataset.sig = sig;
            note.replaceChildren();
            if (!list) {
              note.setAttribute('aria-label', 'Sem conversão'); note.style.color = '#9aa0ab'; note.textContent = 'Sem conversão'; note.title = 'Cotação indisponível agora (poe.ninja) para ' + prices[row.dataset.id].currency;
              return;
            }
            note.setAttribute('aria-label', 'Equivale a ' + list.map(x => x.value + ' ' + NAMES[x.coin]).join(' e '));
            const lead = document.createElement('span');
            lead.textContent = '≈'; lead.style.cssText = 'color:#b8b0a0'; lead.setAttribute('aria-hidden', 'true');
            note.appendChild(lead);
            for (const x of list) {
              const chip = document.createElement('span');
              const [color, rgb] = TONES[x.coin];
              chip.style.cssText = 'display:inline-flex;align-items:baseline;gap:5px;white-space:nowrap;padding:3px 10px;border-radius:12px;color:' + color + ';background:rgba(' + rgb + ',.14);border:1px solid rgba(' + rgb + ',.55)';
              const value = document.createElement('strong');
              value.textContent = x.value; value.style.cssText = 'font-weight:700';
              const name = document.createElement('span');
              name.textContent = NAMES[x.coin];
              chip.append(value, name);
              note.appendChild(chip);
            }
          };
          // Sorting the rows by what they would change in the build. Only the order they are SHOWN in changes (CSS "order"): the site's own page is not rearranged,
          // so it keeps working. Rows with no number (not compared yet, or not comparable) stay at the end, in the site's order.
          const SORTS = { site: 'Ordem do site', gain: 'Maior ganho de DPS + EHP juntos', damage: 'Maior ganho de DPS', ehp: 'Maior ganho de EHP' };
          let sortBy = 'site';
          // The site shows 10 listings and a "Load More" button, up to 100 for a search ("Showing 100 results (1192 matched)"). The bar says how many are
          // shown, and its button presses the site's own button until the rest is in: one press at a time, waiting for the rows, so the site's limit is not pushed.
          let loading = false, stopLoad = false, failNote = '', failAt = -1;
          const rowCount = () => document.querySelectorAll('.resultset .row[data-id]').length;
          const pause = ms => new Promise(r => setTimeout(r, ms));
          const showMore = () => {
            const state = document.querySelector('.oficina-more-state'), button = document.querySelector('.oficina-more'); if (!state || !button) return;
            const x = rowCount(), m = /showing\s+([\d.,]+)\s+results?\s*\(([\d.,]+)\s+matched\)/i.exec(document.querySelector('.row-total')?.innerText ?? '');
            const n = m ? +m[1].replace(/\D/g, '') : 0, total = m ? +m[2].replace(/\D/g, '') : 0;
            const left = !!document.querySelector('.load-more-btn') && (n ? x < n : true);
            const fail = failAt === x ? failNote : '';
            let text, label = '';
            if (loading) { text = 'Carregando… ' + x + (n ? ' de ' + n : '') + ' anúncios'; label = 'Parar'; }
            else if (left) { text = 'Mostrando ' + x + (n ? ' de ' + n : '') + ' anúncios' + fail; label = n ? 'Carregar os outros ' + (n - x) : 'Carregar mais'; }
            else text = x + ' anúncios carregados' + (total > x ? ' · o site mostra no máximo ' + n + ' por busca e há ' + total.toLocaleString('pt-BR') + '. Refine os filtros para ver os outros.' : '');
            if (state.textContent !== text) state.textContent = text;
            state.setAttribute('aria-live', loading ? 'off' : 'polite'); // the count changes every second while loading: it is read once, at the end
            button.hidden = !label;
            if (label && button.textContent !== label) button.textContent = label;
          };
          const loadAll = async () => {
            loading = true; stopLoad = false; failNote = ''; showMore();
            let last = rowCount();
            try {
              for (;;) {
                if (stopLoad) { failNote = ' (parado)'; break; }
                let next = document.querySelector('.load-more-btn');
                if (!next || next.offsetParent === null) break;
                // The button is off ("Loading...") while the site brings a page: a press then does nothing, so wait for it to come back.
                const wait0 = Date.now();
                while (next && next.disabled && Date.now() - wait0 < 15000 && !stopLoad) { await pause(200); next = document.querySelector('.load-more-btn'); }
                if (stopLoad) continue;
                if (!next) break;
                if (next.disabled) { failNote = ' (o site não respondeu, tente de novo)'; break; }
                next.click();
                const t0 = Date.now();
                while (rowCount() === last && document.querySelector('.load-more-btn') && Date.now() - t0 < 8000 && !stopLoad) await pause(200);
                const now = rowCount();
                if (now === last) { if (document.querySelector('.load-more-btn') && !stopLoad) failNote = ' (o site não respondeu, tente de novo)'; break; }
                last = now; showMore();
                await pause(600);
              }
            } finally { loading = false; failAt = rowCount(); showMore(); }
          };
          const sortRows = () => {
            const set = document.querySelector('.resultset'); if (!set) return;
            let bar = document.querySelector('.oficina-sort');
            if (!bar || !set.parentElement.contains(bar)) {
              bar?.remove();
              bar = document.createElement('div'); bar.className = 'oficina-sort';
              bar.style.cssText = 'display:flex;align-items:center;justify-content:flex-end;gap:8px;position:sticky;top:0;z-index:60;padding:6px 10px;background:rgba(15,17,21,.95);border-bottom:1px solid #3a3f4a;color:#d8d3c4;font-size:14px';
              const state = document.createElement('span'); state.className = 'oficina-more-state'; state.setAttribute('role', 'status');
              state.style.cssText = 'margin-right:auto;color:#b8b0a0;font-size:13px';
              const more = document.createElement('button'); more.type = 'button'; more.className = 'oficina-more'; more.hidden = true;
              more.title = 'Aperta o "Load More" do site por você, uma página por vez, até carregar o que ele mostra. Aperte de novo para parar.';
              more.style.cssText = 'padding:4px 10px;background:#2f6f4f;color:#fff;border:1px solid #5fbf8f;border-radius:3px;cursor:pointer;font-size:14px';
              more.onclick = () => { if (loading) stopLoad = true; else loadAll(); };
              const text = document.createElement('label'); text.textContent = 'Ordenar por'; text.htmlFor = 'oficina-sort-pick';
              const pick = document.createElement('select'); pick.id = 'oficina-sort-pick';
              pick.style.cssText = 'padding:4px 8px;background:#1a1d23;color:#f0e9d6;border:1px solid #5a5f6a;border-radius:3px;font-size:14px';
              for (const [key, label] of Object.entries(SORTS)) { const o = document.createElement('option'); o.value = key; o.textContent = label; pick.appendChild(o); }
              pick.value = sortBy; pick.onchange = () => { sortBy = pick.value; sortRows(); };
              bar.append(state, more, text, pick);
              set.parentElement.insertBefore(bar, set);
            }
            showMore();
            const rows = [...set.querySelectorAll('.row[data-id]')];
            const sorted = sortBy !== 'site';
            set.style.display = sorted ? 'flex' : ''; set.style.flexDirection = sorted ? 'column' : '';
            [...set.children].forEach(c => { if (!c.matches('.row[data-id]')) c.style.order = sorted ? '100000' : ''; });
            if (!sorted) { rows.forEach(r => { if (r.style.order) r.style.order = ''; }); return; }
            const value = r => { const v = effects[r.dataset.id]?.[sortBy]; return typeof v === 'number' ? v : null; };
            const ranked = rows.map((r, i) => ({ r, i, v: value(r) })).sort((a, b) => (a.v === null) - (b.v === null) || (b.v ?? 0) - (a.v ?? 0) || a.i - b.i);
            ranked.forEach((x, n) => { const o = String(n + 1); if (x.r.style.order !== o) x.r.style.order = o; });
          };
          window.__oficinaPrices = (list, rates) => { Object.assign(prices, list); if (rates) worth = rates; mark(); };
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
    /// <summary>The value of one unit of each currency in divine, to show every price in chaos, exalted and divine. Without it the prices stay as the sellers wrote them.</summary>
    public Func<Task<Dictionary<string, double>?>>? Rates { get; set; }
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

    /// <summary>Hands the price of each listing, and the rates to convert it, to the page.</summary>
    async Task ShowPrices(JsonObject prices)
    {
        if (prices.Count == 0 || Rates == null || view?.CoreWebView2 is not { } core) return;
        Dictionary<string, double>? worth = null;
        try { worth = await Rates(); } catch { /* no rates now: the rows say so instead of showing nothing */ }
        var rates = new JsonObject();
        foreach (var (coin, value) in worth ?? new()) rates[coin] = value;
        _ = core.ExecuteScriptAsync("window.__oficinaPrices && window.__oficinaPrices(" + prices.ToJsonString() + "," + (worth == null ? "null" : rates.ToJsonString()) + ")");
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
            var prices = new JsonObject();
            foreach (var entry in json?["result"]?.AsArray() ?? [])
            {
                var id = (string?)entry?["id"];
                var item = entry?["item"];
                if (id == null || item == null) continue;
                if (listings.Count > 500) listings.Clear();
                listings[id] = item.DeepClone();
                loaded.Add(id);
                if (entry?["listing"]?["price"] is { } price && price["amount"] != null && price["currency"] != null)
                    prices[id] = new JsonObject { ["amount"] = price["amount"]!.DeepClone(), ["currency"] = price["currency"]!.DeepClone() };
            }
            SendListings(loaded);
            await ShowPrices(prices);
        }
        catch { /* a listing that cannot be read just has no copy button result */ }
    }
}
