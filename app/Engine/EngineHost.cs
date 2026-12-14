using System.Text;
using Oficina.Interop;

namespace Oficina.Engine;

/// <summary>
/// Runs inside the child process: starts Lua, loads PoB's own HeadlessWrapper.lua, then this app's bridge.
/// </summary>
static class EngineHost
{
    /// <summary>Folder with the engine files (src and runtime), next to the program.</summary>
    static readonly string EngineFolder = Path.Combine(AppContext.BaseDirectory, "engine");

    /// <summary>PoB needs a deep stack.</summary>
    const int StackBytes = 16 << 20;

    /// <summary>Runs the engine on a thread with a bigger stack and returns the exit code.</summary>
    public static int Run()
    {
        var exitCode = 1;
        var thread = new Thread(() => exitCode = Execute(), StackBytes);
        thread.Start();
        thread.Join();
        return exitCode;
    }

    static int Execute()
    {
        var runtime = Path.Combine(EngineFolder, "runtime");
        LuaNative.SetDllDirectory(runtime);
        var lua = new LuaState();
        Directory.SetCurrentDirectory(Path.Combine(EngineFolder, "src"));
        // The bridge goes in as bytes: the app folder may have accents, which Lua cannot open as a file path.
        var bridge = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "bridge", "bridge.lua"));
        lua.SetGlobalBytes("BRIDGE", bridge);
        if (lua.Load(Bootstrap(runtime)) == 0 && lua.Run() == 0) return 0;

        File.WriteAllText(Path.Combine(Path.GetTempPath(), "OficinaDeBuilds-engine.log"), lua.ErrorText());
        return 1;
    }

    /// <summary>Lua code that sets the search paths, runs HeadlessWrapper.lua and then the bridge.</summary>
    static string Bootstrap(string runtime)
    {
        static string LuaString(string path) => "[[" + path.Replace('\\', '/') + "]]";
        return $"""
            arg = {"{}"}
            package.path = {LuaString(runtime + "/lua/?.lua")} .. ";" .. {LuaString(runtime + "/lua/?/init.lua")} .. ";" .. package.path
            package.cpath = {LuaString(runtime + "/?.dll")}
            local ok, e = xpcall(function()
                dofile("HeadlessWrapper.lua")
                assert(loadstring(BRIDGE, "=bridge.lua"))()
            end, debug.traceback)
            if not ok then error(e, 0) end
            """;
    }
}
