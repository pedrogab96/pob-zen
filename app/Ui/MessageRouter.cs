using System.Text.Json.Nodes;

namespace Oficina.Ui;

/// <summary>
/// Sends each message from the screen to the handler registered for its type ("type").
/// A new message is added by registering it, not by editing a switch (open/closed principle).
/// </summary>
sealed class MessageRouter
{
    readonly Dictionary<string, Action<JsonNode>> handlers = new(StringComparer.Ordinal);

    public void On(string type, Action<JsonNode> handler) => handlers[type] = handler;

    /// <summary>Unknown types are ignored.</summary>
    public void Route(JsonNode message)
    {
        var type = (string?)message["type"];
        if (type != null && handlers.TryGetValue(type, out var handler)) handler(message);
    }
}
