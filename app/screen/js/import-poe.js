'use strict';
// Import from the person's account on the game's website. The window (not this screen) signs in and talks to the website;
// the screen shows the character list and hands the chosen character to the engine, which builds it like Path of Building does.
const ImportPoe = (() => {
  const dialog = Dom.byId('poeImport');
  const status = Dom.byId('poeStatus');
  const list = Dom.byId('poeChars');
  const signIn = Dom.byId('poeSignIn');
  const go = Dom.byId('poeGo');

  function say(text, bad = false) { status.textContent = text; status.className = bad ? 'worse' : 'hint'; }

  function idle() { signIn.disabled = false; go.disabled = list.options.length === 0; }

  function open() {
    list.replaceChildren();
    list.hidden = true;
    say('Você entra na sua conta no navegador. A senha nunca passa por este aplicativo.');
    idle();
    dialog.showModal();
  }

  function ask() {
    signIn.disabled = go.disabled = true;
    say('Entre na sua conta na janela do navegador que abriu. Estou esperando…');
    Host.send('poeCharacters');
  }

  function showCharacters({ characters }) {
    list.replaceChildren(...characters.map(c => new Option(`${c.name} · ${c.class}, nível ${c.level} (${c.league})`, c.name)));
    list.hidden = characters.length === 0;
    say(characters.length ? 'Escolha o personagem.' : 'Essa conta não tem personagens de Path of Exile 2.', !characters.length);
    idle();
  }

  function fetchCharacter() {
    signIn.disabled = go.disabled = true;
    say('Buscando o personagem…');
    Host.send('poeCharacter', { name: list.value });
  }

  async function build({ name, character }) {
    try {
      const r = await Engine.request('character_import', { character, name });
      if (await Build.openFile({ xml: r.xml, name })) { dialog.close(); return; }
      say('Não consegui abrir o personagem.', true);
    } catch (e) { say(e.message, true); }
    idle();
  }

  function init() {
    for (const id of ['importPoe', 'importPoe2']) Dom.byId(id).onclick = open;
    signIn.onclick = ask;
    go.onclick = fetchCharacter;
    Dom.byId('poeClose').onclick = () => dialog.close();
    Host.on('poeCharacters', showCharacters);
    Host.on('poeCharacter', build);
    Host.on('poeError', m => { say(m.text, true); idle(); });
  }

  return { init };
})();
