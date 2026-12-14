'use strict';
// Árvore de passivas, parte 1: os nós que vêm do motor no pedido `arvore`. Servem para a ficha e para o clique; o desenho é do PoB.
const TreeModel = (() => {
  const STYLE = {
    names: { Normal: 'Passiva pequena', Notable: 'Notável', Keystone: 'Chave', Socket: 'Espaço de joia', ClassStart: 'Início de classe', AscendClassStart: 'Início de ascendência' },
  };

  // Estado da árvore que as outras partes leem. Só TreeModel.load e TreeDetails mudam o nó escolhido.
  const state = {
    loaded: false,
    nodes: [], byId: new Map(),
    version: '', totalNodes: 0, allocated: 0,
    selected: null,
  };

  // Nós "oculta" e enfeites (OnlyImage) ficam de fora, como no PoB.
  function load(r) {
    state.nodes = r.nos.filter(n => !n.oculta && n.tipo !== 'OnlyImage');
    state.byId = new Map(state.nodes.map(n => [n.id, n]));
    state.allocated = state.nodes.filter(n => n.alocada).length;
    state.version = r.versao;
    state.totalNodes = r.total.nos;
    state.selected = (state.selected && state.byId.get(state.selected.id)) || null;
    state.loaded = true;
  }

  return { STYLE, state, load };
})();
