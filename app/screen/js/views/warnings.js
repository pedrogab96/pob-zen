'use strict';
// Warnings: what the engine said about the build, and the lines it does not calculate.
const Warnings = (() => {
  const { h, formatNumber } = Dom;
  const byId = Dom.byId;

  function render() {
    const e = State.current;
    const warnings = e.warnings.map(translateWarning);
    if (e.treeVersion !== e.latestTreeVersion) warnings.unshift(`Esta build usa a árvore de passivas ${formatNumber(e.treeVersion, 1)}. A mais nova do motor é a ${formatNumber(e.latestTreeVersion, 1)}: no jogo de hoje, algumas passivas podem ser diferentes.`);
    if (State.lostPassives.length) warnings.unshift(`O motor deixou de fora ${State.lostPassives.length === 1 ? 'uma passiva que está' : State.lostPassives.length + ' passivas que estão'} no arquivo, por falta de ligação com o resto da árvore: ${State.lostPassives.join(', ')}. O arquivo salvo também fica sem isso.`);
    if (State.lostGems.length) warnings.unshift(`Esta versão do motor não conhece ${State.lostGems.length === 1 ? 'uma gema que está' : State.lostGems.length + ' gemas que estão'} no arquivo, e ela${State.lostGems.length === 1 ? ' saiu' : 's saíram'} da build: ${State.lostGems.join(', ')}. O arquivo salvo também fica sem isso.`);
    const origins = [...new Set(e.outside.map(f => f.origin))];
    byId('warningCount').textContent = warnings.length + e.outside.length || '';
    byId('warnings').replaceChildren(
      h('h3', {}, 'Sobre esta build'),
      h('ul', { class: 'list' }, warnings.length ? warnings.map(a => h('li', {}, a)) : h('li', {}, 'Nenhum aviso.')),
      h('h3', {}, 'O que o motor não calcula'),
      h('p', { class: 'hint' }, origins.length ? 'Estas linhas estão na build, mas não entram em nenhum número desta tela.' : 'Nenhuma linha da build ficou fora das contas.'),
      ...origins.map(o => h('div', { class: 'outside' }, h('strong', {}, o), h('ul', {}, e.outside.filter(f => f.origin === o).map(f => h('li', {}, f.line))))));
  }

  return { render };
})();
