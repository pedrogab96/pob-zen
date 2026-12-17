'use strict';
// What changed after each action: the sentence with the gain or loss, and the table of every number.
const Changes = (() => {
  const { h, formatNumber } = Dom;
  const byId = Dom.byId;
  const GROUPS = [['damage', 'Skill'], ['minion', 'Minion'], ['full', 'Full DPS'], ['attributes', 'Atributos'], ['defence', 'Defesas']];
  const groupOf = n => /^(Req)?(Str|Dex|Int)(String)?$/.test(n.id) ? 'attributes' : n.group;

  function renderChange() {
    const before = State.previous;
    byId('change').hidden = !before;
    if (!before) return;
    const effect = (name, now, was) => {
      const d = now && was && Dom.difference(now, was);
      const pct = d && now.n !== undefined && was.n > 0 && `${d.text[0]}${formatNumber(Math.abs(now.n / was.n - 1) * 100, 1)}%`;
      return h('span', { class: 'effect' }, name + ' ', h('b', { class: d?.className }, pct || d?.text || 'igual'));
    };
    byId('change').replaceChildren(h('strong', {}, State.lastChange),
      effect('Dano', State.damageOf(State.current), State.damageOf(before)),
      effect('EHP', State.numberOf(State.current, 'TotalEHP'), State.numberOf(before, 'TotalEHP')),
      h('button', { id: 'seeChanges', onclick: () => App.showTab('Numbers') }, 'Ver tudo que mudou'));
  }

  function renderNumbers() {
    const before = State.previous;
    const now = new Map(State.current.numbers.map(n => [n.id, n])), old = new Map((before?.numbers ?? []).map(n => [n.id, n]));
    const all = [...now.values(), ...[...old.values()].filter(n => !now.has(n.id))];
    byId('numbers').replaceChildren(h('div', {}, ...GROUPS.flatMap(([group, title]) => {
      const rows = all.filter(n => groupOf(n) === group);
      return rows.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, title), before && h('th', {}, 'Antes'), h('th', {}, 'Agora'), before && h('th', {}, 'Diferença'))),
        h('tbody', {}, rows.map(n => {
          const a = now.get(n.id), b = old.get(n.id), dif = before && Dom.difference(a, b);
          return h('tr', { 'data-id': n.id, class: dif ? 'changed' : null },
            h('th', { title: n.label }, (n.skill ?? LABELS[n.label] ?? n.label) + (n.id.endsWith('UnreservedPercent') ? ', em %' : '')),
            before && h('td', {}, b?.text ?? 'não há'), h('td', {}, a?.text ?? 'não há'),
            before && h('td', { class: dif?.className }, dif?.text ?? ''));
        }))) : [];
    })));
  }

  return { renderChange, renderNumbers, GROUPS, groupOf };
})();
