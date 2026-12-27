using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Oficina.Ui;

/// <summary>
/// Reads a build guide of mobalytics.gg. The site refuses plain requests, so the page is opened in a hidden browser
/// and the data the page itself carries is read from it. Nothing is signed in, clicked or sent.
/// </summary>
sealed class MobalyticsSite(Control parent, string dataFolder)
{
    // The build data of the page: variants with equipment, passives and gems. Addresses of pictures and ads are left out.
    const string Read = """
        (() => {
          const q = window.__PRELOADED_STATE__?.poe2State?.apollo?.graphqlV2?.queries?.find(x => String(x.queryKey?.[0]).includes('document-page'));
          const doc = q?.state?.data?.[0]?.game?.documents?.userGeneratedDocumentBySlug?.data;
          if (!doc?.data) return null;
          const tag = group => doc.tags?.data?.find(t => t.groupSlug === group)?.name ?? null;
          const titles = {};
          const walk = o => { if (!o || typeof o !== 'object') return; if (o.title && o.childrenIds && o.id !== undefined) titles[o.id] = o.title; Object.values(o).forEach(walk); };
          walk(doc.content);
          const strip = o => Array.isArray(o) ? o.map(strip) : o && typeof o === 'object'
            ? Object.fromEntries(Object.entries(o).filter(([k]) => !/url$|request$|^priority/i.test(k)).map(([k, v]) => [k, strip(v)])) : o;
          const variants = doc.data.buildVariants?.values ?? [];
          return { name: doc.data.name, class: tag('class'), ascendancy: tag('ascendancy'), code: doc.data.pobCode || null,
            variants: variants.map((v, i) => ({ id: String(v.id), title: titles[v.id] || 'Variante ' + (i + 1),
              data: strip({ equipment: v.equipment, passiveTree: v.passiveTree, skillGems: v.skillGems }) })) };
        })()
        """;

    bool busy;

    /// <summary>Only guide pages of the site are opened.</summary>
    public static bool IsGuide(string address) => Uri.TryCreate(address, UriKind.Absolute, out var u) && IsSite(u) && u.AbsolutePath.StartsWith("/poe-2/");

    static bool IsSite(Uri u) => u.Scheme == Uri.UriSchemeHttps && u.Host is "mobalytics.gg" or "www.mobalytics.gg";

    /// <summary>Returns the build of the page, or throws with the text to show to the person.</summary>
    public async Task<JsonObject> ReadAsync(string address)
    {
        if (!IsGuide(address)) throw new InvalidOperationException("Cole o endereço de uma build de Path of Exile 2 do Mobalytics (https://mobalytics.gg/poe-2/…).");
        if (busy) throw new InvalidOperationException("Ainda estou lendo o guia anterior.");
        busy = true;
        var view = new WebView2 { Visible = false };
        try
        {
            parent.Controls.Add(view);
            await view.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, Path.Combine(dataFolder, "mobalytics")));
            var core = view.CoreWebView2;
            core.IsMuted = true;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.AreDefaultScriptDialogsEnabled = false;
            core.NavigationStarting += (_, e) => e.Cancel = !(Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) && IsSite(u));
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.DownloadStarting += (_, e) => e.Cancel = true;
            core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            core.Navigate(address);
            // The data is in the page as soon as it arrives; a check of the site in front of it can take a few seconds.
            for (var tries = 0; tries < 60; tries++)
            {
                await Task.Delay(500);
                if (view.IsDisposed) break;
                if (JsonNode.Parse(await core.ExecuteScriptAsync(Read)) is JsonObject build) return build;
            }
            throw new InvalidOperationException("Não achei a build nessa página. Confira o endereço e a internet, e tente de novo.");
        }
        finally
        {
            parent.Controls.Remove(view);
            view.Dispose();
            busy = false;
        }
    }
}
