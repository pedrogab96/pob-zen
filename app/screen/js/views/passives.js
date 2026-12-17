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

  // A path with attribute passives asks which attribute they give, in the window of the tree; the others are allocated at once.
  function allocate(n) {
    const node = TreeModel.state.byId.get(n.id);
    if (n.needsAttribute && node) TreeDetails.choose(node, n.cost);
    else Build.change(r => `Passiva ${n.name} alocada por ${pointsLabel(r.added)}`, 'passive_allocate', { id: n.id });
  }

  function pick(id) {
    if (TreeModel.state.picked === id) { TreeDetails.select(null); return; }
    for (const li of byId('list').children) li.classList.toggle('picked', +li.dataset.id === id || li.dataset.id === String(id));
    Tree.focusPassive(id);
  }

  function renderFound() {
    const found = State.found;
    byId('foundText').textContent = !found ? '' : !found.total ? 'Nada encontrado. Tente outra palavra em inglês.' : found.total > found.list.length ? `Mostrando ${found.list.length} de ${found.total}. Escreva mais para reduzir.` : `${found.total} ${found.total === 1 ? 'resultado' : 'resultados'}`;
    byId('list').replaceChildren(...(found?.list ?? []).map(n => h('li', { 'data-id': n.id, class: n.id === TreeModel.state.picked ? 'picked' : null, onclick: ev => { if (!ev.target.closest('button')) pick(n.id); } },
      h('div', {}, h('strong', {}, n.name), h('small', {}, ` ${PASSIVE_TYPES[n.type] ?? n.type}${n.ascendancy ? ', ' + n.ascendancy : ''}`),
        h('ul', { class: 'lines' }, n.lines.map(Dom.statLine))),
      n.allocated ? h('span', { class: 'hint' }, 'Alocada')
        : h('button', { class: 'strong', onclick: () => allocate(n) },
          `Alocar · ${n.cost} ${n.cost === 1 ? 'pt' : 'pts'}`))));
  }

  // The list starts hidden, beside the map; the slim handle opens and closes it.
  byId('toggleList').onclick = () => {
    const list = byId('passivesList'), btn = byId('toggleList');
    list.hidden = !list.hidden;
    btn.setAttribute('aria-expanded', String(!list.hidden));
    btn.textContent = list.hidden ? '‹' : '›';
    btn.title = list.hidden ? 'Mostrar a lista de passivas' : 'Esconder a lista de passivas';
    if (!list.hidden) { Build.searchPassives(); byId('search').focus(); }
  };

  return { renderPoints, renderFound };
})();
