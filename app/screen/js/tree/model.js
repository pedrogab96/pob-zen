'use strict';
// Tree part 1: what the engine sends for the `tree` command (positions, links and state of each node), already filtered the way PoB draws it.
// The positions and the arcs come from PoB. Nothing here computes geometry: the screen only draws what the engine gives.
const TreeModel = (() => {
  // Sizes and colors, on PoB's scale. Radius is the dot drawn under the art; the art itself uses the node's frame size from the engine.
  const STYLE = {
    radius: { Normal: 2.2, Notable: 4.5, Keystone: 6.5, Socket: 4.5, ClassStart: 7, AscendClassStart: 6, Mastery: 3 },
    // Art size used only when the engine does not give the node's frame size.
    size: { Normal: 37, Notable: 54, Keystone: 82, Socket: 76, ClassStart: 37, AscendClassStart: 8, Mastery: 37 },
    color: { free: '#5d6573', allocated: '#63beff', linkFree: '#2a2e36', linkAllocated: '#b0a080', chosen: '#ece9e2', found: '#ffd84d',
      // Ascendancy lines as PoB draws them: black lines, gold arcs on the orbit. The other ascendancies are faded.
      ascendLine: 'rgba(0, 0, 0, 0.9)', ascendArc: 'rgba(201, 166, 74, 0.9)',
      ascendLineFaded: 'rgba(0, 0, 0, 0.35)', ascendArcFaded: 'rgba(107, 90, 46, 0.5)',
      jewelRing: 'rgba(140, 200, 255, 0.6)',
      // Lines of the weapon sets (WeaponSet1, WeaponSet2, WeaponSet3), the same colours as PoB: dark red, light green, blue.
      weaponSet: { 1: '#dd0022', 2: '#33ff77', 3: '#40a0ff' },
      // The gold rim of the ascendancy nodes and their start diamond.
      compareMine: 'rgba(255, 170, 60, 0.95)', compareOther: 'rgba(225, 90, 255, 0.95)',
      rim: 'rgba(201, 166, 74, 0.95)', rimFaded: 'rgba(107, 90, 46, 0.6)', rimDark: 'rgba(12, 10, 6, 0.9)',
      startFill: 'rgba(28, 24, 16, 0.95)', startFillFaded: 'rgba(12, 12, 12, 0.9)' },
    // The toolkit sheet that has the icon of each node type; the other two are tried when it is missing.
    iconKind: { Notable: 'notableActive', Keystone: 'keystoneActive', Normal: 'normalActive' },
    fallbackKinds: ['normalActive', 'notableActive', 'keystoneActive'],
  };

  // State of the tree that the other parts read. Only load() and TreeDetails change the selected node.
  const state = {
    loaded: false,
    mode: 0,            // weapon set the points go to: 0 = normal points, 1 to 3 = that set (PoB's allocMode)
    nodes: [], byId: new Map(), links: [],
    bounds: null, version: '', totalNodes: 0, allocated: 0,
    stamp: undefined,   // stamp of the last reply: sent back so the engine answers with only the nodes that changed
    backgrounds: [],    // the art around the ring, from the engine: class portraits and ascendancies, with position and size
    background: null,   // the build's class (its portrait and ring are drawn, as PoB does)
    currentAscend: null,// the build's ascendancy, or null
    selected: null,     // node in the side card (clicked)
    picked: null,       // node id chosen in the Passives list (ringed on the map until another is chosen)
    hovered: null,      // node under the mouse (hover card)
    preview: null,      // hover colours from the engine: { id, green: Set of path ids, red: Set of dependent ids } or null
    compare: null,      // passives only in this build and only in the one being compared: { mine, other, otherAll: Sets of ids, otherAscend } or null
    searchText: '',     // text in the tree search box
    searchIds: null,    // ids of the nodes the search found (null: no search)
    info: new Map(),    // node id -> the engine's details for the hover card (tooltip lines, path), until the next tree
  };

  const isStart = n => n.type === 'ClassStart' || n.type === 'AscendClassStart';

  // The whole reply as the engine sent it. A light reply (r.light) brings only the nodes that changed: they replace the old ones,
  // and the links and the art stay.
  let full = null;

  // A click lights the passives at once, before the engine answers: the marks are only drawing, and they are taken off when the
  // engine's tree arrives (or the engine refuses). Each mark: { id, allocated, weaponSet, was } (was: the node's own values).
  let marks = [];
  function apply(m) {
    const n = state.byId.get(m.id);
    m.was = n && { n, allocated: n.allocated, weaponSet: n.weaponSet };
    if (n) Object.assign(n, { allocated: m.allocated, weaponSet: m.weaponSet });
  }
  function undo(m) {
    if (m.was) Object.assign(m.was.n, { allocated: m.was.allocated, weaponSet: m.was.weaponSet });
    m.was = null;
  }
  function mark(list) {
    list.forEach(apply);
    marks.push(...list);
    return list;
  }
  function unmark(list) {
    [...list].reverse().forEach(undo);
    marks = marks.filter(m => !list.includes(m));
  }

  // Hidden nodes and decorations (OnlyImage) are left out, as in PoB. Links only join two nodes that are drawn.
  // "allocated" comes from the engine's total, so the number on screen is the same the engine counts.
  function load(r) {
    [...marks].reverse().forEach(undo);
    if (r.light) for (const n of r.nodes) full.nodes.set(n.id, n);
    else full = { nodes: new Map(r.nodes.map(n => [n.id, n])), links: r.links, backgrounds: r.backgrounds, bounds: r.bounds };
    state.nodes = [...full.nodes.values()].filter(n => !n.hidden && n.type !== 'OnlyImage');
    state.byId = new Map(state.nodes.map(n => [n.id, n]));
    state.links = [];
    for (const [ia, ib, arc] of full.links) {
      const a = state.byId.get(ia), b = state.byId.get(ib);
      // PoB draws no link to a class start, and links only nodes of the same ascendancy (an ascendancy's start does link to its own nodes).
      if (!a || !b || a.type === 'ClassStart' || b.type === 'ClassStart') continue;
      if ((a.ascendancy || '') !== (b.ascendancy || '')) continue;
      state.links.push([a, b, arc ?? null]);
    }
    const root = r.roots.find(c => c.current) || null;
    state.backgrounds = full.backgrounds || [];
    state.background = root ? state.backgrounds.find(b => !b.ascendancy && b.class === root.class) || null : null;
    state.currentAscend = r.ascend || null;
    state.bounds = full.bounds;
    state.allocated = r.total.allocated;
    state.version = r.version;
    state.totalNodes = r.total.nodes;
    state.stamp = r.stamp;
    state.selected = (state.selected && state.byId.get(state.selected.id)) || null;
    state.hovered = null;
    state.preview = null;
    state.loaded = true;
    state.info.clear();
    marks.forEach(apply);  // clicks still waiting for the engine stay lit
  }

  return { STYLE, state, isStart, load, mark, unmark };
})();
