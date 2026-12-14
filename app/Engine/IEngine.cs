namespace Oficina.Engine;

/// <summary>
/// The calculation engine (PoB). The window talks to it only through this contract (dependency inversion),
/// so another engine or a test double can replace it.
/// </summary>
interface IEngine
{
    /// <summary>Each response line from the engine, as JSON text.</summary>
    event Action<string>? Responded;

    /// <summary>Raised when the engine stops on its own. Not raised when we stop it.</summary>
    event Action? Crashed;

    void Start();

    /// <summary>Sends one request, as one line of JSON.</summary>
    void Send(string requestJson);

    void Stop();
}
