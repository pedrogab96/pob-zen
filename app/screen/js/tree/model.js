'use strict';
// Tree part 1: the nodes the engine sends for the `tree` command. The card and the click use them; the drawing comes from PoB.
const TreeModel = (() => {
  // State of the tree that the other parts read. Only load() and TreeDetails change the selected node.
  const state = {
    loaded: false,
    nodes: [], byId: new Map(),
    version: '', totalNodes: 0, allocated: 0,
    selected: null,   // node in the side card (clicked)
    hovered: null,    // node under the mouse (hover card)
    searchText: '',   // text in the tree search box
  };

  // Hidden nodes and decorations (OnlyImage) are left out, as in PoB.
  // "allocated" comes from the engine's total, so the number on screen is the same the engine counts.
  function load(r) {
    state.nodes = r.nodes.filter(n => !n.hidden && n.type !== 'OnlyImage');
    state.byId = new Map(state.nodes.map(n => [n.id, n]));
    state.allocated = r.total.allocated;
    state.version = r.version;
    state.totalNodes = r.total.nodes;
    state.selected = (state.selected && state.byId.get(state.selected.id)) || null;
    state.hovered = null;
    state.loaded = true;
  }

  return { state, load };
})();
