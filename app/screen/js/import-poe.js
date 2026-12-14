'use strict';
// Import from the person's account on the game's website. The window (not this screen) signs in and talks to the website;
// the screen shows the character list and hands the chosen character to the engine, which builds it like Path of Building does.
const ImportPoe = (() => {
  const dialog = Dom.byId('poeImport');
  const status = Dom.byId('poeStatus');
  const list = Dom.byId('poeChars');
  const signIn = Dom.byId('poeSignIn');
  const go = Dom.byId('poeGo');
  const refresh = Dom.byId('poeRefresh');
  let updating = false; // an update from the game is waiting for the website: its errors go to the notice, not to the dialog

  function say(text, bad = false) { status.textContent = text; status.className = bad ? 'worse' : 'hint'; }

  function idle() { signIn.disabled = refresh.disabled = false; go.disabled = list.options.length === 0; }

  // The sign-in is kept between runs, so with one saved the list appears by itself.
  function open() {
    list.replaceChildren();
    list.hidden = true;
    refresh.hidden = true;
    say('Você entra na sua conta no navegador. A senha nunca passa por este aplicativo.');
    idle();
    dialog.showModal();
    Host.send('poeSession');
  }

  function ask(askAgain = false) {
    signIn.disabled = refresh.disabled = go.disabled = true;
    say('Buscando seus personagens… Se o navegador abrir, entre na sua conta lá.');
    Host.send('poeCharacters', { askAgain });
  }

  function showCharacters({ characters, at }) {
    list.replaceChildren(...characters.map(c => new Option(`${c.name} · ${c.class}, nível ${c.level} (${c.league})`, c.name)));
    list.hidden = characters.length === 0;
    list.selectedIndex = characters.length ? 0 : -1; // a list box starts with nothing chosen
    refresh.hidden = characters.length === 0;
    say(characters.length ? `Escolha o personagem. Lista de ${new Date(at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.` : 'Essa conta não tem personagens de Path of Exile 2.', !characters.length);
    idle();
  }

  function fetchCharacter() {
    signIn.disabled = go.disabled = true;
    say('Buscando o personagem…');
    Host.send('poeCharacter', { name: list.value });
  }

  async function build({ name, character }) {
    try {
      const r = await Engine.request('character_import', { character, name, who: name });
      if (await Build.openFile({ xml: r.xml, name })) { dialog.close(); return; }
      say('Não consegui abrir o personagem.', true);
    } catch (e) { say(e.message, true); }
    idle();
  }

  // Asks the website again for the character this build came from. The change can be undone with "Desfazer".
  function update() {
    updating = true;
    Dom.notice('Buscando o personagem no jogo…');
    Host.send('poeUpdate', { hash: State.current.importHash });
  }

  async function updated({ who, character }) {
    updating = false;
    await Build.change('Build atualizada do jogo', 'character_import', { character, name: State.current.name, who });
  }

  function init() {
    for (const id of ['importPoe', 'importPoe2']) Dom.byId(id).onclick = open;
    signIn.onclick = () => ask();
    refresh.onclick = () => ask(true);
    go.onclick = fetchCharacter;
    Dom.byId('poeClose').onclick = () => dialog.close();
    Host.on('poeSession', m => { if (m.signedIn) ask(); });
    Host.on('poeCharacters', showCharacters);
    Host.on('poeCharacter', build);
    Dom.byId('updatePoe').onclick = update;
    Host.on('poeUpdated', updated);
    Host.on('poeError', m => {
      if (updating) { updating = false; Dom.notice(m.text, true); return; }
      say(m.text, true);
      idle();
    });
  }

  return { init };
})();
