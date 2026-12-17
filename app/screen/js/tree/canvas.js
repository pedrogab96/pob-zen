'use strict';
// Tree part 5: what the tree looks like, one layer at a time (bottom up): class portrait, rings, links, glow, node dots, icons, frames,
// search results and the chosen and hovered nodes. Positions, arcs and sizes come from the engine (PoB); the images come from the toolkit (art.js).
// The layers are built once per tree and stay in the video card (gl.js). Moving, zooming and the mouse do not build them again.
const TreeCanvas = (() => {
  const canvas = Dom.byId('treeCanvas');
  const { STYLE, isStart, state } = TreeModel;
  const { SHAPE } = TreeGl;
  let dpr = 1, frame = 0;
  let working = TreeGl.init(canvas);
  let scene = null;    // the layers in the card: { below, above } the hover colours; null when they must be built again
  let overlay = null;  // the batches that the mouse and the search change: { links, nodes }

  // Asks for a drawing only once per frame.
  function requestDraw() { if (!frame) frame = requestAnimationFrame(draw); }

  // The tree or an image changed: the layers are built again in the next drawing.
  function rebuild() {
    if (scene) for (const b of [...scene.below, ...scene.above]) b.free();
    scene = null;
    requestDraw();
  }

  // Reads the canvas size on screen and sets the resolution (with the screen's pixel density).
  // Setting width or height clears the canvas, so it is set only when the size really changed.
  function measure() {
    const r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    TreeViewport.resize(r.width, r.height);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }

  // Where a node is on the screen now (the mouse uses it).
  function screenOf(n) {
    const { k, x, y } = TreeViewport.v;
    return { x: n.x * k + x, y: n.y * k + y };
  }

  // ---- pieces: each one adds its numbers to a list, in the order gl.js reads them ----
  // A colour of the style ('#rrggbb' or 'rgba(...)') as four numbers from 0 to 1.
  const colorCache = new Map();
  function rgba(text) {
    if (!colorCache.has(text)) {
      const [r, g, b, a = 1] = text[0] === '#' ? [1, 3, 5].map(i => parseInt(text.slice(i, i + 2), 16)) : text.match(/[\d.]+/g).map(Number);
      colorCache.set(text, [r / 255, g / 255, b / 255, a]);
    }
    return colorCache.get(text);
  }
  // The same colour with another last number (the opacity, or the "turn grey" of a sprite's tint).
  const withLast = (color, last) => [...rgba(color).slice(0, 3), last];

  const WHOLE = [0, 0, 1, 1], PLAIN = [1, 1, 1, 0], DIMMED = [0.5, 0.5, 0.5, 0], GRAY = [0.6, 0.6, 0.6, 1];
  const addSprite = (list, x, y, halfWidth, halfHeight, { source = WHOLE, tint = PLAIN, angle = 0, cut = 0, hidePx = 0 } = {}) =>
    list.push(x, y, halfWidth, halfHeight, ...source, ...tint, angle, cut, hidePx);
  const addShape = (list, shape, { x, y }, radius, color, { minPx = 0, addPx = 0, stroke = 0, strokePx = 0, hidePx = 0 } = {}) =>
    list.push(x, y, radius, minPx, addPx, stroke, strokePx, hidePx, shape, ...color);
  const addLine = (list, x1, y1, x2, y2, color, width, widthPx) => list.push(x1, y1, x2, y2, width, widthPx, ...color);

  // An arc, the short way between its two angles, in straight steps. The steps are short enough to look round at the closest zoom.
  function addArc(list, { cx, cy, r, a1, a2 }, color, width, widthPx) {
    let turn = a2 - a1;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const steps = Math.max(1, Math.ceil(Math.abs(turn) * Math.sqrt(r) / 1.4));
    let x = cx + r * Math.cos(a1), y = cy + r * Math.sin(a1);
    for (let i = 1; i <= steps; i++) {
      const a = a1 + turn * i / steps, nx = cx + r * Math.cos(a), ny = cy + r * Math.sin(a);
      addLine(list, x, y, nx, ny, color, width, widthPx);
      x = nx; y = ny;
    }
  }

  // Same group and same orbit: PoB joins the two nodes with an arc on the orbit, not with a straight line.
  // The engine gives the angle as x = group.x + sin(angle) * radius and y = group.y - cos(angle) * radius, so here it is the same minus PI/2.
  function orbitArc(a, b) {
    const same = a.group && b.group && a.group.x === b.group.x && a.group.y === b.group.y
      && a.orbit === b.orbit && a.radius === b.radius && a.angle !== undefined && b.angle !== undefined;
    return same ? { cx: a.group.x, cy: a.group.y, r: a.radius, a1: a.angle - Math.PI / 2, a2: b.angle - Math.PI / 2 } : null;
  }

  // ---- layers that change only with the build ----
  const layer = (kind, list, image) => TreeGl.batch(kind, image).set(list);

  // One piece of art, centred on the point the engine gives. Width and height are half the size, as PoB stores them.
  function artLayer(image, { x, y }, halfWidth, halfHeight, options) {
    const list = [];
    addSprite(list, x, y, halfWidth, halfHeight, options);
    return layer('sprite', list, image);
  }

  // The class portrait of the build (with the ascendancy's art, when the build has one), as PoB draws it. Only that class is drawn.
  // Then the ring around it: the lit one turned to where the class starts, and the grey one on top (PoB's order).
  function centreLayers() {
    const root = state.background;
    if (!root) return [];
    const { base, active } = TreeArt.sheets().ring;
    const image = state.currentAscend ? TreeArt.art('ascendancy', state.currentAscend) : TreeArt.art('portrait', root.class);
    return [
      image && artLayer(image, root, root.width, root.height),
      active && root.activeSize && root.activeAngle != null && artLayer(active, root, root.activeSize / 2, root.activeSize / 2, { angle: root.activeAngle }),
      base && root.ringSize && artLayer(base, root, root.ringSize / 2, root.ringSize / 2),
    ].filter(Boolean);
  }

  // Comparing: the other build's passives. Its ascendancy is shown like the build's own, and its nodes count as taken.
  const cmp = n => state.compare && (state.compare.mine.has(n.id) ? 'mine' : state.compare.other.has(n.id) ? 'other' : null);
  const cmpColor = kind => STYLE.color[kind === 'mine' ? 'compareMine' : 'compareOther'];
  const shown = a => a === state.currentAscend || (!!state.compare && a === state.compare.otherAscend);
  const isOn = n => n.allocated || !!state.compare?.otherAll.has(n.id);

  // Ascendancy art, as PoB draws it: the build's one in full colour, the others at half brightness. Some are hidden by PoB's replace rules.
  function ascendancyLayers() {
    const cur = state.currentAscend, layers = [];
    for (const bg of state.backgrounds) {
      if (!bg.ascendancy) continue;
      if (bg.replaceBy && bg.replaceBy === cur) continue;
      if (bg.replace && bg.class !== cur) continue;
      const image = TreeArt.art('ascendancy', bg.class);
      if (image) layers.push(artLayer(image, bg, bg.width, bg.height, { tint: shown(bg.class) ? PLAIN : DIMMED }));
    }
    return layers;
  }

  // Jewel rings: the area each socketed jewel with a radius affects, as PoB sizes it (the engine gives the radius).
  // Like PoB's shaded ring: a soft band that gets brighter toward the edge, with a thin light rim.
  function jewelRings() {
    const list = [], rim = rgba('rgba(200, 232, 255, 0.85)');
    for (const n of state.nodes) {
      if (!n.jewelRing) continue;
      const { outer, inner } = n.jewelRing, line = { stroke: outer * 0.012, strokePx: 1.5 };
      addShape(list, SHAPE.jewelBand, n, outer, rim, { stroke: outer * 0.78 });
      addShape(list, SHAPE.ring, n, outer, rim, line);
      if (inner > 0) addShape(list, SHAPE.ring, n, inner, rim, line);
    }
    return list;
  }

  // Links: first the free ones, then the ones the build uses (drawn on top, thicker). A link between two nodes of a
  // weapon set takes that set's colour, as PoB does. Ascendancy links have their own style.
  function links() {
    const free = [], taken = [];
    for (const [a, b, arc] of state.links) {
      if (a.ascendancy) continue;
      // Two nodes of different weapon sets are not joined, as in PoB.
      const used = a.allocated && b.allocated && (!a.weaponSet || !b.weaponSet || a.weaponSet === b.weaponSet);
      const set = used ? (a.weaponSet || b.weaponSet) : 0;
      const color = rgba(STYLE.color.weaponSet[set] || (used ? STYLE.color.linkAllocated : STYLE.color.linkFree));
      const list = used ? taken : free, widthPx = used ? 2 : 1;
      // The arc the engine gives (PoB's BuildConnector); without one PoB draws a straight line.
      if (arc) addArc(list, arc, color, 0, widthPx);
      else addLine(list, a.x, a.y, b.x, b.y, color, 0, widthPx);
    }
    return free.concat(taken);
  }

  // Ascendancy lines, as PoB draws them: a link is gold when both of its nodes are allocated, black otherwise (PoB's connector state "Active").
  // Straight links are thin lines; links on an orbit are arcs. Thicker as the tree is zoomed in.
  // Only the build's ascendancy is in full colour; the others are faded, and stay below.
  function ascendancyLinks() {
    const { ascendLine, ascendArc, ascendLineFaded, ascendArcFaded } = STYLE.color;
    const order = [[], [], [], []];
    for (const [a, b, arc] of state.links) {
      if (!a.ascendancy) continue;
      const mine = shown(a.ascendancy), active = isOn(a) && isOn(b);
      const color = rgba(mine ? (active ? ascendArc : ascendLine) : (active ? ascendArcFaded : ascendLineFaded));
      const list = order[(mine ? 2 : 0) + (active ? 1 : 0)], round = arc || orbitArc(a, b);
      if (round) addArc(list, round, color, 6, 1.2);
      else addLine(list, a.x, a.y, b.x, b.y, color, 5, 1);
    }
    return order.flat();
  }

  // Size of a node's art in the tree: the engine's frame size (PoB's own).
  // Ascendancy nodes are drawn smaller, as PoB shows them (a round icon with a thin rim).
  function artSize(n) {
    const s = 2 * (n.frame?.size ?? STYLE.size[n.type] ?? 30);
    return n.ascendancy && n.type !== 'AscendClassStart' ? s * 0.55 : s;
  }
  const dotPx = n => STYLE.radius[n.type] ?? 2.5;

  // Glow behind the taken passives, as PoB shows them: stronger for notables and keystones.
  // The notables and keystones that are not taken keep a faint haze, as in PoB.
  function glow() {
    const list = [];
    for (const n of state.nodes) {
      if (isStart(n) || n.type === 'Socket' || n.ascendancy) continue;
      const strong = n.type === 'Notable' || n.type === 'Keystone';
      if (!n.allocated && !strong) continue;
      const s = artSize(n), grow = strong ? 1.25 : 0.8;
      const [r, g, b] = TreeArt.iconColor(n) || [255, 210, 110];
      const alpha = n.allocated ? (strong ? 0.3 : 0.16) : 0.09;
      addShape(list, SHAPE.glow, n, s * grow, [r / 255, g / 255, b / 255, alpha], { stroke: s * 0.25, hidePx: (n.allocated ? 4 : 8) * grow });
    }
    return list;
  }

  // Dots show under the art, and alone when the art is too small to see. The taken ones are on top.
  // The class start nodes get no dot: PoB draws them with the centre art, not as dots.
  function dots() {
    const free = [], taken = [];
    for (const n of state.nodes) {
      if (!isStart(n)) addShape(n.allocated || cmp(n) === 'other' ? taken : free, SHAPE.disc, n, 0, rgba(cmp(n) ? cmpColor(cmp(n)) : n.allocated ? STYLE.color.allocated : STYLE.color.free), { minPx: dotPx(n) });
    }
    return free.concat(taken);
  }

  // Corners of a sprite in its sheet, from 0 to 1.
  const corners = (rect, sheet) => [rect.x / sheet.width, rect.y / sheet.height, (rect.x + rect.w) / sheet.width, (rect.y + rect.h) / sheet.height];

  // Share of the frame's width that the hole of the ring takes: the icon is drawn at this size.
  const ICON_IN_RING = 0.74;
  // Art narrower than this on the screen is not drawn: the dot is enough.
  const ART_PX = 1.5;

  // Icons: from the toolkit sheet, cut to a circle that fits inside the ring. In colour only when taken (PoB: the taken passives stand out
  // from the rest), and for the build's ascendancy only.
  function icons(sheet) {
    const list = [];
    for (const n of state.nodes) {
      // PoB draws no icon on the start nodes; the generic damage icon the engine gives them is the red flame.
      const rect = !isStart(n) && TreeArt.icon(n);
      if (!rect) continue;
      const lit = (n.allocated || cmp(n) === 'other') && (!n.ascendancy || shown(n.ascendancy));
      const share = n.ascendancy ? 1 : ICON_IN_RING, half = artSize(n) * share / 2;
      addSprite(list, n.x, n.y, half, half, { source: corners(rect, sheet), tint: lit ? PLAIN : GRAY, cut: n.ascendancy ? 0.9 : 0.98, hidePx: ART_PX * share });
    }
    return list;
  }

  // Frame name of a node now: allocated, can be allocated (the build has a path to it), or free. The names come from the engine.
  function frameNameOf(n) {
    const f = n.frame;
    if (!f) return null;
    const name = n.allocated || cmp(n) === 'other' ? f.allocated : n.cost !== undefined ? f.canAllocate : f.free;
    return TreeArt.frame(name) ? name : plainFrame(n);
  }
  // Some nodes use a frame the toolkit does not have (Oracle's, anointed, Voices): they get the plain frame of the same type and state.
  function plainFrame(n) {
    const state = n.allocated || cmp(n) === 'other' ? 0 : n.cost !== undefined ? 1 : 2;
    const names = {
      Normal: ['PSSkillFrameActive', 'PSSkillFrameHighlighted', 'PSSkillFrame'],
      Notable: ['NotableFrameAllocated', 'NotableFrameCanAllocate', 'NotableFrameUnallocated'],
      Keystone: ['KeystoneFrameAllocated', 'KeystoneFrameCanAllocate', 'KeystoneFrameUnallocated'],
      Socket: ['JewelFrameAllocated', 'JewelFrameCanAllocate', 'JewelFrameUnallocated'],
    };
    return names[n.type]?.[state] ?? null;
  }

  // Frames: the ring around the icon, in the state of the node. The passives of a weapon set have the set's colour, as PoB tints them.
  function frames(sheet) {
    const list = [];
    for (const n of state.nodes) {
      const rect = !n.ascendancy && TreeArt.frame(frameNameOf(n));
      if (!rect) continue;
      const half = artSize(n) / 2, tint = cmp(n) && !n.ascendancy ? withLast(cmpColor(cmp(n)), 0) : n.weaponSet ? withLast(STYLE.color.weaponSet[n.weaponSet], 0) : PLAIN;
      addSprite(list, n.x, n.y, half, half * rect.h / rect.w, { source: corners(rect, sheet), tint, hidePx: ART_PX });
    }
    return list;
  }

  // Ascendancy nodes get a bezel, as PoB draws it: a dark edge and a gold band, bright when taken and faded otherwise.
  // Their start gets a gold diamond.
  function ascendancyRims() {
    const list = [], { rim, rimFaded, rimDark, startFill, startFillFaded } = STYLE.color;
    for (const n of state.nodes) {
      if (!n.ascendancy) continue;
      const s = artSize(n), cur = shown(n.ascendancy);
      if (n.type === 'AscendClassStart') {
        addShape(list, SHAPE.diamond, n, s / 4, rgba(cur ? startFill : startFillFaded), { hidePx: ART_PX / 4 });
        addShape(list, SHAPE.diamondEdge, n, s / 4, rgba(cur ? rim : rimFaded), { stroke: s * 0.045, strokePx: 1.2, hidePx: ART_PX / 4 });
        continue;
      }
      addShape(list, SHAPE.ring, n, s * 0.48, rgba(rimDark), { stroke: s * 0.1, strokePx: 1.5, hidePx: ART_PX * 0.48 });
      addShape(list, SHAPE.ring, n, s * 0.44, rgba(cur && isOn(n) ? rim : rimFaded), { stroke: s * 0.08, strokePx: 1, hidePx: ART_PX * 0.44 });
    }
    return list;
  }

  // The path of each build that the other does not have, in its colour: a link is coloured when both ends are in the build and one end is only there.
  function compareLinks() {
    const list = [], c = state.compare;
    if (!c) return list;
    for (const [a, b, arc] of state.links) {
      const kind = c.mine.has(a.id) || c.mine.has(b.id) ? (a.allocated && b.allocated ? 'mine' : null) : c.other.has(a.id) || c.other.has(b.id) ? (c.otherAll.has(a.id) && c.otherAll.has(b.id) ? 'other' : null) : null;
      if (!kind) continue;
      const round = arc || orbitArc(a, b), color = rgba(cmpColor(kind));
      if (round) addArc(list, round, color, 4, 2.5);
      else addLine(list, a.x, a.y, b.x, b.y, color, 4, 2.5);
    }
    return list;
  }

  // All the layers, bottom up. The colours of the hovered path go between the links and the nodes.
  function buildScene() {
    // The other build's ascendancy: the one its ascendancy nodes belong to.
    if (state.compare && state.compare.otherAscend === undefined) state.compare.otherAscend = state.nodes.find(n => n.ascendancy && state.compare.otherAll.has(n.id))?.ascendancy ?? null;
    const { skills, frame: frameSheet } = TreeArt.sheets();
    scene = {
      below: [...centreLayers(), ...ascendancyLayers(), layer('shape', jewelRings()), layer('line', links()), layer('line', ascendancyLinks()), layer('line', compareLinks())],
      above: [
        layer('shape', glow()), layer('shape', dots()),
        skills && layer('sprite', icons(skills), skills),
        frameSheet && layer('sprite', frames(frameSheet), frameSheet),
        layer('shape', ascendancyRims()),
      ].filter(Boolean),
    };
  }

  // ---- layers of the mouse and the search ----
  // Hover preview, as PoB colours it: green for the path to an unallocated node, red for the nodes an allocated one holds up.
  // With a weapon set chosen, the path takes that set's colour, as in PoB.
  function previewSets() {
    const p = state.preview;
    if (!p) return [];
    const path = state.mode ? withLast(STYLE.color.weaponSet[state.mode], 0.95) : rgba('rgba(90, 255, 120, 0.95)');
    return [[p.green, path], [p.red, rgba('rgba(255, 70, 60, 0.95)')]];
  }

  // A link is coloured when both ends are in the set (the hovered node counts as part of it) and one end is in it.
  function previewLinks() {
    const list = [];
    for (const [set, color] of previewSets()) {
      const inSet = id => id === state.preview.id || set.has(id);
      for (const [a, b, arc] of state.links) {
        if (!(inSet(a.id) && inSet(b.id)) || !(set.has(a.id) || set.has(b.id))) continue;
        const round = arc || orbitArc(a, b);
        if (round) addArc(list, round, color, 3, 2);
        else addLine(list, a.x, a.y, b.x, b.y, color, 3, 2);
      }
    }
    return list;
  }

  // Circles around nodes: the hovered path, the nodes the search found, and the hovered and the clicked ones.
  function marks() {
    const list = [];
    const circle = (n, color, addPx, strokePx) => n && addShape(list, SHAPE.ring, n, artSize(n) / 2, color, { minPx: dotPx(n), addPx, strokePx });
    for (const [set, color] of previewSets()) for (const id of set) circle(state.byId.get(id), color, 2, 2);
    for (const id of state.searchIds ?? []) circle(state.byId.get(id), rgba(STYLE.color.found), 3, 2);
    circle(state.byId.get(state.picked), rgba('rgba(255, 225, 90, 1)'), 16, 4);  // the passive chosen in the list: big gold ring
    circle(state.hovered, rgba(STYLE.color.chosen), 4, 1.5);
    circle(state.selected, rgba(STYLE.color.chosen), 4, 2);
    return list;
  }

  function draw() {
    cancelAnimationFrame(frame);
    frame = 0;
    const { width, height } = TreeViewport.size();
    if (!working || !width || !height || !state.loaded) return;
    if (TreeViewport.isFitNeeded()) TreeViewport.fitAll();
    if (!scene) buildScene();
    overlay ??= { links: TreeGl.batch('line'), nodes: TreeGl.batch('shape') };
    overlay.links.set(previewLinks());
    overlay.nodes.set(marks());
    TreeGl.draw([...scene.below, overlay.links, ...scene.above, overlay.nodes], { ...TreeViewport.v, width, height }, dpr);
  }

  // The video card can restart (driver update, sleep). What it kept is lost, so the images are loaded and the layers built again.
  canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); working = false; });
  canvas.addEventListener('webglcontextrestored', () => {
    working = TreeGl.init(canvas);
    scene = overlay = null;
    TreeArt.init(rebuild);
  });
  if (!working) canvas.replaceWith(Dom.h('p', { class: 'worse' }, TREE_TEXTS.noVideo));

  return { requestDraw, rebuild, drawNow: draw, measure, screenOf, canvas };
})();
