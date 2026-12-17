'use strict';
// Screen composition: connects the app to the engine, the build actions and the views, and handles the tabs and buttons.
const App = (() => {
  const byId = Dom.byId;
  const TABS = ['Items', 'Gems', 'Passives', 'Tree', 'Trade', 'Numbers', 'Compare', 'Warnings'];

  // Draws the whole current build (called after every engine reply).
  function render() {
    Shell.renderHeader();
    Passives.renderPoints();
    TreeModes.render();
    Summary.render();
    Changes.renderChange();
    Changes.renderNumbers();
    Compare.render();
    Warnings.render();
    Items.render();
    Gems.render();
    Passives.renderFound();
    loadTree();
  }

  // The tree comes from the engine only when its tab is open, and again when the build changes.
  const key = () => State.current.xml + '|' + TreeModel.state.mode;
  function loadTree() {
    if (!State.current || (byId('tree').hidden && byId('compare').hidden && byId('passives').hidden) || State.treeXml === key()) return;
    const xml = State.current.xml, carried = State.current.tree;
    delete State.current.tree;
    State.treeXml = key();
    if (carried?.mode === TreeModel.state.mode) { Tree.show(carried); return; }  // a click on the tree brings its new tree along
    Tree.loading();
    Engine.request('tree', { mode: TreeModel.state.mode, have: TreeModel.state.stamp }).then(r => {
      if (State.current.xml === xml && key() === State.treeXml) Tree.show(r); // if the build changed, the new render() asks for its own tree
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
    Compare.showTree(tab === 'Compare');
    TradePage.visible(tab === 'Trade');
    if (tab === 'Passives') byId('passivesTree').append(byId('treeStage'));  // the same map as the Tree tab, beside the list
    if (tab === 'Tree' || tab === 'Compare' || tab === 'Passives') { Tree.appear(); loadTree(); }
  }

  function wireButtons() {
    byId('open').onclick = byId('open2').onclick = () => Build.openDialog();
    byId('compareOpen').onclick = () => Host.send('open', { compare: true });
    byId('save').onclick = () => Build.save(false);
    byId('saveAs').onclick = () => Build.save(true);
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
    Host.on('file', m => m.compare ? Compare.load(m) : Build.openFile(m));
    Host.on('saved', m => Build.savedOk(m));
    Host.on('gameItem', m => Items.fromGame(m.text, m.store));
    Host.on('price', m => Items.showPrice(m));
    Host.on('tradeResult', m => Trade.arrived(m));
    Host.on('tradeItemText', m => { showTab('Items'); Items.paste(m.text); });
    Host.on('error', m => Dom.notice(m.text, true));
    wireButtons();
    ImportCode.init();
    ImportPoe.init();
    EngineUpdate.init();
    Host.send('screenReady'); // the app starts the engine when it gets this
  }

  start();
  return { showTab, reloadTree: loadTree };
})();
