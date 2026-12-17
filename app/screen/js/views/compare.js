'use strict';
// Compare tab: the build that is open against a second build loaded only to be read. The engine calculates both,
// one after the other, so every number is the engine's. The other build is never edited or saved.
const Compare = (() => {
  const { h } = Dom;
  const byId = Dom.byId;
  const enemyName = e => ENEMIES[e.enemy.typeId] ?? e.enemy.type ?? 'inimigo não definido';
  const calculation = e => `${e.skill.minion ?? e.skill.name} contra ${enemyName(e)}, nível ${e.enemy.level}`;

  // Opens the other build in the engine to take its numbers, then puts the current build back.
  async function load(file) {
    if (Engine.busy()) return;
    Dom.notice('');
    let other;
    try {
      other = await Engine.request('open', { xml: file.xml, name: file.name });
    } catch (e) {
      if (e.message) Dom.notice(e.message, true);
    }
    try {
      await Engine.request('open', { xml: State.current.xml, name: State.current.name });
    } catch (e) {
      return Build.crashed(e.message || 'Não consegui voltar à sua build.');
    }
    if (!other) return;
    State.other = other;
    render();
    App.showTab('Compare');
  }

  // Passives of the tree the build uses (its active spec), read from the build's own file.
  function passivesOf(xml) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const active = Number(doc.querySelector('Tree')?.getAttribute('activeSpec') || 1);
    const spec = doc.querySelectorAll('Tree > Spec')[active - 1] ?? doc.querySelector('Spec');
    return { ids: new Set((spec?.getAttribute('nodes') || '').split(',').filter(Boolean).map(Number)), version: spec?.getAttribute('treeVersion') };
  }

  // Passives only in this build and only in the other one. They are also coloured on the tree.
  // The number of a passive is only the same inside one version of the game's tree, so builds of two versions are not matched.
  function treeDifference() {
    const mineSpec = passivesOf(State.current.xml), otherSpec = passivesOf(State.other.xml);
    if (mineSpec.version !== otherSpec.version) return { versions: [mineSpec.version, otherSpec.version] };
    const a = mineSpec.ids, b = otherSpec.ids;
    return { mine: new Set([...a].filter(id => !b.has(id))), other: new Set([...b].filter(id => !a.has(id))), both: [...a].filter(id => b.has(id)).length };
  }

  // The tree of the Compare tab is the same drawing as the Tree tab, moved here while this tab is open.
  // The colours follow the passives allocated now, so a click in the Tree tab shows up here at once.
  const treeHost = h('div', { class: 'compare-tree-stage' });
  function markTree(on) {
    const other = State.other && passivesOf(State.other.xml), mine = State.current && passivesOf(State.current.xml);
    const st = TreeModel.state;
    const same = on && other && mine.version === other.version;
    st.compare = same ? {
      otherAll: other.ids,
      mine: { has: id => !!st.byId.get(id)?.allocated && !other.ids.has(id) },
      other: { has: id => !st.byId.get(id)?.allocated && other.ids.has(id) },
    } : null;
    TreeCanvas.rebuild();
  }

  // Moves the tree drawing into the Compare tab (on) or back to the Tree tab (off).
  function showTree(on) {
    const stage = byId('treeStage');
    if (on && State.other) treeHost.append(stage);
    else byId('tree').querySelector('.tree-body').prepend(stage);
    markTree(on && !!State.other);
    Tree.appear();
  }

  const compareOpen = () => !byId('compare').hidden;

  function clear() {
    State.other = null;
    render();
    App.showTab('Items');
  }

  function render() {
    const other = State.other, now = State.current;
    byId('tabCompare').hidden = !other;
    if (!other) {
      if (compareOpen()) showTree(false); else markTree(false);
      byId('compare').replaceChildren();
      if (compareOpen()) App.showTab('Items');
      return;
    }
    const diff = treeDifference();
    const numbers = new Map(other.numbers.map(n => [n.id, n]));
    const mine = new Map(now.numbers.map(n => [n.id, n]));
    const ids = [...mine.values(), ...other.numbers.filter(n => !mine.has(n.id))];
    const tables = Changes.GROUPS.flatMap(([group, title]) => {
      const rows = ids.filter(n => Changes.groupOf(n) === group);
      return rows.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, title), h('th', {}, 'Esta'), h('th', {}, 'Outra'), h('th', {}, 'Diferença'))),
        h('tbody', {}, rows.map(n => {
          const a = mine.get(n.id), b = numbers.get(n.id);
          const dif = a && b ? Dom.difference(b, a) : { text: a ? 'só nesta' : 'só na outra', className: '' };
          return h('tr', { class: dif ? 'changed' : null },
            h('th', { title: n.label }, (n.skill ?? LABELS[n.label] ?? n.label) + (n.id.endsWith('UnreservedPercent') ? ', em %' : '')),
            h('td', {}, a?.text ?? 'não há'), h('td', {}, b?.text ?? 'não há'), h('td', { class: dif?.className }, dif?.text ?? ''));
        }))) : [];
    });

    const itemOf = (e, slot) => e.items.find(x => x.slot === slot)?.item?.name ?? 'vazio';
    const itemCell = (e, slot) => { const it = e.items.find(x => x.slot === slot)?.item; return h('td', {}, h('span', { class: it ? 'r-' + it.rarity : 'empty' }, it?.name ?? 'vazio'), it?.sockets?.length ? h('small', { class: 'hint compare-sockets' }, 'Encaixes: ' + it.sockets.map(x => x.name ?? 'vazio').join(', ')) : null); };
    const slots = [...new Set([...now.items, ...other.items].map(x => x.slot))];
    const gear = h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Equipamento'), h('th', {}, 'Esta'), h('th', {}, 'Outra'))),
      h('tbody', {}, slots.map(slot => {
        const a = itemOf(now, slot), b = itemOf(other, slot);
        return h('tr', { class: a !== b ? 'changed' : null }, h('th', {}, slotName(slot)), itemCell(now, slot), itemCell(other, slot));
      })));

    // The skills of each build, as in the Gems tab but only to read: the active gems first, then the supports.
    const gemName = (gem, diff) => h('span', { class: 'compare-gem' + (gem.support ? ' compare-support' : '') + (diff ? ' compare-gem-diff' : ''), title: `${gem.name}, nível ${gem.level}${gem.enabled ? '' : ', desativada'}` },
      GemIcon(gem), h('small', {}, gem.name), h('small', {}, gem.enabled ? `Nível ${gem.level}` : 'Desativada'));
    // A skill is told apart by its active gem; two builds with the same one are put on the same row.
    const keyOf = g => g.gems.find(x => !x.support)?.name ?? g.label ?? '';
    const groupBox = (g, other, side) => !g ? h('article', { class: 'compare-group compare-group-empty' }, h('div', { class: 'compare-group-name' }, `Não há essa skill ${side}`))
      : h('article', { class: 'compare-group' + (g.enabled ? '' : ' gem-group-disabled') + (other ? '' : ' compare-group-only') },
        h('div', { class: 'compare-group-name' }, g.label || keyOf(g) || 'Grupo de gemas', g.main && h('small', { class: 'gem-main-badge' }, 'Em cálculo'), !other && h('small', { class: 'compare-only' }, 'só ' + (side === 'nesta build' ? 'nesta' : 'na outra'))),
        h('div', { class: 'compare-gems' }, [...g.gems.filter(x => !x.support), ...g.gems.filter(x => x.support)]
          .map(x => gemName(x, !!other && !other.gems.some(y => y.name === x.name)))));
    function skillRows() {
      const mineGroups = now.skillGroups.filter(g => g.gems.length), left = other.skillGroups.filter(g => g.gems.length), rows = [];
      for (const g of mineGroups) {
        const at = left.findIndex(o => keyOf(o) === keyOf(g));
        rows.push([g, at < 0 ? null : left.splice(at, 1)[0]]);
      }
      return [...rows, ...left.map(o => [null, o])];
    }
    const skills = h('div', { class: 'compare-skills' },
      h('div', { class: 'compare-skill-head' }, h('h3', {}, 'Skills desta build'), h('h3', {}, 'Skills da outra')),
      h('p', { class: 'hint' }, 'Skills iguais ficam na mesma linha. Gemas de suporte que só um lado tem ficam com borda e fundo coloridos.'),
      skillRows().map(([a, b]) => h('div', { class: 'compare-skill-row' }, groupBox(a, b, 'nesta build'), groupBox(b, a, 'na outra'))));
    const names = ids => [...ids].map(id => TreeModel.state.byId.get(id)).filter(n => n && (n.type === 'Notable' || n.type === 'Keystone')).map(n => n.name).sort();
    const treeColumn = (label, className, ids) => h('div', {}, h('strong', { class: className }, label), ` ${ids.size} passivas`,
      TreeModel.state.loaded && h('p', { class: 'hint' }, names(ids).join(', ') || 'Nenhuma notable ou keystone.'));
    const tree = diff.versions ? h('div', { class: 'compare-tree' }, h('h3', {}, 'Árvore de passivas'),
      h('p', {}, `As árvores são de versões diferentes do jogo (esta: ${diff.versions[0]}, outra: ${diff.versions[1]}). O número de cada passiva muda de uma versão para a outra, por isso não dá para ver a diferença na árvore. As skills, o equipamento e os números valem normalmente.`))
      : h('div', { class: 'compare-tree' }, h('h3', {}, 'Árvore de passivas'),
      h('p', {}, `${diff.both} passivas em comum. Os caminhos seguem o que está marcado na aba Árvore: se você mudar lá, muda aqui.`),
      h('p', { class: 'tree-legend' }, h('span', { class: 'legend-mine' }, 'Laranja: só nesta build'), ' · ', h('span', { class: 'legend-other' }, 'Roxo: só na outra')),
      h('div', { class: 'compare-tree-cols' }, treeColumn('Só nesta build', 'legend-mine', diff.mine), treeColumn('Só na outra', 'legend-other', diff.other)),
      treeHost);
    byId('compare').replaceChildren(
      h('div', { class: 'compare-top' },
        h('p', {}, h('strong', {}, 'Esta: '), `${now.name}. ${calculation(now)}.`),
        h('p', {}, h('strong', {}, 'Outra: '), `${other.name}. ${calculation(other)}.`),
        h('p', { class: 'hint' }, 'Cada build é calculada com a skill e o inimigo dela, como estão no arquivo. A diferença mostra a outra em relação a esta. A outra build só é lida: não muda e não é salva.'),
        h('button', { id: 'compareClear', onclick: clear }, 'Parar de comparar')),
      skills,
      tree,
      h('div', {}, gear, ...tables));
    if (compareOpen()) showTree(true);
  }

  return { load, render, showTree };
})();
