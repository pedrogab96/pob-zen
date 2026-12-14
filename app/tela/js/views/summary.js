'use strict';
// Resultado: manchete (dano), defesas (EHP e maior golpe) e o que as contas consideram.
const Summary = (() => {
  const { h, marca, numero } = Dom;
  const byId = Dom.byId;

  const enemyName = () => ENEMIES[State.current.inimigo.tipoId] ?? State.current.inimigo.tipo ?? 'inimigo não definido';

  function render() {
    headline();
    defense();
    context();
  }

  // O que importa primeiro: quanto a build bate.
  function headline() {
    const e = State.current, k = e.skill;
    byId('manchete').replaceChildren(
      h('h2', {}, k.media ? 'Dano médio' : 'Dano por segundo'),
      h('p', { class: 'grande dano' }, h('strong', { id: 'dano' }, k.texto), marca(State.previous && Dom.diferenca(State.damageOf(e), State.damageOf(State.previous)))),
      h('p', { class: 'dica' }, `${k.minion ?? k.nome} contra ${enemyName()}, nível ${e.inimigo.nivel}`),
      k.desligada !== undefined ? h('p', { class: 'pior' }, 'O motor não calcula esta skill assim: ' + (k.desligada || 'skill desligada')) : '');
  }

  // E quanto a build aguenta.
  function defense() {
    const e = State.current;
    const protection = texto => {
      const [, valor, resto] = texto.match(/^(\S+) \((.+)\)$/) ?? [null, texto];
      return resto === 'Immune' ? 'imune' : [h('small', {}, resto && resto + ' de sobra'), ' ' + valor];
    };
    const cell = (id, como = t => t) => h('td', {}, marca(State.changed(id)), ' ', como(State.numberOf(e, id)?.texto ?? 'não há'));
    byId('defesa').replaceChildren(
      h('h2', {}, 'Quanto você aguenta (EHP)'),
      h('p', { class: 'grande' }, h('strong', {}, State.numberOf(e, 'TotalEHP')?.texto ?? 'não há'), marca(State.changed('TotalEHP'))),
      h('p', { class: 'dica' }, 'Dano que os golpes do inimigo precisam somar, em média, para te matar.'),
      h('div', { class: 'reservas' }, RESERVES.filter(([id]) => State.numberOf(e, id)).map(([id, nome]) =>
        h('div', {}, h('small', {}, nome), h('strong', {}, State.numberOf(e, id).texto), marca(State.changed(id))))),
      h('table', { class: 'tipos' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Tipo de dano'), h('th', {}, 'Proteção'), h('th', {}, 'Maior golpe que aguenta'))),
        h('tbody', {}, DAMAGE_TYPES.map(([nome, classe, idProtecao, idGolpe]) =>
          h('tr', {}, h('th', { class: classe }, nome), cell(idProtecao, protection), cell(idGolpe))))));
  }

  function context() {
    const { skill: k, inimigo: i } = State.current;
    const cond = i.condicoes.map(c => {
      const nome = CONDITIONS[c.var] ?? c.rotulo.replace(/[:?]\s*$/, '');
      return c.valor === true ? nome : `${nome}: ${c.valor}`;
    });
    if (i.missoes) cond.push(`${i.missoes} recompensas de missão`);
    byId('contexto').replaceChildren(
      h('h2', {}, 'As contas consideram'),
      h('p', {}, h('strong', {}, k.nome), ` nível ${k.nivel}`, k.suportes.length > 0 && ' com ' + k.suportes.join(', '),
        k.info && '. ' + translateInfo(k.info), k.info2 && '. ' + k.info2, '.'),
      h('p', {}, h('strong', {}, enemyName()), ` nível ${i.nivel}. Resistências antes das suas curses e Exposure: fogo ${i.fogo ?? 0}%, gelo ${i.gelo ?? 0}%, raio ${i.raio ?? 0}%, caos ${i.caos ?? 0}%. Armour ${numero(i.armour ?? 0, 0)}, Evasion ${numero(i.evasion ?? 0, 0)}.`),
      h('p', {}, h('strong', {}, 'Condições ligadas: '), (cond.join(', ') || 'nenhuma') + '.'));
  }

  return { render };
})();
