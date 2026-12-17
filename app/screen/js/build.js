'use strict';
// Build actions: open, change, undo, save and search passives. Everything goes through the engine.
// If the engine stops, it starts another one and reopens the last good build.
const Build = (() => {
  let render = () => {}, refresh = () => {};
  let searchTimer;

  function init(callbacks) {
    render = callbacks.render;
    refresh = callbacks.refresh;
  }

  // Every build change goes through here. An engine error becomes a notice (or goes to onError, for a window that hides the notice)
  // and the screen stays as it was. Resolves true when the change was applied.
  async function ask(command, data, onArrive, onError = message => Dom.notice(message, true)) {
    if (Engine.busy()) return false;
    Dom.notice('');
    try {
      const r = await Engine.request(command, data);
      onArrive(r);
      State.current = r;
      State.mode = '';
      announcePending();
      render();
      refresh();
      if (!Dom.byId('passives').hidden) searchPassives();
      return true;
    } catch (e) {
      if (e.message) onError(e.message);
      return false;
    }
  }

  async function crashed(reason) {
    Engine.failAll();
    if (State.restarting) return;
    State.restarting = true;
    Host.send('restartEngine');
    try {
      if (State.current) await Engine.request('open', { xml: State.current.xml, name: State.current.name });
      Dom.notice(reason + (State.current ? ' Liguei de novo e reabri sua build como estava. Se você tinha acabado de pedir algo, peça de novo.' : ' Liguei de novo. Tente abrir a build outra vez.'), true);
    } catch {
      Dom.notice(reason + ' Não consegui ligar de novo.', true, ['Tentar de novo', () => crashed(reason)]);
    }
    State.restarting = false;
    refresh();
  }

  function openFile(m) {
    return ask('open', { xml: m.xml, name: m.name }, r => {
      State.previous = null;
      State.other = null;
      State.history = [];
      State.savedXml = r.xml;
      State.filePath = m.path || '';
      State.found = null;
      State.lostPassives = r.lostPassives;
      State.lostGems = r.lostGems;
      if (!r.items.some(e => e.slot === State.slot)) State.slot = r.items[0].slot;
      Passives.setDefaultAttribute(r.attributes);
      Dom.byId('search').value = '';
    });
  }

  const change = (phrase, command, data, onError) => ask(command, data, r => {
    State.history.push(State.current.xml);
    State.previous = State.current;
    State.lastChange = typeof phrase === 'function' ? phrase(r) : phrase;
  }, onError);

  // A change of view (the weapon set in use): the build is not edited, so it stays out of Undo and has nothing to compare.
  const view = (command, data) => ask(command, data, () => {
    State.previous = null;
    State.lastChange = '';
  });

  function undo(onError) {
    return ask('open', { xml: State.history.at(-1), name: State.current.name }, () => {
      State.history.pop();
      State.previous = null;
    }, onError);
  }

  function announcePending() {
    Host.send('pending', { value: State.current.xml !== State.savedXml });
  }

  // "Salvar" writes to the file the build came from; "Salvar como" (ask) and builds with no file ask for a name.
  function save(ask) {
    Host.send('save', { name: State.current.name, xml: State.current.xml, path: State.filePath, ask: !!ask });
  }

  function savedOk(m) {
    State.savedXml = m.xml;
    State.filePath = m.path;
    State.current.name = m.name;
    Shell.renderHeader();
    announcePending();
    refresh();
    Dom.notice('Build salva em ' + m.path);
  }

  async function searchPassives() {
    const text = Dom.byId('search').value.trim();
    try {
      State.found = text.length < 2 ? null : await Engine.request('passive_search', { text });
    } catch {
      return;
    }
    Passives.renderFound();
  }

  // Waits until the person stops typing before searching.
  function searchSoon() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(searchPassives, 300);
  }

  return {
    init, crashed, openFile, change, view, undo, save, savedOk, searchPassives, searchSoon,
    openDialog: () => Host.send('open'),
  };
})();
