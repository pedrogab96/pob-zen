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
    box.replaceChildren(el('h3', n.nome || 'Sem nome'), dl, ...acoes(n));
  }

  // Alocar ou remover a passiva. A build muda pelo motor; a árvore é pedida de novo quando a build muda.
  function acoes(n) {
    const botao = (texto, classe, onclick) => Object.assign(document.createElement('button'), { textContent: texto, className: classe, onclick });
    const inicial = n.tipo === 'ClassStart' || n.tipo === 'AscendClassStart';
    if (n.alocada && !inicial) {
      return [botao('Remover da build', '', () => Build.change(`Passiva ${n.nome} removida`, 'passiva_remover', { id: n.id }))];
    }
    if (!n.alocada && n.custo !== undefined) {
      const pontos = `${n.custo} ${n.custo === 1 ? 'ponto' : 'pontos'}`;
      return [botao(`Alocar (${pontos})`, 'forte', () => Build.change(r => `Passiva ${n.nome} alocada por ${r.alocadas} ${r.alocadas === 1 ? 'ponto' : 'pontos'}`, 'passiva_alocar', { id: n.id }))];
    }
    return [];
  }

  return { show };
})();
