'use strict';
// Passives: the search, the shortcuts, the build's points and the button that allocates each passive.
const Passives = (() => {
  const { h } = Dom;
  const byId = Dom.byId;
  const pointsLabel = n => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;

  function renderPoints() {
    const [used, ...sets] = State.current.points.map(x => x.join(' de '));
    const asc = sets.pop();
    byId('points').textContent = `Pontos usados: ${used}. ${sets.map((s, i) => `Conjunto de armas ${i + 1}: ${s}. `).join('')}Ascendência: ${asc}.`;
  }

  // Attribute points on the path: starts with the attribute the build uses most.
  function setDefaultAttribute(a) {
    byId('attribute').value = a.Strength >= a.Dexterity && a.Strength >= a.Intelligence ? 'Strength' : a.Dexterity >= a.Intelligence ? 'Dexterity' : 'Intelligence';
  }

  function renderFound() {
    const found = State.found;
    byId('foundText').textContent = !found ? 'Escolha um atalho acima ou digite pelo menos 2 letras.'
      : !found.total ? 'Nenhuma passiva encontrada. Tente outra palavra em inglês.'
      : found.total > found.list.length ? `${found.total} passivas encontradas. Estas são as ${found.list.length} primeiras: escreva mais para reduzir.`
      : `${found.total} ${found.total === 1 ? 'passiva encontrada' : 'passivas encontradas'}.`;
    byId('list').replaceChildren(...(found?.list ?? []).map(n => h('li', { 'data-id': n.id },
      h('div', {}, h('strong', {}, n.name), h('small', {}, ` ${PASSIVE_TYPES[n.type] ?? n.type}${n.ascendancy ? ', ' + n.ascendancy : ''}`),
        h('ul', { class: 'lines' }, n.lines.map(Dom.statLine)),
        n.path.length > 0 && h('p', { class: 'hint' }, 'Passa por: ' + n.path.join(', ')),
        n.converted > 0 && h('p', { class: 'hint' }, `Também passa ${n.converted} ${n.converted === 1 ? 'passiva' : 'passivas'} de conjunto de armas para os pontos normais.`),
        n.needsAttribute && h('p', { class: 'hint' }, 'Há pontos de atributo no caminho. Escolha acima no que eles viram.')),
      n.allocated ? h('span', { class: 'hint' }, 'Já alocada')
        : h('button', { class: 'strong', onclick: () => Build.change(r => `Passiva ${n.name} alocada por ${pointsLabel(r.added)}`, 'passive_allocate', { id: n.id, attribute: byId('attribute').value }) },
          `Alocar (${pointsLabel(n.cost)})`))));
  }

  return { renderPoints, renderFound, setDefaultAttribute };
})();
