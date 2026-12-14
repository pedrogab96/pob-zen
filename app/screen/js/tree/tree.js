'use strict';
// Tree part 6: the piece the app uses. Joins model, images, view, drawing, cards and search,
// and answers the mouse, the keyboard, the search box and the zoom buttons. The app (app.js) asks for the tree and changes the build.
// The drawing is local (canvas). The engine is asked only for the tree of the build, the search (the ids that match) and the lines of a node's tooltip.
const Tree = (() => {
  const { state } = TreeModel;
  const T = TREE_TEXTS;
  const canvas = TreeCanvas.canvas;
  const summary = Dom.byId('treeSummary');
  const searchBox = Dom.byId('treeSearch');
  const searchCount = Dom.byId('treeSearchCount');
  const hoverCard = Dom.byId('treeHover');
  let drag = null, wheelAcc = 0, pointer = { x: 0, y: 0 };
  let searchTimer = 0, searchSeq = 0;
  const SEARCH_MS = 250;  // the search runs after the person stops typing this long
  const infoCache = new Map();  // node id -> the engine's details (tooltip lines, path)

  // Asks the engine which nodes match the text, and highlights them. An empty text clears the highlight.
  async function search(text) {
    state.searchText = text.trim();
    const seq = ++searchSeq;
    if (!state.searchText) {
      state.searchIds = null;
      searchCount.textContent = '';
      TreeCanvas.requestDraw();
      return;
    }
    if (!state.loaded) return;
    try {
      const r = await Engine.request('tree_search', { text: state.searchText }, { quiet: true });
      if (seq !== searchSeq) return;   // a newer text was typed meanwhile
      state.searchIds = new Set(r.ids);
      searchCount.textContent = T.searchCount(r.total);
    } catch (e) {
      if (e.message) searchCount.textContent = e.message;
      return;
    }
    TreeCanvas.requestDraw();
  }

  // ---- hover card: the name and status come from the node at once; the lines of PoB's tooltip come from the engine ----
  function cardFor(n) {
    const info = infoCache.get(n.id);
    const status = n.allocated ? T.hoverBuilt
      : n.cost === undefined ? T.costNone
      : `${T.cost}: ${T.points(n.cost)}`;
    const path = info && !n.allocated && info.path.length ? [Dom.h('p', { class: 'hint' }, T.hoverPath + ': ' + info.path.join(', '))] : [];
    return [
      Dom.h('strong', {}, n.name || T.noName),
      Dom.h('small', {}, ' ' + (T.nodeTypes[n.type] ?? n.type)),
      Dom.h('p', { class: 'hint' }, status),
      n.weaponSet && Dom.h('p', { class: 'hint' }, T.inSet(n.weaponSet)),
      info?.refused && Dom.h('p', { class: 'hint worse' }, info.refused),
      info && Dom.h('ul', { class: 'lines' }, info.lines.map(line => Dom.h('li', {}, line))),
      ...path,
    ];
  }

  // Keeps the card inside the stage, next to the pointer.
  function placeCard() {
    const { width, height } = TreeViewport.size();
    const left = Math.min(pointer.x + 16, width - hoverCard.offsetWidth - 8);
    const top = Math.min(pointer.y + 16, height - hoverCard.offsetHeight - 8);
    hoverCard.style.left = Math.max(8, left) + 'px';
    hoverCard.style.top = Math.max(8, top) + 'px';
  }

  function showCard(n) {
    hoverCard.replaceChildren(...cardFor(n).filter(Boolean));  // the optional parts are false or undefined when they do not apply
    hoverCard.hidden = false;
    placeCard();
  }

  function hideCard() {
    if (state.hovered) { state.hovered = null; state.preview = null; TreeCanvas.requestDraw(); }
    hoverCard.hidden = true;
  }

  // The hover colours PoB draws: green for the path to an unallocated node, red for the nodes an allocated one holds up.
  function setPreview(n, info) {
    state.preview = n && info ? { id: n.id, green: new Set(info.pathIds ?? []), red: new Set(info.dependIds ?? []) } : null;
    TreeCanvas.requestDraw();
  }

  async function fetchInfo(n) {
    try {
      const info = await Engine.request('passive_info', { id: n.id, mode: state.mode }, { quiet: true });
      infoCache.set(n.id, info);
      if (state.hovered === n) { showCard(n); setPreview(n, info); }
    } catch {
      // keeps the short card: the engine did not give the lines
    }
  }

  function hoverAt(px, py) {
    pointer = { x: px, y: py };
    const n = nodeAt(px, py);
    if (n === state.hovered) { if (n) placeCard(); return; }
    state.hovered = n;
    state.preview = null;
    TreeCanvas.requestDraw();
    if (!n) { hoverCard.hidden = true; return; }
    showCard(n);
    if (infoCache.has(n.id)) setPreview(n, infoCache.get(n.id));
    else fetchInfo(n);
  }

  // Draws the tree the engine sent for the build.
  function show(response) {
    const before = state.version;
    TreeModel.load(response);
    if (state.version !== before) TreeViewport.refit();
    infoCache.clear();
    state.preview = null;
    hoverCard.hidden = true;
    summary.classList.remove('worse');
    summary.textContent = T.summary(state.nodes.length.toLocaleString('pt-BR'), state.totalNodes.toLocaleString('pt-BR'), state.allocated, state.version.replace('_', ','));
    TreeDetails.show(state.selected);
    if (state.searchText) search(state.searchText); else TreeCanvas.requestDraw();
  }

  function loading() {
    if (!state.loaded) summary.textContent = T.loading;
  }

  function error(text) {
    summary.classList.add('worse');
    summary.textContent = text;
  }

  // Called when the tab appears: the screen has a size now, so the drawing can be made.
  function appear() {
    TreeCanvas.measure();
    TreeCanvas.requestDraw();
  }

  // The node nearest the click, within 8 pixels, at the position it has on the screen now.
  function nodeAt(px, py) {
    let best = null, smallest = 8;
    for (const n of state.nodes) {
      const p = TreeCanvas.screenOf(n);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < smallest) { smallest = d; best = n; }
    }
    return best;
  }

  // The view changes (zoom, drag or keys): the canvas draws it at once; there is no engine call.
  function changed() { TreeCanvas.requestDraw(); }

  function zoomBy(factor, px, py) {
    TreeViewport.zoom(factor, px, py);
    changed();
  }

  function fitAll() {
    TreeViewport.refit();
    changed();
  }

  // ---- mouse ----
  canvas.addEventListener('pointerdown', ev => {
    drag = { x: ev.clientX, y: ev.clientY, moved: false };
    hideCard();
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener('pointermove', ev => {
    if (!drag) { hoverAt(ev.offsetX, ev.offsetY); return; }
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) <= 4) return;
    drag.moved = true;
    drag.x = ev.clientX; drag.y = ev.clientY;
    TreeViewport.pan(dx, dy);
    changed();
  });
  canvas.addEventListener('pointerup', ev => {
    const moved = drag?.moved;
    drag = null;
    if (!moved && ev.button === 0) TreeDetails.click(nodeAt(ev.offsetX, ev.offsetY));
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { if (!drag) hideCard(); });
  canvas.addEventListener('wheel', ev => {
    ev.preventDefault();
    // A trackpad sends many small moves: they add up until they pass a limit, and only then the zoom changes.
    wheelAcc += ev.deltaY;
    if (Math.abs(wheelAcc) < 40) return;
    const direction = wheelAcc < 0 ? 1.15 : 1 / 1.15;
    wheelAcc = 0;
    zoomBy(direction, ev.offsetX, ev.offsetY);
  }, { passive: false });

  // ---- keyboard: arrows move, + and - zoom, 0 shows everything ----
  canvas.addEventListener('keydown', ev => {
    const step = 40;
    const arrows = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (arrows[ev.key]) TreeViewport.pan(arrows[ev.key][0], arrows[ev.key][1]);
    else if (ev.key === '+' || ev.key === '=') zoomBy(1.15);
    else if (ev.key === '-') zoomBy(1 / 1.15);
    else if (ev.key === '0') fitAll();
    else return;
    ev.preventDefault();
    if (arrows[ev.key]) changed();
  });

  // ---- search box and buttons ----
  searchBox.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => search(searchBox.value), SEARCH_MS);
  });
  Dom.byId('treeSearchClear').onclick = () => {
    clearTimeout(searchTimer);
    searchBox.value = '';
    search('');
  };
  Dom.byId('treeIn').onclick = () => zoomBy(1.15);
  Dom.byId('treeOut').onclick = () => zoomBy(1 / 1.15);
  Dom.byId('treeFit').onclick = fitAll;
  // The canvas shrinks when the detail box under it grows. Draw at once, so no blank frame is painted (that was the blink).
  new ResizeObserver(() => {
    TreeCanvas.measure();
    TreeCanvas.drawNow();
  }).observe(canvas);

  // Texts of the tree screen come from texts.js (TREE_TEXTS), not from the HTML.
  document.querySelector('#tree .buttons').setAttribute('aria-label', T.zoomGroup);
  for (const [id, text, hint] of [['treeOut', T.zoomOut, T.zoomOutHint], ['treeIn', T.zoomIn, T.zoomInHint], ['treeFit', T.fitAll, T.fitAllHint]]) {
    Dom.byId(id).textContent = text;
    Dom.byId(id).title = hint;
  }
  searchBox.placeholder = T.searchPlaceholder;
  Dom.byId('treeSearchLabel').textContent = T.searchLabel;
  Dom.byId('treeSearchClear').textContent = T.searchClear;
  canvas.setAttribute('aria-label', T.canvasLabel);

  TreeArt.init(TreeCanvas.requestDraw);
  TreeDetails.show(null);

  TreeModes.onChange = () => { infoCache.clear(); state.preview = null; App.reloadTree(); };

  return { show, loading, error, appear };
})();
