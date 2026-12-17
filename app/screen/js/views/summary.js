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
      k.disabled !== undefined ? h('p', { class: 'worse' }, 'O motor não calcula esta skill assim: ' + (k.disabled || 'skill desligada')) : '',
      fullDamage(e),
      skillDamage(e));
  }

  // Damage of each skill that hits, from the engine's Full DPS pass with every skill counted. The engine is asked only while the list is open.
  function skillDamage(e) {
    const list = h('ul', {});
    const text = line => list.replaceChildren(h('li', { class: 'hint' }, line));
    let asked = State.skillDamageOpen;
    const fill = async () => {
      text('Calculando...');
      try {
        const { skills } = await Engine.request('skill_damage', {}, { quiet: true });
        if (State.current !== e) return; // the build changed meanwhile: the list for the new one is on its way
        if (!skills.length) return text('Nenhuma skill desta build causa dano.');
        list.replaceChildren(...skills.map(s => h('li', {},
          GemIcon({ name: s.name }),
          h('span', { class: 'skill-name' }, s.count > 1 && `${s.count}x `, s.name, s.skillPart && ` (${s.skillPart})`, s.source && h('small', {}, `via ${s.source}`)),
          h('strong', {}, s.text))));
      } catch {
        if (State.current === e) text('Não consegui calcular agora.');
      }
    };
    const box = h('details', { class: 'full-damage', open: State.skillDamageOpen, ontoggle: () => {
      State.skillDamageOpen = box.open;
      if (box.open && !asked) { asked = true; fill(); }
    } }, h('summary', {}, 'Dano de cada skill'), list);
    if (asked) fill();
    return box;
  }

  // The engine's Full DPS: every skill marked "include in Full DPS" in the build, each one counted with the gear of its own weapon set.
  function fullDamage(e) {
    const total = State.numberOf(e, 'FullDPS');
    if (!total) return '';
    const parts = e.numbers.filter(n => n.id.startsWith('SkillDPS:'));
    return h('div', { class: 'full-damage' },
      h('h3', {}, 'Dano total (Full DPS)'),
      h('p', { class: 'big' }, h('strong', { id: 'fullDamage' }, total.text), mark(State.changed('FullDPS'))),
      h('p', { class: 'hint' }, 'Soma das skills marcadas para o dano total na build. Cada uma é calculada com o equipamento do conjunto de armas dela.'),
      parts.length > 0 && h('details', {},
        h('summary', {}, `O que entra na soma (${parts.length})`),
        h('ul', {}, parts.map(p => h('li', {}, GemIcon({ name: p.skill }), h('span', { class: 'skill-name' }, p.skill), h('strong', {}, p.text), mark(State.changed(p.id)))))));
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
