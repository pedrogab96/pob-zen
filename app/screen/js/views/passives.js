'use strict';
// Passivas: a busca, os atalhos, os pontos da build e o botão de alocar cada passiva.
const Passives = (() => {
  const { h } = Dom;
  const byId = Dom.byId;
  const pointsLabel = n => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;

  function renderPoints() {
    const [p, c1, c2, asc] = State.current.pontos.map(x => x.join(' de '));
    byId('pontos').textContent = `Pontos usados: ${p}. Conjunto de armas 1: ${c1}. Conjunto de armas 2: ${c2}. Ascendência: ${asc}.`;
  }

  // Pontos de atributo no caminho: começa no atributo que a build mais usa.
  function setDefaultAttribute(a) {
    byId('atributo').value = a.Strength >= a.Dexterity && a.Strength >= a.Intelligence ? 1 : a.Dexterity >= a.Intelligence ? 2 : 3;
  }

  function renderFound() {
    const achados = State.found;
    byId('achadas').textContent = !achados ? 'Escolha um atalho acima ou digite pelo menos 2 letras.'
      : !achados.total ? 'Nenhuma passiva encontrada. Tente outra palavra em inglês.'
      : achados.total > achados.lista.length ? `${achados.total} passivas encontradas. Estas são as ${achados.lista.length} primeiras: escreva mais para reduzir.`
      : `${achados.total} ${achados.total === 1 ? 'passiva encontrada' : 'passivas encontradas'}.`;
    byId('lista').replaceChildren(...(achados?.lista ?? []).map(n => h('li', { 'data-id': n.id },
      h('div', {}, h('strong', {}, n.nome), h('small', {}, ` ${PASSIVE_TYPES[n.tipo] ?? n.tipo}${n.ascendencia ? ', ' + n.ascendencia : ''}`),
        h('ul', { class: 'linhas' }, n.linhas.map(Dom.statLine)),
        n.caminho.length > 0 && h('p', { class: 'dica' }, 'Passa por: ' + n.caminho.join(', ')),
        n.convertidas > 0 && h('p', { class: 'dica' }, `Também passa ${n.convertidas} ${n.convertidas === 1 ? 'passiva' : 'passivas'} de conjunto de armas para os pontos normais.`),
        n.pedeAtributo && h('p', { class: 'dica' }, 'Há pontos de atributo no caminho. Escolha acima no que eles viram.')),
      n.alocada ? h('span', { class: 'dica' }, 'Já alocada')
        : h('button', { class: 'forte', onclick: () => Build.change(r => `Passiva ${n.nome} alocada por ${pointsLabel(r.alocadas)}`, 'passiva_alocar', { id: n.id, atributo: Number(byId('atributo').value) }) },
          `Alocar (${pointsLabel(n.custo)})`))));
  }

  return { renderPoints, renderFound, setDefaultAttribute };
})();
