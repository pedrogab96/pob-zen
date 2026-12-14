'use strict';
// Árvore de passivas, parte 1: o que vem do motor no pedido `arvore`, já filtrado do jeito que o PoB desenha.
const TreeModel = (() => {
  // Tamanhos e cores como o PoB desenha (PassiveTree.lua, GetNodeTargetSize, escala 1).
  const STYLE = {
    names: { Normal: 'Passiva pequena', Notable: 'Notável', Keystone: 'Chave', Socket: 'Espaço de joia', ClassStart: 'Início de classe', AscendClassStart: 'Início de ascendência' },
    radius: { Normal: 2.2, Notable: 4.5, Keystone: 6.5, Socket: 4.5, ClassStart: 7, AscendClassStart: 6 },
    size: { Normal: 37, Notable: 54, Keystone: 82, Socket: 76, ClassStart: 37, AscendClassStart: 8 },
    color: { free: '#5d6573', allocated: '#63beff', start: '#e0a14a', linkFree: '#2a2e36', linkAllocated: '#b0a080', chosen: '#ece9e2' },
    // Arte por tipo: a primeira folha que tiver o ícone vence.
    iconOrder: {
      Normal: ['skills_64_64', 'skills_128_128', 'skills_176_176', 'skills_172_172'],
      Notable: ['skills_128_128', 'skills_64_64', 'skills_176_176', 'skills_172_172'],
      Keystone: ['skills_128_128', 'legion_128_128', 'skills_64_64'],
      Socket: ['skills_172_172', 'skills_176_176', 'skills_128_128', 'skills_64_64'],
      ClassStart: ['skills_64_64', 'skills_128_128'],
      AscendClassStart: ['skills_64_64', 'skills_128_128'],
    },
  };

  // Estado da árvore que as outras partes leem. Só TreeModel.load e TreeDetails mudam o nó escolhido.
  const state = {
    loaded: false,
    nodes: [], links: [], byId: new Map(),
    limits: null, version: '', totalNodes: 0, allocated: 0,
    portraitSize: 8500, ringSize: 4000, ringAngle: null,
    selected: null,
  };

  const isStart = n => n.tipo === 'ClassStart' || n.tipo === 'AscendClassStart';

  // Nós "oculta" e enfeites (OnlyImage) ficam de fora, como no PoB.
  function load(r, build) {
    state.nodes = r.nos.filter(n => !n.oculta && n.tipo !== 'OnlyImage');

    const fundo = (r.fundos || []).find(f => f.classe === build.classe);
    state.portraitSize = fundo ? fundo.lado : 8500;
    state.ringSize = fundo ? fundo.anel : 4000;

    const raiz = (r.raiz || []).find(c => c.classe === build.classe);
    const ini = raiz && r.nos.find(n => n.id === raiz.id);
    state.ringAngle = ini ? Math.atan2(ini.x, -ini.y) : null;

    state.byId = new Map(state.nodes.map(n => [n.id, n]));
    state.links = [];
    for (const [ia, ib] of r.ligacoes) {
      const a = state.byId.get(ia), b = state.byId.get(ib);
      if (!a || !b || isStart(a) || isStart(b)) continue;
      if (a.ascendencia && b.ascendencia && a.ascendencia !== b.ascendencia) continue;
      state.links.push([a, b]);
    }

    state.allocated = state.nodes.filter(n => n.alocada).length;
    state.limits = r.limites;
    state.version = r.versao;
    state.totalNodes = r.total.nos;
    state.selected = (state.selected && state.byId.get(state.selected.id)) || null;
    state.loaded = true;
  }

  return { STYLE, state, isStart, load };
})();
