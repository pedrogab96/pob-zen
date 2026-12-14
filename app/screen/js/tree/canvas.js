'use strict';
// Tree part 4: the drawing on the canvas, one layer at a time (bottom up): class portrait, rings, links, node dots, icons, frames,
// search results and the chosen and hovered nodes. Positions, arcs and sizes come from the engine (PoB); the images come from the toolkit (art.js).
const TreeCanvas = (() => {
  const canvas = Dom.byId('treeCanvas');
  const ctx = canvas.getContext('2d');
  const { STYLE, isStart, state } = TreeModel;
  let dpr = 1, frame = 0;

  // Asks for a drawing only once per frame.
  function requestDraw() { if (!frame) frame = requestAnimationFrame(draw); }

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

  // One piece of art, centred on the point the engine gives. Width and height are half the size, as PoB stores them.
  function drawArt(img, bg, view) {
    if (!img) return;
    const { k, x, y } = view;
    const w = 2 * bg.width * k, h = 2 * bg.height * k;
    const cx = bg.x * k + x, cy = bg.y * k + y;
    if (!onScreen(cx, cy, Math.max(w, h) / 2, view)) return;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  }

  // The class portrait of the build (with the ascendancy's art, when the build has one), as PoB draws it. Only that class is drawn.
  function drawPortrait(view) {
    const root = state.background;
    if (!root) return;
    const img = state.currentAscend ? TreeArt.art('ascendancy', state.currentAscend) : TreeArt.art('portrait', root.class);
    drawArt(img, root, view);
  }

  // The ring around the tree, centred on the class: the lit one turned to where the class starts, then the grey one on top (PoB's order).
  function drawRing(view) {
    const root = state.background;
    const { base, active } = TreeArt.sheets().ring;
    if (!root) return;
    const { k, x, y } = view;
    const cx = root.x * k + x, cy = root.y * k + y;
    if (active && root.activeSize && root.activeAngle != null) {
      const s = root.activeSize * k;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(root.activeAngle);
      ctx.drawImage(active, -s / 2, -s / 2, s, s);
      ctx.restore();
    }
    if (base && root.ringSize) {
      const s = root.ringSize * k;
      ctx.drawImage(base, cx - s / 2, cy - s / 2, s, s);
    }
  }

  // Ascendancy art, as PoB draws it: the build's one in full colour, the others at half brightness. Some are hidden by PoB's replace rules.
  function drawAscendancies(view) {
    const cur = state.currentAscend;
    for (const bg of state.backgrounds) {
      if (!bg.ascendancy) continue;
      if (bg.replaceBy && bg.replaceBy === cur) continue;
      if (bg.replace && bg.class !== cur) continue;
      const img = TreeArt.art('ascendancy', bg.class);
      if (!img) continue;
      drawArt(bg.class === cur ? img : TreeArt.dimmed(img), bg, view);
    }
  }

  // Same group and same orbit: PoB joins the two nodes with an arc on the orbit, not with a straight line.
  // The engine gives the angle as x = group.x + sin(angle) * radius and y = group.y - cos(angle) * radius.
  // On the canvas the angle is the same minus PI/2 (0 on the canvas points right).
  function sameOrbit(a, b) {
    return !!(a.group && b.group && a.group.x === b.group.x && a.group.y === b.group.y
      && a.orbit === b.orbit && a.radius === b.radius && a.angle !== undefined && b.angle !== undefined);
  }
  function addArc(a, b, k, dx, dy) {
    const cx = a.group.x * k + dx, cy = a.group.y * k + dy, r = a.radius * k;
    const ia = a.angle - Math.PI / 2, ib = b.angle - Math.PI / 2;
    let turn = ib - ia; // the short way between the two angles
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    ctx.moveTo(cx + r * Math.cos(ia), cy + r * Math.sin(ia));
    ctx.arc(cx, cy, r, ia, ia + turn, turn < 0);
  }

  // Links: first the free ones, then the ones the build uses (drawn on top, thicker). A link between two nodes of a
  // weapon set takes that set's colour, as PoB does. Ascendancy links have their own style.
  function drawLinks({ k, x, y }) {
    const batches = new Map(); // colour -> { used, list }
    for (const [a, b, arc] of state.links) {
      if (a.ascendancy) continue;
      // Two nodes of different weapon sets are not joined, as in PoB.
      const used = a.allocated && b.allocated && (!a.weaponSet || !b.weaponSet || a.weaponSet === b.weaponSet);
      const set = used ? (a.weaponSet || b.weaponSet) : 0;
      const color = STYLE.color.weaponSet[set] || (used ? STYLE.color.linkAllocated : STYLE.color.linkFree);
      if (!batches.has(color)) batches.set(color, { used, list: [] });
      batches.get(color).list.push([a, b, arc]);
    }
    const ordered = [...batches].sort((p, q) => Number(p[1].used) - Number(q[1].used));
    for (const [color, { used, list }] of ordered) {
      ctx.strokeStyle = color;
      ctx.lineWidth = used ? 2 : 1;
      ctx.beginPath();
      for (const [a, b, arc] of list) {
        // The arc the engine gives (PoB's BuildConnector); without one PoB draws a straight line.
        if (arc) { addEngineArc(arc, k, x, y); continue; }
        ctx.moveTo(a.x * k + x, a.y * k + y);
        ctx.lineTo(b.x * k + x, b.y * k + y);
      }
      ctx.stroke();
    }
  }

  // The arc the engine computed for a link with an orbit (PoB's BuildConnector), drawn the short way between the two nodes.
  function addEngineArc(arc, k, x, y) {
    let turn = arc.a2 - arc.a1;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const cx = arc.cx * k + x, cy = arc.cy * k + y, r = arc.r * k;
    ctx.moveTo(cx + r * Math.cos(arc.a1), cy + r * Math.sin(arc.a1));
    ctx.arc(cx, cy, r, arc.a1, arc.a1 + turn, turn < 0);
  }

  // Ascendancy lines, as PoB draws them: a link is gold when both of its nodes are allocated, black otherwise (PoB's connector state "Active").
  // Straight links are thin lines; links on an orbit are arcs. Thicker as the tree is zoomed in.
  // Only the build's ascendancy is in full colour; the others are faded.
  function drawAscendLinks({ k, x, y }) {
    const cur = state.currentAscend;
    const lineWidth = Math.max(1, 5 * k), arcWidth = Math.max(1.2, 6 * k);
    const passes = [
      [false, STYLE.color.ascendLineFaded, STYLE.color.ascendArcFaded],
      [true, STYLE.color.ascendLine, STYLE.color.ascendArc],
    ];
    for (const [current, lineColor, arcColor] of passes) {
      const mine = a => !!a.ascendancy && (a.ascendancy === cur) === current;
      for (const active of [false, true]) {
        const sameState = (a, b) => !!(a.allocated && b.allocated) === active;
        // Straight links: arc null and not on a shared orbit. PoB draws a straight line when the engine gives no arc.
        ctx.strokeStyle = active ? arcColor : lineColor;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        for (const [a, b, arc] of state.links) {
          if (!mine(a) || !sameState(a, b) || arc !== null || sameOrbit(a, b)) continue;
          ctx.moveTo(a.x * k + x, a.y * k + y);
          ctx.lineTo(b.x * k + x, b.y * k + y);
        }
        ctx.stroke();
        // Arcs: the engine's arc, or a shared-orbit arc when the engine gives none.
        ctx.lineWidth = arcWidth;
        ctx.beginPath();
        for (const [a, b, arc] of state.links) {
          if (!mine(a) || !sameState(a, b)) continue;
          if (arc) addEngineArc(arc, k, x, y);
          else if (arc === null && sameOrbit(a, b)) addArc(a, b, k, x, y);
        }
        ctx.stroke();
      }
    }
  }

  // Jewel rings: the area each socketed jewel with a radius affects, as PoB sizes it (the engine gives the radius).
  // Like PoB's shaded ring: a soft band that gets brighter toward the edge, with a thin light rim.
  function drawJewelRings({ k, x, y }) {
    for (const n of state.nodes) {
      const r = n.jewelRing;
      if (!r) continue;
      const px = n.x * k + x, py = n.y * k + y;
      const R = r.outer * k;
      const band = ctx.createRadialGradient(px, py, R * 0.78, px, py, R);
      band.addColorStop(0, 'rgba(120, 180, 255, 0)');
      band.addColorStop(0.6, 'rgba(120, 180, 255, 0.16)');
      band.addColorStop(0.92, 'rgba(150, 200, 255, 0.34)');
      band.addColorStop(1, 'rgba(190, 225, 255, 0.6)');
      ctx.beginPath();
      ctx.arc(px, py, R, 0, Math.PI * 2);
      ctx.fillStyle = band;
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, R * 0.012);
      ctx.strokeStyle = 'rgba(200, 232, 255, 0.85)';
      ctx.stroke();
      if (r.inner > 0) {
        ctx.beginPath();
        ctx.arc(px, py, r.inner * k, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // Glow behind the taken passives, as PoB shows them: stronger for notables and keystones.
  function drawGlow(view) {
    const { k, x, y } = view;
    for (const n of state.nodes) {
      if (isStart(n) || n.type === 'Socket' || n.ascendancy) continue;
      const strong = n.type === 'Notable' || n.type === 'Keystone';
      // Taken passives glow; the notables and keystones that are not taken keep a faint haze, as in PoB.
      if (!n.allocated && !strong) continue;
      const s = artSize(n, k);
      if (s < (n.allocated ? 4 : 8)) continue;
      const px = n.x * k + x, py = n.y * k + y;
      if (!onScreen(px, py, s * 2, view)) continue;
      const [r, gr, b] = TreeArt.iconColor(n) || [255, 210, 110];
      const R = s * (strong ? 1.25 : 0.8);
      const alpha = n.allocated ? (strong ? 0.3 : 0.16) : 0.09;
      const g = ctx.createRadialGradient(px, py, s * 0.25, px, py, R);
      g.addColorStop(0, `rgba(${r}, ${gr}, ${b}, ${alpha})`);
      g.addColorStop(0.55, `rgba(${r}, ${gr}, ${b}, ${alpha * 0.45})`);
      g.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, R, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Dots: one path per colour. They show under the art, and alone when the art is too small to see.
  // The class start nodes get no dot: PoB draws them with the centre art, not as dots.
  function drawDots({ k, x, y }) {
    const groups = [
      [STYLE.color.free, n => !n.allocated && !isStart(n)],
      [STYLE.color.allocated, n => n.allocated && !isStart(n)],
    ];
    for (const [color, belongs] of groups) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const n of state.nodes) {
        if (!belongs(n)) continue;
        const r = STYLE.radius[n.type] ?? 2.5;
        const px = n.x * k + x, py = n.y * k + y;
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  // Size of a node's art on the screen: the engine's frame size (PoB's own), on the current zoom.
  // Ascendancy nodes are drawn smaller, as PoB shows them (a round icon with a thin rim).
  function artSize(n, k) {
    const s = 2 * (n.frame?.size ?? STYLE.size[n.type] ?? 30) * k;
    return n.ascendancy && n.type !== 'AscendClassStart' ? s * 0.55 : s;
  }

  // Frame name of a node now: allocated, can be allocated (the build has a path to it), or free. The names come from the engine.
  function frameNameOf(n) {
    const f = n.frame;
    if (!f) return null;
    const name = n.allocated ? f.allocated : n.cost !== undefined ? f.canAllocate : f.free;
    return TreeArt.frame(name) ? name : plainFrame(n);
  }
  // Some nodes use a frame the toolkit does not have (Oracle's, anointed, Voices): they get the plain frame of the same type and state.
  function plainFrame(n) {
    const state = n.allocated ? 0 : n.cost !== undefined ? 1 : 2;
    const names = {
      Normal: ['PSSkillFrameActive', 'PSSkillFrameHighlighted', 'PSSkillFrame'],
      Notable: ['NotableFrameAllocated', 'NotableFrameCanAllocate', 'NotableFrameUnallocated'],
      Keystone: ['KeystoneFrameAllocated', 'KeystoneFrameCanAllocate', 'KeystoneFrameUnallocated'],
      Socket: ['JewelFrameAllocated', 'JewelFrameCanAllocate', 'JewelFrameUnallocated'],
    };
    return names[n.type]?.[state] ?? null;
  }

  // Share of the frame's width that the hole of the ring takes: the icon is drawn at this size.
  const ICON_IN_RING = 0.74;

  function onScreen(px, py, s, view) {
    return px >= -s && py >= -s && px <= view.width + s && py <= view.height + s;
  }

  // Icons: from the toolkit sheet. Ascendancy icons are in colour for the build's ascendancy only, and clipped to a circle.
  // Other nodes follow the build: in colour when taken, dimmed when not.
  function drawIcons(view) {
    const { skills, gray } = TreeArt.sheets();
    if (!skills) return;
    const { k, x, y } = view;
    for (const n of state.nodes) {
      // PoB draws no icon on the start nodes; the generic damage icon the engine gives them is the red flame.
      if (n.type === 'ClassStart' || n.type === 'AscendClassStart') continue;
      const rect = TreeArt.icon(n);
      if (!rect) continue;
      const s = artSize(n, k);
      if (s < 1.5) continue;
      const px = n.x * k + x, py = n.y * k + y;
      if (!onScreen(px, py, s, view)) continue;
      // In colour only when taken (PoB: the taken passives stand out from the rest).
      const lit = n.ascendancy ? n.ascendancy === state.currentAscend && !!n.allocated : n.allocated;
      // The icon fits inside the ring: smaller than the frame, and cut to a circle.
      const d = n.ascendancy ? s : s * ICON_IN_RING;
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, d / 2 * (n.ascendancy ? 0.9 : 0.98), 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(lit ? skills : gray, rect.x, rect.y, rect.w, rect.h, px - d / 2, py - d / 2, d, d);
      ctx.restore();
    }
  }

  // The gold diamond on an ascendancy's start node, as PoB shows it.
  function drawStartMark(px, py, s, n) {
    const r = s / 2 * 0.5;
    const cur = n.ascendancy === state.currentAscend;
    ctx.beginPath();
    ctx.moveTo(px, py - r); ctx.lineTo(px + r, py); ctx.lineTo(px, py + r); ctx.lineTo(px - r, py); ctx.closePath();
    ctx.fillStyle = cur ? STYLE.color.startFill : STYLE.color.startFillFaded;
    ctx.fill();
    ctx.strokeStyle = cur ? STYLE.color.rim : STYLE.color.rimFaded;
    ctx.lineWidth = Math.max(1.2, r * 0.18);
    ctx.stroke();
  }

  // The bezel around an ascendancy node, as PoB draws it: a dark edge and a gold band.
  // The taken nodes have the bright gold; the others, and the other ascendancies, a faded one.
  function drawRim(px, py, s, n) {
    const taken = n.ascendancy === state.currentAscend && !!n.allocated;
    ctx.lineWidth = Math.max(1.5, s * 0.1);
    ctx.strokeStyle = STYLE.color.rimDark;
    ctx.beginPath();
    ctx.arc(px, py, s / 2 * 0.96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, s * 0.08);
    ctx.strokeStyle = taken ? STYLE.color.rim : STYLE.color.rimFaded;
    ctx.beginPath();
    ctx.arc(px, py, s / 2 * 0.88, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Frames: the ring around the icon, in the state of the node. Ascendancy nodes get a rim, and their start a diamond.
  function drawFrames(view) {
    const { frame: sheet } = TreeArt.sheets();
    const { k, x, y } = view;
    for (const n of state.nodes) {
      const s = artSize(n, k);
      if (s < 1.5) continue;
      const px = n.x * k + x, py = n.y * k + y;
      if (!onScreen(px, py, s, view)) continue;
      if (n.type === 'AscendClassStart') { drawStartMark(px, py, s, n); continue; }
      if (n.ascendancy) { drawRim(px, py, s, n); continue; }
      const rect = sheet && TreeArt.frame(frameNameOf(n));
      if (!rect) continue;
      const h = s * rect.h / rect.w;
      const source = n.weaponSet ? TreeArt.tinted(sheet, STYLE.color.weaponSet[n.weaponSet]) : sheet;
      ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, px - s / 2, py - h / 2, s, h);
    }
  }

  // Hover preview, as PoB colours it: green for the path to an unallocated node, red for the nodes an allocated one holds up.
  // A link is coloured when both ends are in the set (the hovered node counts as part of it) and one end is in it.
  // With a weapon set chosen, the path takes that set's colour, as in PoB.
  const pathColor = () => state.mode ? hexToRgba(STYLE.color.weaponSet[state.mode], 0.95) : 'rgba(90, 255, 120, 0.95)';
  const hexToRgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;
  function drawPreviewLinks({ k, x, y }) {
    const p = state.preview;
    if (!p) return;
    for (const [set, color] of [[p.green, pathColor()], [p.red, 'rgba(255, 70, 60, 0.95)']]) {
      const inSet = id => id === p.id || set.has(id);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, 3 * k);
      ctx.beginPath();
      for (const [a, b, arc] of state.links) {
        if (!(inSet(a.id) && inSet(b.id)) || !(set.has(a.id) || set.has(b.id))) continue;
        if (arc) addEngineArc(arc, k, x, y);
        else if (sameOrbit(a, b)) addArc(a, b, k, x, y);
        else { ctx.moveTo(a.x * k + x, a.y * k + y); ctx.lineTo(b.x * k + x, b.y * k + y); }
      }
      ctx.stroke();
    }
  }

  function drawPreviewNodes({ k, x, y }) {
    const p = state.preview;
    if (!p) return;
    for (const [set, color] of [[p.green, pathColor()], [p.red, 'rgba(255, 70, 60, 0.95)']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const n of state.nodes) {
        if (!set.has(n.id)) continue;
        const r = Math.max(STYLE.radius[n.type] ?? 2.5, artSize(n, k) / 2) + 2;
        ctx.moveTo(n.x * k + x + r, n.y * k + y);
        ctx.arc(n.x * k + x, n.y * k + y, r, 0, Math.PI * 2);
      }
      ctx.stroke();
    }
  }

  // Circle around each node the search found.
  function drawFound({ k, x, y }) {
    if (!state.searchIds) return;
    ctx.strokeStyle = STYLE.color.found;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const n of state.nodes) {
      if (!state.searchIds.has(n.id)) continue;
      const r = Math.max(STYLE.radius[n.type] ?? 2.5, artSize(n, k) / 2) + 3;
      ctx.moveTo(n.x * k + x + r, n.y * k + y);
      ctx.arc(n.x * k + x, n.y * k + y, r, 0, Math.PI * 2);
    }
    ctx.stroke();
  }

  // Circle around the chosen node (clicked) and the hovered one.
  function drawMarks({ k, x, y }) {
    for (const [n, color, width] of [[state.hovered, STYLE.color.chosen, 1.5], [state.selected, STYLE.color.chosen, 2]]) {
      if (!n) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      const r = Math.max(STYLE.radius[n.type] ?? 2.5, artSize(n, k) / 2) + 4;
      ctx.arc(n.x * k + x, n.y * k + y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function draw() {
    frame = 0;
    const { width: W, height: H } = TreeViewport.size();
    if (!W || !H || !state.loaded) return;
    if (TreeViewport.isFitNeeded()) TreeViewport.fitAll();
    const { k, x, y } = TreeViewport.v;
    const view = { k, x, y, width: W, height: H };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawPortrait(view);
    drawRing(view);
    drawAscendancies(view);
    drawJewelRings(view);
    drawLinks(view);
    drawAscendLinks(view);
    drawPreviewLinks(view);
    drawGlow(view);
    drawDots(view);
    drawIcons(view);
    drawFrames(view);
    drawPreviewNodes(view);
    drawFound(view);
    drawMarks(view);
  }

  return { requestDraw, drawNow: draw, measure, screenOf, canvas };
})();
