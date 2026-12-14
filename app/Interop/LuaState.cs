using System.Runtime.InteropServices;
using System.Text;

namespace Oficina.Interop;

/// <summary>A Lua 5.1 state. A facade over <see cref="LuaNative"/>: the rest of the program never sees raw handles.</summary>
sealed class LuaState
{
    /// <summary>LUA_GLOBALSINDEX in Lua 5.1.</summary>
    const int GlobalsIndex = -10002;
    const int TopIndex = -1;
    readonly nint handle;

    public LuaState()
    {
        handle = LuaNative.luaL_newstate();
        LuaNative.luaL_openlibs(handle);
    }

    /// <summary>Puts raw bytes into a global variable.</summary>
    public void SetGlobalBytes(string name, byte[] value)
    {
        LuaNative.lua_pushlstring(handle, value, value.Length);
        LuaNative.lua_setfield(handle, GlobalsIndex, name);
    }

    /// <summary>Compiles Lua source. Returns 0 when it works.</summary>
    public int Load(string code) => LuaNative.luaL_loadstring(handle, Encoding.UTF8.GetBytes(code + "\0"));

    /// <summary>Runs the compiled chunk. Returns 0 when it works.</summary>
    public int Run() => LuaNative.lua_pcall(handle, 0, 0, 0);

    /// <summary>Text of the error on top of the Lua stack.</summary>
    public string ErrorText() => Marshal.PtrToStringUTF8(LuaNative.lua_tolstring(handle, TopIndex, 0)) ?? string.Empty;
}
