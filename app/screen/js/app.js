'use strict';
// Composição da tela: liga o app ao motor, às ações da build e às views, e cuida das abas e dos botões.
const App = (() => {
  const byId = Dom.byId;
  const TABS = ['Itens', 'Passivas', 'Arvore', 'Numeros', 'Avisos'];

  // Desenha a build atual inteira (chamado depois de cada resposta do motor).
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

  // A árvore vem do motor só com a aba aberta, e de novo quando a build muda.
  function loadTree() {
    if (!State.current || byId('arvore').hidden || State.treeXml === State.current.xml) return;
    const xml = State.treeXml = State.current.xml;
    Tree.loading();
    Engine.request('arvore').then(r => {
      if (State.current.xml === xml) Tree.show(r); // se a build mudou, a nova render() pede a sua árvore
    }, e => {
      State.treeXml = '';
      Tree.error(e.message || 'Não consegui desenhar a árvore. Tente de novo.');
    });
  }

  function showTab(aba) {
    for (const a of TABS) {
      byId('aba' + a).setAttribute('aria-selected', String(a === aba));
      byId(a.toLowerCase()).hidden = a !== aba;
    }
    if (aba === 'Passivas') { Build.searchPassives(); byId('busca').focus(); }
    if (aba === 'Arvore') { Tree.appear(); loadTree(); }
  }

  function wireButtons() {
    byId('abrir').onclick = byId('abrir2').onclick = () => Build.openDialog();
    byId('salvar').onclick = () => Build.save();
    byId('desfazer').onclick = () => Build.undo();
    byId('recadoFechar').onclick = () => Dom.notice('');
    byId('busca').oninput = () => Build.searchSoon();
    byId('atalhos').append(...SHORTCUTS.map(([nome, texto]) => Dom.h('button', {
      title: texto,
      onclick: () => { byId('busca').value = texto; Build.searchPassives(); },
    }, nome)));
    for (const a of TABS) byId('aba' + a).onclick = () => showTab(a);
  }

  function start() {
    Build.init({ render, refresh: Shell.refresh });
    Engine.init({ onCrash: motivo => Build.crashed(motivo), onBusyChange: () => Shell.refresh() });
    Host.on('arquivo', m => Build.openFile(m));
    Host.on('salvo', m => Build.savedOk(m));
    Host.on('erro', m => Dom.notice(m.texto, true));
    wireButtons();
    Host.send('telaPronta'); // o app liga o motor ao receber isto
    // Depois de telaPronta, para o motor já existir (antes, o pedido se perdia e os botões ficavam travados).
    // Se o motor reiniciou antes de responder (failAll, sem texto), Build.crashed já reenvia as medidas: não avisa.
    TreeArt.sendSizes().catch(e => { if (e.message) Dom.notice('Não consegui preparar as imagens da árvore. A aba Árvore pode ficar vazia.', true); });
  }

  start();
  return { showTab };
})();
