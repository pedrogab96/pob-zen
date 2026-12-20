using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Oficina.Ui;

/// <summary>
/// Market price of a unique item, from the game's public trade site (no account, no key). It is a market estimate, not an engine number.
/// One lookup = one search + one fetch of the 10 cheapest listings. The site limits requests, so calls are spaced, a "wait" answer
/// is obeyed, and each answer is kept for ten minutes. Prices in other currencies are turned into divine with poe.ninja's rates.
/// </summary>
sealed class TradePrice(Action<JsonObject> post, string folder)
{
    const string Trade = "https://www.pathofexile.com/api/trade2/";
    const string Rates = "https://poe.ninja/poe2/api/economy/exchange/current/overview?type=Currency&league=";
    static readonly TimeSpan Keep = TimeSpan.FromMinutes(10), Gap = TimeSpan.FromMilliseconds(2200), Fresh = TimeSpan.FromDays(1);
    const int Listings = 10, Shown = 20, FetchAtOnce = 10;

    readonly HttpClient http = Client();
    readonly SemaphoreSlim turn = new(1, 1);
    readonly Dictionary<string, (DateTime at, JsonObject answer)> kept = new();
    DateTime lastSearch = DateTime.MinValue, blockedUntil = DateTime.MinValue;
    string? league;
    Dictionary<string, List<(string id, string type, bool local)>>? stats;
    HashSet<string>? gearBases;

    static HttpClient Client()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("OficinaDeBuilds/1.0");
        return client;
    }

    public async Task LookupAsync(string name, string type)
    {
        var key = name + "|" + type;
        var answer = new JsonObject { ["type"] = "price", ["key"] = key };
        await turn.WaitAsync();
        try
        {
            if (kept.TryGetValue(key, out var old) && DateTime.UtcNow - old.at < Keep) { post(Merge(answer, old.answer)); return; }
            var result = await Ask(name, type);
            if (result["error"] == null) kept[key] = (DateTime.UtcNow, result);
            post(Merge(answer, result));
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            answer["error"] = Failure(e);
            post(answer);
        }
        finally { turn.Release(); }
    }

    static string Failure(Exception e) => e is HttpRequestException { StatusCode: not null }
        ? "O site do jogo não achou esse item. O preço não está disponível."
        : "Sem internet ou o site do jogo não respondeu. O preço não está disponível agora.";

    /// <summary>The search window: the first 20 listings of an item, filtered by the affixes the person kept. spec = key, name, baseName, rarity, filters [{text, min, max}].</summary>
    public async Task SearchAsync(JsonObject spec)
    {
        var answer = new JsonObject { ["type"] = "tradeResult", ["key"] = (string)spec["key"]! };
        await turn.WaitAsync();
        try { post(Merge(answer, await Find(spec))); }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            answer["error"] = Failure(e);
            post(answer);
        }
        finally { turn.Release(); }
    }

    async Task<JsonObject> Find(JsonObject spec)
    {
        var wait = blockedUntil - DateTime.UtcNow;
        if (wait > TimeSpan.Zero) return Error($"O site do jogo pediu para esperar. Tente de novo em {(int)wait.TotalSeconds + 1} segundos.");
        if (await Lists() is { } problem) return Error(problem);
        var gear = gearBases.Contains((string)spec["baseName"]!);

        var filters = new JsonArray();
        var missing = new JsonArray();
        foreach (var line in spec["filters"]!.AsArray())
        {
            var text = (string)line!["text"]!;
            if (!StatId(text, gear, out var id)) { missing.Add(text); continue; }
            var value = new JsonObject();
            if (line["min"] is { } min) value["min"] = min.DeepClone();
            if (line["max"] is { } max) value["max"] = max.DeepClone();
            filters.Add(new JsonObject { ["id"] = id, ["value"] = value, ["disabled"] = false });
        }
        var query = new JsonObject { ["status"] = new JsonObject { ["option"] = (string?)spec["status"] ?? "online" } };
        if ((bool?)spec["useBase"] != false) query["type"] = (string)spec["baseName"]!;
        if ((string?)spec["rarity"] == "UNIQUE") query["name"] = (string)spec["name"]!;
        var kind = new JsonObject();
        if ((string?)spec["rarityOption"] is { } rarity and not "any") kind["rarity"] = new JsonObject { ["option"] = rarity };
        if ((bool?)spec["useBase"] == false && (string?)spec["category"] is { } category) kind["category"] = new JsonObject { ["option"] = category };
        if (spec["quality"] is JsonObject quality && quality.Count > 0) kind["quality"] = quality.DeepClone(); // "Item Quality" is a type filter of the site
        var level = new JsonObject();
        if (spec["levelMin"] is { } levelMin) level["min"] = levelMin.DeepClone();
        if (spec["levelMax"] is { } levelMax) level["max"] = levelMax.DeepClone();
        if (level.Count > 0) kind["ilvl"] = level;
        var shield = new JsonObject();
        if (spec["shieldMin"] is { } shieldMin) shield["min"] = shieldMin.DeepClone();
        if (spec["shieldMax"] is { } shieldMax) shield["max"] = shieldMax.DeepClone();
        var sale = new JsonObject();
        if ((string?)spec["listedOption"] is { } listed and not "any") sale["indexed"] = new JsonObject { ["option"] = listed };
        if ((string?)spec["currencyOption"] is { } payIn and not "any") sale["price"] = new JsonObject { ["option"] = payIn };
        var groups = new JsonObject();
        if (kind.Count > 0) groups["type_filters"] = new JsonObject { ["filters"] = kind };
        var gearFilters = new JsonObject();
        if (shield.Count > 0) gearFilters["es"] = shield;
        // weapon figures, each { min, max }: dps, pdps, edps, crit, aps
        if (spec["weapon"] is JsonObject weapon)
            foreach (var key in new[] { "dps", "pdps", "edps", "crit", "aps" })
                if (weapon[key] is JsonObject range && range.Count > 0) gearFilters[key] = range.DeepClone();
        if (gearFilters.Count > 0) groups["equipment_filters"] = new JsonObject { ["filters"] = gearFilters };
        if ((bool?)spec["corrupted"] is { } corrupted) groups["misc_filters"] = new JsonObject { ["filters"] = new JsonObject { ["corrupted"] = new JsonObject { ["option"] = corrupted ? "true" : "false" } } };
        if (sale.Count > 0) groups["trade_filters"] = new JsonObject { ["filters"] = sale };
        if (groups.Count > 0) query["filters"] = groups;
        if (filters.Count > 0) query["stats"] = new JsonArray(new JsonObject { ["type"] = "and", ["filters"] = filters });
        var body2 = new JsonObject { ["query"] = query, ["sort"] = new JsonObject { ["price"] = "asc" } };

        // Only the link: the search is written in the address and the page runs it, so the site is not asked here.
        if ((bool?)spec["linkOnly"] == true)
            return new JsonObject { ["total"] = 0, ["league"] = league, ["listings"] = new JsonArray(), ["missing"] = missing, ["divine"] = new JsonArray(),
                ["link"] = $"https://www.pathofexile.com/trade2/search/poe2/{Uri.EscapeDataString(league!)}?q={Uri.EscapeDataString(body2.ToJsonString())}" };

        var rates = RatesOrNull(); // poe.ninja answers while the trade site thinks
        var search = await Send(HttpMethod.Post, Trade + "search/poe2/" + Uri.EscapeDataString(league!), body2.ToJsonString());
        if (search == null) return Error("O site do jogo pediu para esperar. Tente de novo em instantes.");
        var found = JsonNode.Parse(search)!;
        var link = $"https://www.pathofexile.com/trade2/search/poe2/{Uri.EscapeDataString(league!)}/{(string)found["id"]!}";
        var ids = found["result"]!.AsArray().Take(Shown).Select(x => (string)x!).ToList();
        var listings = new JsonArray();
        var divine = new JsonArray();
        var worth = await rates;
        // The pages of listings are asked together: each call takes the site about 2.5 s, so one after the other doubled the wait.
        var pages = await Task.WhenAll(Enumerable.Range(0, (ids.Count + FetchAtOnce - 1) / FetchAtOnce).Select(n =>
            Send(HttpMethod.Get, $"{Trade}fetch/{string.Join(',', ids.Skip(n * FetchAtOnce).Take(FetchAtOnce))}?query={(string)found["id"]!}&realm=poe2", null, spaced: false)));
        foreach (var fetched in pages)
        {
            if (fetched == null) return Error("O site do jogo pediu para esperar. Tente de novo em instantes.");
            foreach (var entry in JsonNode.Parse(fetched)!["result"]!.AsArray())
            {
                var listing = entry?["listing"];
                var price = listing?["price"];
                if (price == null) continue;
                if ((string?)price["currency"] is { } coin && worth != null && worth.TryGetValue(coin, out var each)) divine.Add(Math.Round((double)price["amount"]! * each, 4));
                listings.Add(new JsonObject
                {
                    ["amount"] = price["amount"]?.DeepClone(), ["currency"] = price["currency"]?.DeepClone(),
                    ["account"] = listing!["account"]?["name"]?.DeepClone(), ["character"] = listing["account"]?["lastCharacterName"]?.DeepClone(),
                    ["indexed"] = listing["indexed"]?.DeepClone(), ["ilvl"] = entry!["item"]?["ilvl"]?.DeepClone(),
                });
            }
        }
        return new JsonObject
        {
            ["total"] = (int?)found["total"] ?? 0, ["league"] = league, ["listings"] = listings, ["missing"] = missing, ["divine"] = divine,
            ["exaltedPerDivine"] = worth != null && worth.TryGetValue("exalted", out var ex) && ex > 0 ? Math.Round(1 / ex, 1) : null,
            ["link"] = link,
        };
    }

    /// <summary>Loads the league and the site's affix and item lists, once per day: they are kept on disk, so only the first start of the day waits for the site. Returns the problem, or null.</summary>
    async Task<string?> Lists()
    {
        if (league == null && await League() == null) return "Não consegui saber a liga atual do jogo.";
        if (stats == null)
        {
            if (await Cached("stats") is not { } body) return Waiting;
            stats = ParseStats(body);
        }
        if (gearBases == null)
        {
            if (await Cached("items") is not { } body) return Waiting;
            gearBases = ParseGear(body);
        }
        return null;
    }

    const string Waiting = "O site do jogo pediu para esperar. Tente de novo em instantes.";

    async Task<string?> League()
    {
        league ??= (string?)JsonNode.Parse(await Cached("leagues") ?? "{}")?["result"]?[0]?["id"];
        return league;
    }

    /// <summary>A "data/{name}" list of the trade site: from disk when it is under a day old, else from the site (and then written to disk).</summary>
    async Task<string?> Cached(string name)
    {
        var file = Path.Combine(folder, "trade-" + name + ".json");
        if (File.Exists(file) && DateTime.UtcNow - File.GetLastWriteTimeUtc(file) < Fresh) return await File.ReadAllTextAsync(file);
        var body = await Send(HttpMethod.Get, Trade + "data/" + name, null);
        if (body != null) { Directory.CreateDirectory(folder); await File.WriteAllTextAsync(file, body); }
        return body;
    }

    /// <summary>Called when the app opens, so the first search already has the league and the lists.</summary>
    public async Task WarmUp()
    {
        await turn.WaitAsync();
        try { await Lists(); }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException or IOException) { }
        finally { turn.Release(); }
    }

    // The trade site names an affix with "#" where the number goes ("+# to maximum Life"). The same is done to the item's line before looking it up.
    static string Shape(string text)
    {
        text = Regex.Replace(text, @"\[(?:[^\]|]*\|)?([^\]]*)\]", "$1");
        text = Regex.Replace(text, @"\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)", "");
        return Regex.Replace(Regex.Replace(text, @"\d+(?:\.\d+)?", "#"), @"\s+", " ").Trim().ToLowerInvariant();
    }

    static readonly string[] Kinds = ["explicit", "implicit", "rune", "augment", "enchant", "skill", "desecrated", "fractured", "crafted"];

    // Weapons and armour pieces carry their own armour, evasion, damage and speed: the trade site lists those as "(Local)" affixes, apart from the same words on a ring or belt.
    static HashSet<string> ParseGear(string body)
    {
        var all = new HashSet<string>();
        foreach (var group in JsonNode.Parse(body)!["result"]!.AsArray())
            if ((string?)group!["id"] is "armour" or "weapon")
                foreach (var entry in group["entries"]!.AsArray())
                    if ((string?)entry!["type"] is { } type) all.Add(type);
        return all;
    }

    static Dictionary<string, List<(string id, string type, bool local)>> ParseStats(string body)
    {
        var all = new Dictionary<string, List<(string id, string type, bool local)>>();
        foreach (var group in JsonNode.Parse(body)!["result"]!.AsArray())
            foreach (var entry in group!["entries"]!.AsArray())
            {
                if ((string?)entry!["text"] is not { } text || (string?)entry["id"] is not { } id) continue;
                var local = text.EndsWith(" (Local)");
                var key = Shape(local ? text[..^8] : text);
                if (!all.TryGetValue(key, out var list)) all[key] = list = [];
                list.Add((id, (string?)entry["type"] ?? "", local));
            }
        return all;
    }

    bool StatId(string text, bool gear, out string id)
    {
        id = "";
        var key = Shape(text);
        if (!stats!.TryGetValue(key, out var list) && !stats.TryGetValue(key.TrimStart('+'), out list)) return false;
        id = list.OrderBy(x => x.local == gear ? 0 : 1).ThenBy(x => Array.IndexOf(Kinds, x.type) is var at && at < 0 ? Kinds.Length : at).First().id;
        return true;
    }

    static JsonObject Merge(JsonObject into, JsonObject from)
    {
        foreach (var (name, value) in from) into[name] = value?.DeepClone();
        return into;
    }

    async Task<JsonObject> Ask(string name, string type)
    {
        var wait = blockedUntil - DateTime.UtcNow;
        if (wait > TimeSpan.Zero) return Error($"O site do jogo pediu para esperar. Tente de novo em {(int)wait.TotalSeconds + 1} segundos.");

        if (await League() == null) return Error("Não consegui saber a liga atual do jogo.");

        var query = new JsonObject
        {
            ["query"] = new JsonObject { ["status"] = new JsonObject { ["option"] = "online" }, ["name"] = name, ["type"] = type },
            ["sort"] = new JsonObject { ["price"] = "asc" },
        };
        var search = await Send(HttpMethod.Post, Trade + "search/poe2/" + Uri.EscapeDataString(league), query.ToJsonString());
        if (search == null) return Error("O site do jogo pediu para esperar. Tente de novo em instantes.");
        var found = JsonNode.Parse(search)!;
        var total = (int?)found["total"] ?? 0;
        var ids = found["result"]!.AsArray().Take(Listings).Select(x => (string)x!).ToList();
        if (ids.Count == 0) return new JsonObject { ["total"] = 0, ["league"] = league, ["divine"] = new JsonArray() };

        var fetched = await Send(HttpMethod.Get, $"{Trade}fetch/{string.Join(',', ids)}?query={(string)found["id"]!}&realm=poe2", null, spaced: false);
        if (fetched == null) return Error("O site do jogo pediu para esperar. Tente de novo em instantes.");
        var worth = await WorthInDivine();
        var prices = new JsonArray();
        foreach (var entry in JsonNode.Parse(fetched)!["result"]!.AsArray())
        {
            var price = entry?["listing"]?["price"];
            var currency = (string?)price?["currency"];
            if (price == null || currency == null || !worth.TryGetValue(currency, out var each)) continue;
            prices.Add(Math.Round((double)price["amount"]! * each, 4));
        }
        var sorted = prices.Select(p => (double)p!).Order().Select(p => (JsonNode)p).ToArray();
        return new JsonObject
        {
            ["total"] = total, ["league"] = league, ["divine"] = new JsonArray(sorted),
            ["exaltedPerDivine"] = worth.TryGetValue("exalted", out var ex) && ex > 0 ? Math.Round(1 / ex, 1) : null,
        };
    }

    static JsonObject Error(string text) => new() { ["error"] = text };

    Dictionary<string, double>? shownRates;
    DateTime ratesAt;

    /// <summary>The rates for the trade page: value of one unit of each currency in divine, kept for ten minutes. Null when poe.ninja or the league is not available.</summary>
    public async Task<Dictionary<string, double>?> RatesAsync()
    {
        if (shownRates != null && DateTime.UtcNow - ratesAt < Keep) return shownRates;
        try { if (await League() == null) return null; }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException) { return null; }
        var fresh = await RatesOrNull();
        if (fresh != null) { shownRates = fresh; ratesAt = DateTime.UtcNow; }
        return fresh ?? shownRates;
    }

    async Task<Dictionary<string, double>?> RatesOrNull()
    {
        try { return await WorthInDivine(); } catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException) { return null; }
    }

    /// <summary>Value of one unit of each currency, in divine, from poe.ninja. Divine is worth 1.</summary>
    async Task<Dictionary<string, double>> WorthInDivine()
    {
        var worth = new Dictionary<string, double> { ["divine"] = 1 };
        var body = await http.GetStringAsync(Rates + Uri.EscapeDataString(league!));
        foreach (var line in JsonNode.Parse(body)!["lines"]!.AsArray())
            if ((string?)line?["id"] is { } id && (double?)line["primaryValue"] is { } value) worth[id] = value;
        return worth;
    }

    /// <summary>One call to the trade site, spaced from the last one. Null when the site says to wait (the wait is kept).</summary>
    async Task<string?> Send(HttpMethod method, string url, string? body, bool spaced = true)
    {
        // Spaced from the START of the last spaced call, not from its end: the site takes seconds to answer, which already is the pause.
        // The site counts searches (5 per 10 s) and page fetches (12 per 4 s) apart, so fetches are not spaced; a "wait" answer is still obeyed.
        if (spaced)
        {
            var spare = Gap - (DateTime.UtcNow - lastSearch);
            if (spare > TimeSpan.Zero) await Task.Delay(spare);
            lastSearch = DateTime.UtcNow;
        }
        using var request = new HttpRequestMessage(method, url);
        if (body != null) request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        using var response = await http.SendAsync(request);
        if (response.StatusCode == HttpStatusCode.TooManyRequests)
        {
            var seconds = response.Headers.RetryAfter?.Delta?.TotalSeconds ?? 60;
            blockedUntil = DateTime.UtcNow.AddSeconds(seconds);
            return null;
        }
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadAsStringAsync();
    }
}
