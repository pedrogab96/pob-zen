'use strict';
// Result: headline (damage), defences (EHP and biggest hit) and what the numbers consider.
const Summary = (() => {
  const { h, mark } = Dom;
  const byId = Dom.byId;

  const enemyName = () => ENEMIES[State.current.enemy.typeId] ?? State.current.enemy.type ?? 'inimigo não definido';

  function render() {
    headline();
    attributes();
    defense();
    context();
  }

  // What matters first: how hard the build hits.
  function headline() {
    const e = State.current, k = e.skill;
    byId('headline').replaceChildren(
      h('h2', {}, k.average ? 'Dano médio' : 'Dano por segundo'),
      h('p', { class: 'big damage' }, h('strong', { id: 'damage' }, k.text), mark(State.previous && Dom.difference(State.damageOf(e), State.damageOf(State.previous)))),
      h('p', { class: 'hint' }, `${k.minion ?? k.name} contra ${enemyName()}, nível ${e.enemy.level}`),
      k.disabled !== undefined ? h('p', { class: 'worse' }, 'O motor não calcula esta skill assim: ' + (k.disabled || 'skill desligada')) : '');
  }

  // Character totals come from the engine, and stay visible in every editor tab.
  function attributes() {
    const values = State.current.attributes;
    byId('attributes').replaceChildren(
      h('h2', {}, 'Atributos'),
      h('dl', { class: 'character-attributes' }, ['Strength', 'Dexterity', 'Intelligence'].flatMap(name => [
        h('dt', {}, name),
        h('dd', { class: 'attribute-' + name.toLowerCase() },
          values?.[name] == null ? 'não há' : Dom.formatNumber(values[name], 0)),
      ])));
  }

  // And how much the build can take.
  function defense() {
    const e = State.current;
    const protection = text => {
      const [, value, rest] = text.match(/^(\S+) \((.+)\)$/) ?? [null, text];
      return rest === 'Immune' ? 'imune' : [h('small', {}, rest && rest + ' de sobra'), ' ' + value];
    };
    const cell = (id, as = t => t) => h('td', {}, mark(State.changed(id)), ' ', as(State.numberOf(e, id)?.text ?? 'não há'));
    byId('defense').replaceChildren(
      h('h2', {}, 'Quanto você aguenta (EHP)'),
      h('p', { class: 'big' }, h('strong', {}, State.numberOf(e, 'TotalEHP')?.text ?? 'não há'), mark(State.changed('TotalEHP'))),
      h('p', { class: 'hint' }, 'Dano que os golpes do inimigo precisam somar, em média, para te matar.'),
      h('div', { class: 'reserves' }, RESERVES.filter(([id]) => State.numberOf(e, id)).map(([id, name]) =>
        h('div', {}, h('small', {}, name), h('strong', {}, State.numberOf(e, id).text), mark(State.changed(id))))),
      h('table', { class: 'types' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Tipo de dano'), h('th', {}, 'Proteção'), h('th', {}, 'Maior golpe que aguenta'))),
        h('tbody', {}, DAMAGE_TYPES.map(([name, cssClass, protectionId, hitId]) =>
          h('tr', {}, h('th', { class: cssClass }, name), cell(protectionId, protection), cell(hitId))))));
  }

  function context() {
    const { skill: k, enemy: en } = State.current;
    const conditions = en.conditions.map(c => {
      const name = CONDITIONS[c.var] ?? c.label.replace(/[:?]\s*$/, '');
      return c.value === true ? name : `${name}: ${c.value}`;
    });
    if (en.quests) conditions.push(`${en.quests} recompensas de missão`);
    byId('context').replaceChildren(
      h('h2', {}, 'As contas consideram'),
      h('p', {}, h('strong', {}, k.name), ` nível ${k.level}`, k.supports.length > 0 && ' com ' + k.supports.join(', '),
        k.info && '. ' + translateInfo(k.info), k.info2 && '. ' + k.info2, '.'),
      h('p', {}, h('strong', {}, enemyName()), ` nível ${en.level}. Resistências antes das suas curses e Exposure: fogo ${en.fire ?? 0}%, gelo ${en.cold ?? 0}%, raio ${en.lightning ?? 0}%, caos ${en.chaos ?? 0}%. Armour ${Dom.formatNumber(en.armour ?? 0, 0)}, Evasion ${Dom.formatNumber(en.evasion ?? 0, 0)}.`),
      h('p', {}, h('strong', {}, 'Condições ligadas: '), (conditions.join(', ') || 'nenhuma') + '.'));
  }

  return { render };
})();
