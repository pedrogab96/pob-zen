'use strict';
// Passives: the search, the shortcuts, the build's points and the button that allocates each passive.
const Passives = (() => {
  const { h } = Dom;
  const byId = Dom.byId;
  const pointsLabel = n => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;

  function renderPoints() {
    const [used, ...sets] = State.current.points.map(x => x.join(' de '));
    const asc = sets.pop();
    byId('points').textContent = `Pontos usados: ${used}`;
    byId('points').title = `${sets.map((s, i) => 'Conjunto de armas ' + (i + 1) + ': ' + s).join('. ')}. Ascendência: ${asc}.`;
  }

  // Attribute points on the path: starts with the attribute the build uses most.
  function setDefaultAttribute(a) {
    byId('attribute').value = a.Strength >= a.Dexterity && a.Strength >= a.Intelligence ? 'Strength' : a.Dexterity >= a.Intelligence ? 'Dexterity' : 'Intelligence';
  }

  let picked = null;  // the passive of the list shown on the map
  function pick(id) {
    picked = id;
    for (const li of byId('list').children) li.classList.toggle('picked', +li.dataset.id === id || li.dataset.id === String(id));
    Tree.focusPassive(id);
  }

  function renderFound() {
    const found = State.found;
    byId('foundText').textContent = !found ? '' : !found.total ? 'Nada encontrado. Tente outra palavra em inglês.' : found.total > found.list.length ? `Mostrando ${found.list.length} de ${found.total}. Escreva mais para reduzir.` : `${found.total} ${found.total === 1 ? 'resultado' : 'resultados'}`;
    byId('attributeBox').hidden = !found?.list.some(n => n.needsAttribute);
    byId('list').replaceChildren(...(found?.list ?? []).map(n => h('li', { 'data-id': n.id, class: n.id === picked ? 'picked' : null, onclick: ev => { if (!ev.target.closest('button')) pick(n.id); } },
      h('div', {}, h('strong', {}, n.name), h('small', {}, ` ${PASSIVE_TYPES[n.type] ?? n.type}${n.ascendancy ? ', ' + n.ascendancy : ''}`),
        h('ul', { class: 'lines' }, n.lines.map(Dom.statLine)),
        n.needsAttribute && h('p', { class: 'hint' }, 'Há pontos de atributo no caminho: escolha acima no que viram.')),
      n.allocated ? h('span', { class: 'hint' }, 'Alocada')
        : h('button', { class: 'strong', onclick: () => Build.change(r => `Passiva ${n.name} alocada por ${pointsLabel(r.added)}`, 'passive_allocate', { id: n.id, attribute: byId('attribute').value }) },
          `Alocar · ${n.cost} ${n.cost === 1 ? 'pt' : 'pts'}`))));
  }

  return { renderPoints, renderFound, setDefaultAttribute };
})();
