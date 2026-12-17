using System.Text.RegularExpressions;

namespace Oficina.Build;

/// <summary>Reads and writes build files.</summary>
sealed class BuildFiles
{
    /// <summary>Folder with the builds next to the program, or empty when it does not exist.</summary>
    public string Folder
    {
        get
        {
            var folder = Path.Combine(AppContext.BaseDirectory, "builds");
            return Directory.Exists(folder) ? folder : "";
        }
    }

    /// <summary>PoB reads build files in text mode, so line endings become "\n".</summary>
    public static string ReadText(string path) => File.ReadAllText(path).Replace("\r\n", "\n");

    /// <summary>Writes the build. A file that is already there is first kept next to it as "Name.xml.bak".</summary>
    public static void WriteText(string path, string xml)
    {
        if (File.Exists(path)) File.Copy(path, path + ".bak", true);
        File.WriteAllText(path, xml);
    }

    /// <summary>"Name - editada.xml", then "Name - editada 2.xml", and so on, until a free name is found.</summary>
    public string SuggestCopyName(string buildName)
    {
        var baseName = Regex.Replace(buildName, @" - editada( \d+)?$", "");
        for (var n = 1; ; n++)
        {
            var copy = $"{baseName} - editada{(n > 1 ? " " + n : "")}.xml";
            if (!File.Exists(Path.Combine(Folder, copy))) return copy;
        }
    }
}
