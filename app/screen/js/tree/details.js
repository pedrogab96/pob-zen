'use strict';
// Tree part 5: the card of the clicked node (name, type, whether it is in the build and what it costs), with the Add and Remove buttons.
const TreeDetails = (() => {
  const box = Dom.byId('treeDetail');
  const { state } = TreeModel;
  const T = TREE_TEXTS;

  function show(n) {
    state.selected = n;
    TreeCanvas.requestDraw();
    if (!n) {
      box.replaceChildren(Object.assign(document.createElement('p'), { className: 'hint', textContent: T.hint }));
      return;
    }
    const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    const cost = n.cost === undefined ? T.costNone
      : n.cost === 0 ? T.costDone
      : T.points(n.cost);
    const rows = [[T.type, T.nodeTypes[n.type] ?? n.type], [T.inBuild, n.allocated ? T.yes : T.no], [T.cost, cost]];
    if (n.ascendancy) rows.push([T.ascendancy, n.ascendancy]);
    if (n.weaponSet) rows.push([T.weaponSet, T.modeSetShort(n.weaponSet)]);
    const dl = document.createElement('dl');
    dl.append(...rows.flatMap(([label, text]) => [el('dt', label), el('dd', text)]));
    box.replaceChildren(el('h3', n.name || T.noName), dl, ...actions(n));
  }

  // Add or remove the passive. The build changes through the engine; the tree is asked again when the build changes.
  function actions(n) {
    const button = (text, cssClass, onclick) => Object.assign(document.createElement('button'), { textContent: text, className: cssClass, onclick });
    const attribute = () => Number(Dom.byId('attribute').value);
    const starter = n.type === 'ClassStart' || n.type === 'AscendClassStart';
    if (n.allocated && !starter) {
      return [button(T.remove, '', () => Build.change(T.removed(n.name), 'passive_remove', { id: n.id, mode: state.mode }))];
    }
    if (!n.allocated && n.cost !== undefined) {
      return [button(state.mode ? T.allocateIn(state.mode, T.points(n.cost)) : T.allocate(T.points(n.cost)), 'strong', () => Build.change(r => T.allocated(n.name, r.added), 'passive_allocate', { id: n.id, attribute: attribute(), mode: state.mode }))];
    }
    return [];
  }

  return { show };
})();
