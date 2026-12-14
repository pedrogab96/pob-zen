using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace Oficina;

/// <summary>Roda o motor do PoB em outro processo. Uma linha JSON entra, uma linha "@@{...}" sai.</summary>
sealed class Motor
{
    public static readonly string Pasta = Path.Combine(AppContext.BaseDirectory, "motor");
    Process? processo;

    public event Action<string>? Resposta;
    public event Action? Caiu;

    public void Iniciar()
    {
        var p = new Process
        {
            StartInfo = new ProcessStartInfo(Environment.ProcessPath!, "--motor")
            {
                UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true,
                StandardInputEncoding = new UTF8Encoding(false), StandardOutputEncoding = Encoding.UTF8,
            },
            EnableRaisingEvents = true,
        };
        p.OutputDataReceived += (_, e) =>
        {
            if (p == processo && e.Data?.StartsWith("@@") == true) Resposta?.Invoke(e.Data[2..]);
        };
        p.Exited += (_, _) => { if (p == processo) Caiu?.Invoke(); };
        processo = p;
        p.Start();
        p.BeginOutputReadLine();
    }

    public void Pedir(string json)
    {
        // Se o motor acabou de cair, o evento Caiu avisa a tela.
        try { processo?.StandardInput.WriteLine(json); processo?.StandardInput.Flush(); }
        catch (Exception e) when (e is IOException or InvalidOperationException) { }
    }

    public void Parar()
    {
        var p = processo;
        processo = null;
        try { p?.Kill(); } catch (InvalidOperationException) { }
    }

    // ---- lado do motor (processo filho) ----

    public static int Hospedar()
    {
        var codigo = 1;
        var t = new Thread(() => codigo = Rodar(), 16 << 20);
        t.Start();
        t.Join();
        return codigo;
    }

    static int Rodar()
    {
        var runtime = Path.Combine(Pasta, "runtime");
        SetDllDirectoryW(runtime);
        var L = luaL_newstate();
        luaL_openlibs(L);
        Directory.SetCurrentDirectory(Path.Combine(Pasta, "src"));
        static string Q(string s) => "[[" + s.Replace('\\', '/') + "]]";
        var codigo = $"""
            arg = {"{}"}
            package.path = {Q(runtime + "/lua/?.lua")} .. ";" .. {Q(runtime + "/lua/?/init.lua")} .. ";" .. package.path
            package.cpath = {Q(runtime + "/?.dll")}
            local ok, e = xpcall(function()
                dofile("HeadlessWrapper.lua")
                assert(loadstring(PONTE, "=ponte.lua"))()
            end, debug.traceback)
            if not ok then error(e, 0) end
            """;
        // A ponte vai como texto: a pasta do aplicativo pode ter acentos, que o Lua não abre.
        var ponte = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "ponte", "ponte.lua"));
        lua_pushlstring(L, ponte, ponte.Length);
        lua_setfield(L, -10002, "PONTE");
        if (luaL_loadstring(L, Encoding.UTF8.GetBytes(codigo + "\0")) == 0 && lua_pcall(L, 0, 0, 0) == 0) return 0;
        var erro = Marshal.PtrToStringUTF8(lua_tolstring(L, -1, 0));
        File.WriteAllText(Path.Combine(Path.GetTempPath(), "OficinaDeBuilds-motor.log"), erro);
        return 1;
    }

    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool SetDllDirectoryW(string pasta);
    const string Lua = "lua51";
    [DllImport(Lua)] static extern nint luaL_newstate();
    [DllImport(Lua)] static extern void luaL_openlibs(nint L);
    [DllImport(Lua)] static extern int luaL_loadstring(nint L, byte[] s);
    [DllImport(Lua)] static extern int lua_pcall(nint L, int args, int res, int err);
    [DllImport(Lua)] static extern nint lua_tolstring(nint L, int i, nint len);
    [DllImport(Lua)] static extern void lua_pushlstring(nint L, byte[] s, nint len);
    [DllImport(Lua)] static extern void lua_setfield(nint L, int i, string nome);
}
