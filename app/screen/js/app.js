'use strict';
// Screen composition: connects the app to the engine, the build actions and the views, and handles the tabs and buttons.
const App = (() => {
  const byId = Dom.byId;
  const TABS = ['Items', 'Passives', 'Tree', 'Numbers', 'Warnings'];

  // Draws the whole current build (called after every engine reply).
  function render() {
    Shell.renderHeader();
    Passives.renderPoints();
    Summary.render();
    Changes.renderChange();
    Changes.renderNumbers();
    Warnings.render();
    Items.render();
    Passives.renderFound();
    loadTree();
  }

  // The tree comes from the engine only when its tab is open, and again when the build changes.
  function loadTree() {
    if (!State.current || byId('tree').hidden || State.treeXml === State.current.xml) return;
    const xml = State.treeXml = State.current.xml;
    Tree.loading();
    Engine.request('tree').then(r => {
      if (State.current.xml === xml) Tree.show(r); // if the build changed, the new render() asks for its own tree
    }, e => {
      State.treeXml = '';
      Tree.error(e.message || 'Não consegui desenhar a árvore. Tente de novo.');
    });
  }

  function showTab(tab) {
    for (const name of TABS) {
      byId('tab' + name).setAttribute('aria-selected', String(name === tab));
      byId(name.toLowerCase()).hidden = name !== tab;
    }
    if (tab === 'Passives') { Build.searchPassives(); byId('search').focus(); }
    if (tab === 'Tree') { Tree.appear(); loadTree(); }
  }

  function wireButtons() {
    byId('open').onclick = byId('open2').onclick = () => Build.openDialog();
    byId('save').onclick = () => Build.save();
    byId('undo').onclick = () => Build.undo();
    byId('noticeClose').onclick = () => Dom.notice('');
    byId('search').oninput = () => Build.searchSoon();
    byId('shortcuts').append(...SHORTCUTS.map(([name, text]) => Dom.h('button', {
      title: text,
      onclick: () => { byId('search').value = text; Build.searchPassives(); },
    }, name)));
    for (const name of TABS) byId('tab' + name).onclick = () => showTab(name);
  }

  function start() {
    Build.init({ render, refresh: Shell.refresh });
    Engine.init({ onCrash: reason => Build.crashed(reason), onBusyChange: () => Shell.refresh() });
    Host.on('file', m => Build.openFile(m));
    Host.on('saved', m => Build.savedOk(m));
    Host.on('error', m => Dom.notice(m.text, true));
    wireButtons();
    Host.send('screenReady'); // the app starts the engine when it gets this
    // After screenReady, so the engine already exists (before, the request was lost and the buttons stayed locked).
    // If the engine restarted before answering (failAll, no text), Build.crashed already sends the sizes again: no notice here.
    TreeArt.sendSizes().catch(e => { if (e.message) Dom.notice('Não consegui preparar as imagens da árvore. A aba Árvore pode ficar vazia.', true); });
    TreeArt.preload(); // the tree images of the first view load now, not when the tab opens
  }

  start();
  return { showTab };
})();
