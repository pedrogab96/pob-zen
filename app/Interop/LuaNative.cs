using System.Runtime.InteropServices;

namespace Oficina.Interop;

/// <summary>
/// Raw calls into lua51.dll (Lua 5.1, the version PoB uses). Only <see cref="LuaState"/> calls these.
/// The names keep Lua's own C names, so they can be looked up in the Lua manual.
/// </summary>
static class LuaNative
{
    const string Library = "lua51";

    [DllImport("kernel32", CharSet = CharSet.Unicode, EntryPoint = "SetDllDirectoryW")]
    public static extern bool SetDllDirectory(string folder);

    [DllImport(Library)] public static extern nint luaL_newstate();
    [DllImport(Library)] public static extern void luaL_openlibs(nint state);
    [DllImport(Library)] public static extern int luaL_loadstring(nint state, byte[] code);
    [DllImport(Library)] public static extern int lua_pcall(nint state, int argCount, int resultCount, int errorHandler);
    [DllImport(Library)] public static extern nint lua_tolstring(nint state, int index, nint length);
    [DllImport(Library)] public static extern void lua_pushlstring(nint state, byte[] text, nint length);
    [DllImport(Library)] public static extern void lua_setfield(nint state, int index, string name);
}
