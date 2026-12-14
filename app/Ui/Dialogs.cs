using System.Windows.Forms;

namespace Oficina.Ui;

/// <summary>Message boxes and file pickers of the window. The texts are for the user, in Portuguese.</summary>
sealed class Dialogs
{
    const string BuildFilter = "Build do Path of Building (*.xml)|*.xml";
    readonly Form owner;

    public Dialogs(Form owner) => this.owner = owner;

    public void Show(string text) => MessageBox.Show(owner, text, AppInfo.Title);

    /// <summary>Yes/No question with "No" as the default answer. Returns true only for Yes.</summary>
    public bool Confirm(string question) =>
        MessageBox.Show(owner, question, AppInfo.Title, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2)
        == DialogResult.Yes;

    /// <summary>Returns the chosen file, or null if the user cancelled.</summary>
    public string? ChooseFileToOpen(string folder)
    {
        using var dialog = new OpenFileDialog { Title = "Abrir build", Filter = BuildFilter, InitialDirectory = folder };
        return dialog.ShowDialog(owner) == DialogResult.OK ? dialog.FileName : null;
    }

    /// <summary>Returns the chosen file, or null if the user cancelled.</summary>
    public string? ChooseSaveFile(string suggestedName, string folder)
    {
        using var dialog = new SaveFileDialog
        {
            Title = "Salvar cópia da build", Filter = BuildFilter, InitialDirectory = folder, FileName = suggestedName,
        };
        return dialog.ShowDialog(owner) == DialogResult.OK ? dialog.FileName : null;
    }
}
