using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Oficina.Poe;

/// <summary>Something the person can fix or retry. The message is shown on the screen, in Portuguese.</summary>
sealed class PoeException(string message) : Exception(message);

/// <summary>
/// Reads the characters of the person's account on the game's website, with the official sign-in (OAuth with PKCE).
/// The password never passes through the app: the person signs in on the website, in the browser.
/// By default it signs in with the client id of Path of Building (the same sign-in its import uses, so the website shows "Path of Building").
/// A file in the data folder with another client id replaces it.
/// To spare the website, the character list is kept in a file for a day, and the same list or character is not asked again right away:
/// the waits are written in the file too, so closing and opening the app does not skip them.
/// The access is kept between runs, like Path of Building does, so the person does not sign in every time:
/// the tokens are written encrypted for this Windows user (DPAPI) and renewed when they expire. Deleting the token file signs out.
/// </summary>
sealed class PoeAccount(string settingsFile, string tokenFile, string cacheFile)
{
    const string Scopes = "account:profile account:characters";
    const string Realm = "poe2";
    const string DefaultClientId = "pob";
    static readonly HttpClient http = new();
    static readonly TimeSpan SignInTimeout = TimeSpan.FromMinutes(3);
    static readonly TimeSpan ListLife = TimeSpan.FromHours(24);
    static readonly TimeSpan AskAgainWait = TimeSpan.FromMinutes(2);

    /// <summary>What the website gives after the sign-in: the access, a key to renew it, and when it expires.</summary>
    sealed record Tokens(string Access, string Refresh, DateTimeOffset Expiry);

    Tokens? tokens;

    /// <summary>True when an earlier sign-in was saved. It can still be refused later, then the person signs in again.</summary>
    public bool IsSignedIn => (tokens ??= Load()) != null;

    /// <summary>The client id from the settings file, or the default one when the file is missing or empty.</summary>
    string ReadClientId()
    {
        try
        {
            var id = (string?)JsonNode.Parse(File.ReadAllText(settingsFile))?["clientId"];
            return string.IsNullOrWhiteSpace(id) ? DefaultClientId : id.Trim();
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return DefaultClientId; }
    }

    /// <summary>Characters of the account: name, class, level and league of each. From the file while it is fresh, unless a new look is asked and the wait since the last one is over.</summary>
    public async Task<(JsonArray Characters, DateTimeOffset At)> ListCharactersAsync(bool askAgain)
    {
        var cache = ReadCache();
        var at = (DateTimeOffset?)cache["listAt"]?.GetValue<DateTimeOffset>();
        var characters = cache["characters"] as JsonArray;
        var age = at == null ? TimeSpan.MaxValue : DateTimeOffset.UtcNow - at.Value;
        if (characters != null && age < (askAgain ? AskAgainWait : ListLife)) return (characters.DeepClone().AsArray(), at!.Value);

        var body = await GetAsync("/character/" + Realm);
        // A copy: a node that belongs to the answer cannot be put inside another message.
        var fresh = ((JsonArray?)JsonNode.Parse(body)?["characters"])?.DeepClone().AsArray() ?? [];
        var now = DateTimeOffset.UtcNow;
        cache["listAt"] = now;
        cache["characters"] = fresh.DeepClone();
        WriteCache(cache);
        return (fresh, now);
    }

    /// <summary>The name of the character whose name has this SHA-1 (lowercase hex), among the account's characters. It is how Path of Building remembers the character of a build.</summary>
    public async Task<string> NameByHashAsync(string hash)
    {
        var (characters, _) = await ListCharactersAsync(false);
        foreach (var c in characters)
        {
            var name = (string?)c?["name"];
            if (name != null && Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(name))).Equals(hash, StringComparison.OrdinalIgnoreCase)) return name;
        }
        throw new PoeException("Esse personagem não está na lista da sua conta. Use \"Buscar lista de novo\" em Importar do PoE.");
    }

    /// <summary>
    /// The "character" part of the answer for one character, as JSON text. It is what the engine's importer reads.
    /// An import is kept in the file: asking again without <paramref name="fresh"/> gives that copy and does not call the website.
    /// With <paramref name="fresh"/> (update from the game) the website is asked, after the wait, and the copy is replaced.
    /// </summary>
    public async Task<(string Character, DateTimeOffset At, bool FromFile)> CharacterAsync(string name, bool fresh)
    {
        var cache = ReadCache();
        var kept = cache["kept"] as JsonObject ?? new JsonObject();
        if (!fresh && kept[name] is JsonObject copy && (string?)copy["character"] is { } text)
            return (text, copy["at"]!.GetValue<DateTimeOffset>(), true);

        var asked = cache["asked"] as JsonObject ?? new JsonObject();
        var last = (DateTimeOffset?)asked[name]?.GetValue<DateTimeOffset>();
        var left = last == null ? TimeSpan.Zero : AskAgainWait - (DateTimeOffset.UtcNow - last.Value);
        if (left > TimeSpan.Zero) throw new PoeException($"Esse personagem foi buscado há pouco. Espere {(int)Math.Ceiling(left.TotalSeconds)} segundos para buscar de novo.");

        var body = await GetAsync("/character/" + Realm + "/" + Uri.EscapeDataString(name));
        var character = JsonNode.Parse(body)?["character"]?.ToJsonString() ?? throw new PoeException("O site não devolveu esse personagem.");
        var now = DateTimeOffset.UtcNow;
        asked[name] = now;
        kept[name] = new JsonObject { ["at"] = now, ["character"] = character };
        cache["asked"] = asked;
        cache["kept"] = kept;
        WriteCache(cache);
        return (character, now, false);
    }

    /// <summary>Forgets the sign-in and the character list, so the person can sign in with another account. Copies of imported characters stay.</summary>
    public void SignOut()
    {
        Forget();
        var cache = ReadCache();
        cache.Remove("listAt");
        cache.Remove("characters");
        WriteCache(cache);
    }

    JsonObject ReadCache()
    {
        try { return JsonNode.Parse(File.ReadAllText(cacheFile)) as JsonObject ?? new JsonObject(); }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return new JsonObject(); }
    }

    void WriteCache(JsonObject cache)
    {
        try { File.WriteAllText(cacheFile, cache.ToJsonString()); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    async Task<string> GetAsync(string path)
    {
        var clientId = ReadClientId();
        var current = await ValidTokensAsync(clientId);
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://api.pathofexile.com" + path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", current.Access);
        request.Headers.UserAgent.ParseAdd(UserAgent(clientId));
        using var response = await http.SendAsync(request);
        if (response.StatusCode == HttpStatusCode.Unauthorized) { Forget(); throw new PoeException("O login expirou. Tente de novo."); }
        if (response.StatusCode == HttpStatusCode.TooManyRequests) throw new PoeException("O site pediu para esperar um pouco. Tente de novo em alguns minutos.");
        if (response.StatusCode == HttpStatusCode.NotFound) throw new PoeException("Não achei esse personagem na sua conta.");
        if (!response.IsSuccessStatusCode) throw new PoeException($"O site respondeu com erro {(int)response.StatusCode}.");
        return await response.Content.ReadAsStringAsync();
    }

    /// <summary>The saved tokens, renewed if they expired; or a new sign-in when there are none or the renewal is refused.</summary>
    async Task<Tokens> ValidTokensAsync(string clientId)
    {
        tokens ??= Load();
        if (tokens != null && tokens.Expiry <= DateTimeOffset.UtcNow.AddMinutes(1)) tokens = await RenewAsync(clientId, tokens.Refresh);
        if (tokens == null) tokens = await SignInAsync(clientId);
        Save(tokens);
        return tokens;
    }

    Tokens? Load()
    {
        try
        {
            var plain = ProtectedData.Unprotect(File.ReadAllBytes(tokenFile), null, DataProtectionScope.CurrentUser);
            var saved = JsonNode.Parse(plain);
            return new Tokens((string)saved!["access"]!, (string)saved["refresh"]!, DateTimeOffset.Parse((string)saved["expiry"]!));
        }
        catch (Exception e) when (e is IOException or CryptographicException or JsonException or FormatException or NullReferenceException or UnauthorizedAccessException) { return null; }
    }

    void Save(Tokens value)
    {
        var plain = new JsonObject { ["access"] = value.Access, ["refresh"] = value.Refresh, ["expiry"] = value.Expiry.ToString("o") }.ToJsonString();
        File.WriteAllBytes(tokenFile, ProtectedData.Protect(Encoding.UTF8.GetBytes(plain), null, DataProtectionScope.CurrentUser));
    }

    void Forget()
    {
        tokens = null;
        File.Delete(tokenFile);
    }

    /// <summary>Asks the website for a new access with the saved key. Returns null when the website refuses (the person signs in again).</summary>
    static async Task<Tokens?> RenewAsync(string clientId, string refresh)
    {
        var form = new Dictionary<string, string> { ["client_id"] = clientId, ["grant_type"] = "refresh_token", ["refresh_token"] = refresh };
        var (ok, answer) = await PostTokenAsync(clientId, form);
        return ok ? ReadTokens(answer) : null;
    }

    static async Task<(bool Ok, string Answer)> PostTokenAsync(string clientId, Dictionary<string, string> form)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://www.pathofexile.com/oauth/token") { Content = new FormUrlEncodedContent(form) };
        request.Headers.UserAgent.ParseAdd(UserAgent(clientId));
        using var response = await http.SendAsync(request);
        var answer = await response.Content.ReadAsStringAsync();
        return (response.IsSuccessStatusCode, response.IsSuccessStatusCode ? answer : $"erro {(int)response.StatusCode}. Resposta do site: {Shorten(answer)}");
    }

    static Tokens ReadTokens(string answer)
    {
        var node = JsonNode.Parse(answer)!;
        return new Tokens(
            (string?)node["access_token"] ?? throw new PoeException("O site não devolveu o acesso."),
            (string?)node["refresh_token"] ?? "",
            DateTimeOffset.UtcNow.AddSeconds((double?)node["expires_in"] ?? 3600));
    }

    /// <summary>Opens the website's sign-in in the browser and waits for it to send the person back to this computer.</summary>
    static async Task<Tokens> SignInAsync(string clientId)
    {
        var verifier = Base64Url(RandomNumberGenerator.GetBytes(32));
        var challenge = Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var state = Base64Url(RandomNumberGenerator.GetBytes(16));
        using var listener = new HttpListener();
        var redirect = StartOnRegisteredPort(listener);

        var authorize = "https://www.pathofexile.com/oauth/authorize?response_type=code"
            + $"&client_id={Uri.EscapeDataString(clientId)}&scope={Uri.EscapeDataString(Scopes)}&state={state}"
            + $"&redirect_uri={Uri.EscapeDataString(redirect)}&code_challenge={challenge}&code_challenge_method=S256";
        Process.Start(new ProcessStartInfo(authorize) { UseShellExecute = true });

        var waiting = listener.GetContextAsync();
        if (await Task.WhenAny(waiting, Task.Delay(SignInTimeout)) != waiting) throw new PoeException("O login demorou demais. Tente de novo.");
        var context = await waiting;
        var query = context.Request.QueryString;
        var page = query["code"] != null && query["state"] == state
            ? "Pronto! Pode voltar para a Oficina de Builds e fechar esta aba."
            : "Não deu certo. Volte para a Oficina de Builds e tente de novo.";
        var bytes = Encoding.UTF8.GetBytes($"<!doctype html><meta charset=utf-8><title>Oficina de Builds</title><body style='font:18px sans-serif;margin:3em'>{page}");
        context.Response.ContentType = "text/html; charset=utf-8";
        await context.Response.OutputStream.WriteAsync(bytes);
        context.Response.Close();
        var code = query["code"];
        if (code == null || query["state"] != state) throw new PoeException("O login foi cancelado ou recusado.");

        var (ok, answer) = await PostTokenAsync(clientId, new Dictionary<string, string>
        {
            ["client_id"] = clientId, ["grant_type"] = "authorization_code", ["code"] = code,
            ["redirect_uri"] = redirect, ["scope"] = Scopes, ["code_verifier"] = verifier,
        });
        return ok ? ReadTokens(answer) : throw new PoeException("O site não aceitou o login (" + answer + ")");
    }

    /// <summary>The website only accepts the redirect addresses registered for the client. These are the ports registered for it.</summary>
    static readonly int[] RegisteredPorts = [49082, 49083, 49084];

    static string StartOnRegisteredPort(HttpListener listener)
    {
        foreach (var port in RegisteredPorts)
        {
            var redirect = $"http://localhost:{port}";
            listener.Prefixes.Clear();
            listener.Prefixes.Add(redirect + "/");
            try { listener.Start(); return redirect; }
            catch (HttpListenerException) { }
        }
        throw new PoeException("Não consegui abrir a porta local para o login. Feche outro programa que use as portas 49082 a 49084 e tente de novo.");
    }

    /// <summary>The website asks every program to say who it is. No personal data goes in it.</summary>
    static string UserAgent(string clientId) => $"OAuth {clientId}/0.1.0";

    static string Shorten(string text) => text.Length > 200 ? text[..200] : text;

    static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
