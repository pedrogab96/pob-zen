'use strict';
// Tree part 6: the card of the clicked node (name, type, whether it is in the build and what it costs), with the Add and Remove buttons.
// Attribute passives (and passives with one on the way) ask which attribute they give, as PoB does.
const TreeDetails = (() => {
  const box = Dom.byId('treeDetail');
  const { state } = TreeModel;
  const T = TREE_TEXTS;
  const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  const hint = text => Object.assign(el('p', text), { className: 'hint' });

  // Marks the node and shows its card at once, with what the tree already knows.
  function select(n) {
    state.selected = n;
    TreeCanvas.requestDraw();
    if (!n) {
      box.replaceChildren(Object.assign(document.createElement('p'), { className: 'hint', textContent: T.hint }));
      return;
    }
    render(n, null);
  }

  // The same card, and then the engine's details (which attributes it can give).
  function show(n) {
    select(n);
    if (n && (n.allocated || n.cost !== undefined)) {
      Engine.request('passive_info', { id: n.id, mode: state.mode }, { quiet: true }).then(info => {
        if (state.selected === n) render(n, info);
      }, () => {});  // without the details the card keeps the plain buttons
    }
  }

  function render(n, info) {
    const cost = n.cost === undefined ? T.costNone
      : n.cost === 0 ? T.costDone
      : T.points(n.cost);
    const rows = [[T.type, T.nodeTypes[n.type] ?? n.type], [T.inBuild, n.allocated ? T.yes : T.no], [T.cost, cost]];
    if (n.ascendancy) rows.push([T.ascendancy, n.ascendancy]);
    if (n.weaponSet) rows.push([T.weaponSet, T.modeSetShort(n.weaponSet)]);
    const dl = document.createElement('dl');
    dl.append(...rows.flatMap(([label, text]) => [el('dt', label), el('dd', text)]));
    box.replaceChildren(el('h3', n.name || T.noName), dl, ...actions(n, info));
  }

  const button = (text, cssClass, onclick) => Object.assign(document.createElement('button'), { textContent: text, className: cssClass, onclick });

  // Add or remove the passive. The build changes through the engine; the tree is asked again when the build changes.
  function actions(n, info) {
    const starter = n.type === 'ClassStart' || n.type === 'AscendClassStart';
    const choices = info?.attributes;
    if (n.allocated && !starter) {
      const remove = button(T.remove, '', () => Build.change(T.removed(n.name), 'passive_remove', { id: n.id, mode: state.mode }));
      if (!choices) return [remove];
      return [hint(T.attributeHint), ...choices.map(name => {
        const b = button(T.switchTo(name), name === info.attribute ? 'strong' : '', () => Build.change(T.switched(n.name, name), 'passive_attribute', { id: n.id, attribute: name }));
        b.disabled = name === info.attribute;
        return b;
      }), remove];
    }
    if (!n.allocated && n.cost !== undefined) {
      const points = T.points(n.cost);
      const allocate = (label, attribute) => button(label, 'strong', () => Build.change(r => T.allocated(n.name, r.added), 'passive_allocate', { id: n.id, attribute, mode: state.mode }));
      if (choices) return [hint(info.name === 'Attribute' ? T.attributeHint : T.attributePathHint), ...choices.map(name => allocate(T.allocateAs(name, points), name))];
      return [allocate(state.mode ? T.allocateIn(state.mode, points) : T.allocate(points))];
    }
    return [];
  }

  // A click on the map does what PoB's click does: it allocates the passive (and the path to it), or removes one the build has.
  // An attribute passive has to be told which attribute it gives, so its card stays open with the choice.
  // The passive lights (or goes dark) at once, with the path the engine gave on hover; the numbers and the real tree come from the engine.
  // Clicks made while the engine works wait in line, in order. When the engine refuses, the marks go and the card shows why.
  let line = Promise.resolve();
  const idle = () => new Promise(resolve => { const wait = () => Engine.busy() ? setTimeout(wait, 20) : resolve(); wait(); });

  function click(n) {
    const starter = !n || n.type === 'ClassStart' || n.type === 'AscendClassStart';
    const allocates = !starter && !n.allocated && n.cost !== undefined && !n.attribute;
    if (starter || !(n.allocated || allocates)) { show(n); return line; }
    const info = state.info.get(n.id);
    const ids = allocates ? (info ? [n.id, ...info.pathIds] : n.cost === 1 ? [n.id] : [])
      : [n.id, ...(info?.dependIds ?? [])];
    const marks = TreeModel.mark(ids.map(id => ({ id, allocated: allocates, weaponSet: allocates && state.mode ? state.mode : undefined })));
    select(n);
    TreeCanvas.rebuild();
    const mode = state.mode, data = { id: n.id, mode, tree: { have: undefined } };
    line = line.then(async () => {
      await idle();
      data.tree.have = state.stamp;  // read now: the tree may have changed while this click waited
      const changed = allocates ? await Build.change(r => T.allocated(n.name, r.added), 'passive_allocate', data)
        : await Build.change(T.removed(n.name), 'passive_remove', data);
      TreeModel.unmark(marks);
      TreeCanvas.rebuild();
      if (!changed && state.selected?.id === n.id) show(state.byId.get(n.id));
    });
    return line;
  }

  return { show, click };
})();
