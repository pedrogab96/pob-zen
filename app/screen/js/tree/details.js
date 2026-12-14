'use strict';
// Árvore de passivas, parte 5: a ficha do nó escolhido (nome, tipo, se está na build e quanto custa).
const TreeDetails = (() => {
  const box = Dom.byId('arvoreDetalhe');
  const { STYLE, state } = TreeModel;

  function show(n) {
    state.selected = n;
    TreeCanvas.requestDraw();
    if (!n) {
      box.replaceChildren(Object.assign(document.createElement('p'), { className: 'dica', textContent: 'Clique numa passiva para ver o nome e o custo.' }));
      return;
    }
    const el = (tag, texto) => Object.assign(document.createElement(tag), { textContent: texto });
    const custo = n.custo === undefined ? 'sem caminho até a sua build'
      : n.custo === 0 ? 'já na sua build'
      : `${n.custo} ${n.custo === 1 ? 'ponto' : 'pontos'}`;
    const linhas = [['Tipo', STYLE.names[n.tipo] ?? n.tipo], ['Na sua build', n.alocada ? 'sim' : 'não'], ['Custo', custo]];
    if (n.ascendencia) linhas.push(['Ascendência', n.ascendencia]);
    const dl = document.createElement('dl');
    dl.append(...linhas.flatMap(([rotulo, texto]) => [el('dt', rotulo), el('dd', texto)]));
    box.replaceChildren(el('h3', n.nome || 'Sem nome'), dl);
  }

  return { show };
})();
