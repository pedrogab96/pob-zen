'use strict';
// Tree part 6: what a click on a node does. A normal passive is allocated (with the path to it) or removed at once.
// An attribute passive asks which attribute it gives, as PoB does, in a small window (the dialog #attributeChoice).
const TreeDetails = (() => {
  const dialog = Dom.byId('attributeChoice');
  const { state } = TreeModel;
  const T = TREE_TEXTS;
  const button = (text, cssClass, onclick) => Dom.h('button', { class: cssClass, onclick }, text);

  // Marks the node on the map.
  function select(n) {
    state.selected = n;
    state.picked = null;  // the gold ring of the list goes away with any click on the map
    Dom.byId('list').querySelector('.picked')?.classList.remove('picked');
    TreeCanvas.requestDraw();
  }

  // Opens the window with the attributes the engine offers for this node.
  function choose(n, cost = n.cost) {
    select(n);
    Engine.request('passive_info', { id: n.id, mode: state.mode }, { quiet: true }).then(info => {
      if (state.selected !== n || !info.attributes) return;
      const close = () => dialog.close();
      const pick = (label, cssClass, command, data, message) => button(label, cssClass, () => { close(); Build.change(message, command, data); });
      const points = T.points(cost);
      const buttons = info.attributes.map(name => pick(T.allocateAs(name, points), 'strong', 'passive_allocate', { id: n.id, attribute: name, mode: state.mode }, r => T.allocated(n.name, r.added)));
      Dom.byId('attributeTitle').textContent = n.name || T.noName;
      Dom.byId('attributeHintText').textContent = T.attributeHint;
      Dom.byId('attributeButtons').replaceChildren(...buttons, button(T.cancel, '', close));
      if (!dialog.open) dialog.showModal();
    }, () => {});  // without the engine's answer nothing opens
  }

  // A click on the map does what PoB's click does: it allocates the passive (and the path to it), or removes one the build has.
  // The passive lights (or goes dark) at once, with the path the engine gave on hover; the numbers and the real tree come from the engine.
  // Clicks made while the engine works wait in line, in order. When the engine refuses, the marks go and the notice says why.
  let line = Promise.resolve();
  const idle = () => new Promise(resolve => { const wait = () => Engine.busy() ? setTimeout(wait, 20) : resolve(); wait(); });

  function click(n) {
    const starter = !n || n.type === 'ClassStart' || n.type === 'AscendClassStart';
    if (starter) { select(n); return line; }
    const allocates = !n.allocated && n.cost !== undefined;
    if (n.attribute && allocates) { choose(n); return line; }
    if (!(n.allocated || allocates)) { select(n); return line; }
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
      if (allocates) await Build.change(r => T.allocated(n.name, r.added), 'passive_allocate', data);
      else await Build.change(T.removed(n.name), 'passive_remove', data);
      TreeModel.unmark(marks);
      TreeCanvas.rebuild();
    });
    return line;
  }

  return { click, choose, select };
})();
