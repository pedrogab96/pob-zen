'use strict';
// Import from the person's account on the game's website. The window (not this screen) signs in and talks to the website;
// the screen shows the character list and hands the chosen character to the engine, which builds it like Path of Building does.
const ImportPoe = (() => {
  const dialog = Dom.byId('poeImport');
  const status = Dom.byId('poeStatus');
  const account = Dom.byId('poeAccount');
  const stamp = Dom.byId('poeStamp');
  const leagueRow = Dom.byId('poeLeagueRow');
  const league = Dom.byId('poeLeague');
  const list = Dom.byId('poeChars');
  const signIn = Dom.byId('poeSignIn');
  const go = Dom.byId('poeGo');
  const refresh = Dom.byId('poeRefresh');
  const signOut = Dom.byId('poeSignOut');
  let all = [];
  let updating = false; // an update from the game is waiting for the website: its errors go to the notice, not to the dialog

  function say(text, bad = false) { status.textContent = text; status.className = bad ? 'worse' : 'hint'; }

  function idle() { signIn.disabled = refresh.disabled = signOut.disabled = false; go.disabled = list.options.length === 0; }

  function busy() { signIn.disabled = refresh.disabled = signOut.disabled = go.disabled = true; }

  // Two looks: signed out (one button to sign in) and signed in (account strip, league filter, list, import).
  function connected(on) {
    account.hidden = !on;
    leagueRow.hidden = !on || all.length === 0;
    list.hidden = !on || all.length === 0;
    signIn.hidden = on;
    go.hidden = !on;
  }

  // The sign-in is kept between runs, so with one saved the list appears by itself.
  function open() {
    all = [];
    list.replaceChildren();
    connected(false);
    say('Você entra na sua conta no navegador. A senha nunca passa por este aplicativo.');
    idle();
    dialog.showModal();
    Host.send('poeSession');
  }

  function ask(askAgain = false) {
    busy();
    say('Buscando seus personagens… Se o navegador abrir, entre na sua conta lá.');
    Host.send('poeCharacters', { askAgain });
  }

  // Highest level first: the main character is usually the first one.
  function showLeague() {
    const shown = all.filter(c => !league.value || c.league === league.value).sort((a, b) => b.level - a.level);
    list.replaceChildren(...shown.map(c => new Option(`${c.name} · ${c.class}, nível ${c.level}`, c.name)));
    list.selectedIndex = shown.length ? 0 : -1; // a list box starts with nothing chosen
    say(`${shown.length} personagem(ns). Escolha um e clique em Importar.`);
    idle();
  }

  function showCharacters({ characters, at }) {
    all = characters;
    const leagues = [...new Set(characters.map(c => c.league))];
    league.replaceChildren(new Option('Todas as ligas', ''), ...leagues.map(name => new Option(name, name)));
    stamp.textContent = `Lista de ${new Date(at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`;
    connected(true);
    if (characters.length) showLeague();
    else { say('Essa conta não tem personagens de Path of Exile 2.', true); idle(); }
  }

  function fetchCharacter() {
    busy();
    say('Buscando o personagem…');
    Host.send('poeCharacter', { name: list.value });
  }

  async function build({ name, character, at, fromFile }) {
    try {
      const r = await Engine.request('character_import', { character, name, who: name });
      if (await Build.openFile({ xml: r.xml, name })) {
        dialog.close();
        if (fromFile) Dom.notice(`Usei o personagem guardado no computador (${new Date(at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}). Para buscar de novo no jogo, use "Atualizar do jogo".`);
        return;
      }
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
    signOut.onclick = () => Host.send('poeSignOut');
    league.onchange = showLeague;
    go.onclick = fetchCharacter;
    Dom.byId('poeClose').onclick = () => dialog.close();
    Dom.byId('updatePoe').onclick = update;
    Host.on('poeSession', m => { if (m.signedIn) ask(); });
    Host.on('poeCharacters', showCharacters);
    Host.on('poeCharacter', build);
    Host.on('poeUpdated', updated);
    Host.on('poeSignedOut', () => {
      all = [];
      list.replaceChildren();
      connected(false);
      say('Você saiu da conta. Clique em "Entrar com a conta do jogo" para entrar com outra.');
      idle();
    });
    Host.on('poeError', m => {
      if (updating) { updating = false; Dom.notice(m.text, true); return; }
      say(m.text, true);
      idle();
    });
  }

  return { init };
})();
