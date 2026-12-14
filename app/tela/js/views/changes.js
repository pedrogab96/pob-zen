'use strict';
// O que mudou depois de cada ação: a frase com ganho ou perda, e a tabela de todos os números.
const Changes = (() => {
  const { h, numero } = Dom;
  const byId = Dom.byId;
  const GROUPS = [['dano', 'Skill'], ['minion', 'Minion'], ['full', 'Full DPS'], ['atributos', 'Atributos'], ['defesa', 'Defesas']];
  const groupOf = n => /^(Req)?(Str|Dex|Int)(String)?$/.test(n.id) ? 'atributos' : n.grupo;

  function renderChange() {
    const antes = State.previous;
    byId('mudanca').hidden = !antes;
    if (!antes) return;
    const efeito = (nome, agora, era) => {
      const d = agora && era && Dom.diferenca(agora, era);
      const pct = d && agora.n !== undefined && era.n > 0 && `${d.texto[0]}${numero(Math.abs(agora.n / era.n - 1) * 100, 1)}%`;
      return h('span', { class: 'efeito' }, nome + ' ', h('b', { class: d?.classe }, pct || d?.texto || 'igual'));
    };
    byId('mudanca').replaceChildren(h('strong', {}, State.lastChange),
      efeito('Dano', State.damageOf(State.current), State.damageOf(antes)),
      efeito('EHP', State.numberOf(State.current, 'TotalEHP'), State.numberOf(antes, 'TotalEHP')),
      h('button', { id: 'verMudou', onclick: () => App.showTab('Numeros') }, 'Ver tudo que mudou'));
  }

  function renderNumbers() {
    const antes = State.previous;
    const agora = new Map(State.current.numeros.map(n => [n.id, n])), velho = new Map((antes?.numeros ?? []).map(n => [n.id, n]));
    const todos = [...agora.values(), ...[...velho.values()].filter(n => !agora.has(n.id))];
    byId('numeros').replaceChildren(h('div', {}, ...GROUPS.flatMap(([g, titulo]) => {
      const linhas = todos.filter(n => groupOf(n) === g);
      return linhas.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, titulo), antes && h('th', {}, 'Antes'), h('th', {}, 'Agora'), antes && h('th', {}, 'Diferença'))),
        h('tbody', {}, linhas.map(n => {
          const a = agora.get(n.id), b = velho.get(n.id), dif = antes && Dom.diferenca(a, b);
          return h('tr', { 'data-id': n.id, class: dif ? 'mudou' : null },
            h('th', { title: n.rotulo }, (n.skill ?? LABELS[n.rotulo] ?? n.rotulo) + (n.id.endsWith('UnreservedPercent') ? ', em %' : '')),
            antes && h('td', {}, b?.texto ?? 'não há'), h('td', {}, a?.texto ?? 'não há'),
            antes && h('td', { class: dif?.classe }, dif?.texto ?? ''));
        }))) : [];
    })));
  }

  return { renderChange, renderNumbers };
})();
