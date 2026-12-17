'use strict';
// Warnings: what the engine said about the build, and the lines it does not calculate.
const Warnings = (() => {
  const { h, formatNumber } = Dom;
  const byId = Dom.byId;

  // One warning as a card: a short title in bold, then the text under it.
  const card = (title, body, names) => h('li', { class: 'warn-item' },
    h('strong', { class: 'warn-title' }, title),
    h('span', { class: 'warn-body' }, body),
    names && h('ul', { class: 'warn-names' }, names.map(n => h('li', {}, n))));

  function render() {
    const e = State.current;
    const gems = State.lostGems, passives = State.lostPassives;
    const cards = [];
    if (gems.length) cards.push(card(
      'Gemas fora do motor',
      gems.length === 1 ? 'A versão do motor não conhece esta gema. Ela saiu da build. O arquivo salvo também fica sem ela.'
        : 'A versão do motor não conhece estas gemas. Elas saíram da build. O arquivo salvo também fica sem elas.',
      gems));
    if (passives.length) cards.push(card(
      'Passivas fora do motor',
      'O motor não liga estas passivas ao resto da árvore, então elas ficam fora das contas. O arquivo salvo também fica sem elas.',
      passives));
    if (e.treeVersion !== e.latestTreeVersion) cards.push(card(
      'Árvore antiga',
      `Esta build usa a árvore ${formatNumber(e.treeVersion, 1)}. A mais nova do motor é a ${formatNumber(e.latestTreeVersion, 1)}, então algumas passivas podem ser diferentes do jogo de hoje.`));
    for (const text of e.warnings) cards.push(card(warningTitle(text), translateWarning(text)));

    const origins = [...new Set(e.outside.map(f => f.origin))];
    const lines = e.outside.length;
    byId('warningCount').textContent = cards.length + lines || '';
    byId('warnings').replaceChildren(
      h('h3', {}, 'Sobre esta build'),
      h('ul', { class: 'warn-list' }, cards.length ? cards : h('li', { class: 'warn-item' }, h('span', { class: 'warn-body' }, 'Nenhum aviso.'))),
      h('h3', {}, 'O que o motor não calcula'),
      h('p', { class: 'hint' }, origins.length ? 'Estas linhas estão na build, mas não entram em nenhum número desta tela.' : 'Nenhuma linha da build ficou fora das contas.'),
      ...origins.map(o => {
        const own = e.outside.filter(f => f.origin === o);
        return h('div', { class: 'outside' },
          h('div', { class: 'outside-head' }, h('strong', { class: 'outside-origin' }, o)),
          h('ul', { class: 'outside-lines' }, own.map(f => h('li', {}, f.line))));
      }));
  }

  return { render };
})();
