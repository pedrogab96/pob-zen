'use strict';
// Avisos: o que o motor avisou sobre a build e as linhas que ele não calcula.
const Warnings = (() => {
  const { h, numero } = Dom;
  const byId = Dom.byId;

  function render() {
    const e = State.current;
    const avisos = e.avisos.map(translateWarning);
    if (e.arvore !== e.arvoreAtual) avisos.unshift(`Esta build usa a árvore de passivas ${numero(e.arvore, 1)}. A mais nova do motor é a ${numero(e.arvoreAtual, 1)}: no jogo de hoje, algumas passivas podem ser diferentes.`);
    if (State.lostPassives.length) avisos.unshift(`O motor deixou de fora ${State.lostPassives.length === 1 ? 'uma passiva que está' : State.lostPassives.length + ' passivas que estão'} no arquivo, por falta de ligação com o resto da árvore: ${State.lostPassives.join(', ')}. A cópia salva também fica sem isso.`);
    const origens = [...new Set(e.fora.map(f => f.origem))];
    byId('quantosAvisos').textContent = avisos.length + e.fora.length || '';
    byId('avisos').replaceChildren(
      h('h3', {}, 'Sobre esta build'),
      h('ul', { class: 'lista' }, avisos.length ? avisos.map(a => h('li', {}, a)) : h('li', {}, 'Nenhum aviso.')),
      h('h3', {}, 'O que o motor não calcula'),
      h('p', { class: 'dica' }, origens.length ? 'Estas linhas estão na build, mas não entram em nenhum número desta tela.' : 'Nenhuma linha da build ficou fora das contas.'),
      ...origens.map(o => h('div', { class: 'fora' }, h('strong', {}, o), h('ul', {}, e.fora.filter(f => f.origem === o).map(f => h('li', {}, f.linha))))));
  }

  return { render };
})();
