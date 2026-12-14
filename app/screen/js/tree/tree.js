'use strict';
// Tree part 6: the piece the app uses. Joins model, images, view, drawing, cards and search,
// and answers the mouse, the keyboard, the search box and the zoom buttons. The app (app.js) asks for the tree and changes the build.
const Tree = (() => {
  const { state } = TreeModel;
  const T = TREE_TEXTS;
  const canvas = TreeCanvas.canvas;
  const summary = Dom.byId('treeSummary');
  const searchBox = Dom.byId('treeSearch');
  const searchCount = Dom.byId('treeSearchCount');
  const hoverCard = Dom.byId('treeHover');
  let drag = null, wheelAcc = 0, pointer = { x: 0, y: 0 };
  let flying = false, queued = false, stillTimer = 0, searchTimer = 0;
  const STILL_MS = 180;   // the engine is only asked after the view has stayed still this long
  const SEARCH_MS = 250;  // the search runs after the person stops typing this long
  const infoCache = new Map();  // node id -> the engine's details (tooltip lines, path)
  const MARGIN = 1;             // the engine draws exactly the window (a bigger margin costs more and changes little on screen)
  let drawn = null;             // the view the drawing on the canvas was made for: { level, x, y }

  // Asks the engine for the drawing of the current view. Only one request at a time: if the view changes while waiting,
  // it asks again with the newest view (the last request is the one that counts).
  function requestDrawing() {
    const { width, height } = TreeViewport.size();
    if (!state.loaded || !width || !height) return;
    if (flying) { queued = true; return; }
    flying = true;
    const request = { ...TreeViewport.request(), margin: MARGIN };
    Engine.request('tree_draw', request, { quiet: true }).then(
      r => { TreeCanvas.set(r, request).then(() => { drawn = request; }); },
      e => { if (e.message) error(e.message); },
    ).finally(() => {
      flying = false;
      if (queued) { queued = false; requestDrawing(); }
    });
  }

  // True while the drawing on the canvas still covers the window at the same whole level and window size: then no new drawing is needed.
  function covered() {
    if (!drawn) return false;
    const { width, height } = TreeViewport.size();
    const v = TreeViewport.view();
    return drawn.width === width && drawn.height === height
      && Math.round(v.level) === drawn.level
      && Math.abs(v.x - drawn.x) <= (MARGIN - 1) * width / 2
      && Math.abs(v.y - drawn.y) <= (MARGIN - 1) * height / 2;
  }

  // Opening the tab or a size change: the drawing is asked only if it is not on the canvas already; otherwise the canvas redraws its list.
  function ensureDrawing() {
    if (covered()) TreeCanvas.requestDraw(); else requestDrawing();
  }

  // The view changes (zoom or drag): the canvas adjusts at once. The engine is asked only when the view leaves the drawn area,
  // and then after the view stops. Stopping alone never asks the engine again.
  function changed() {
    TreeCanvas.requestDraw();
    clearTimeout(stillTimer);
    if (!covered()) stillTimer = setTimeout(requestDrawing, STILL_MS);
  }

  function zoomBy(delta, px, py) {
    TreeViewport.zoom(delta, px, py);
    changed();
  }

  function fitAll() {
    TreeViewport.reset();
    changed();
  }

  // ---- search: PoB highlights the matches in its own drawing, so the search only sets the text and asks for a new drawing ----
  async function search(text) {
    state.searchText = text.trim();
    if (!state.loaded) return;
    try {
      const r = await Engine.request('tree_search', { text: state.searchText }, { quiet: true });
      searchCount.textContent = state.searchText ? T.searchCount(r.total) : '';
    } catch (e) {
      if (e.message) searchCount.textContent = e.message;
      return;
    }
    requestDrawing();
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
    hoverCard.replaceChildren(...cardFor(n));
    hoverCard.hidden = false;
    placeCard();
  }

  function hideCard() {
    if (state.hovered) { state.hovered = null; TreeCanvas.requestDraw(); }
    hoverCard.hidden = true;
  }

  async function fetchInfo(n) {
    try {
      const info = await Engine.request('passive_info', { id: n.id }, { quiet: true });
      infoCache.set(n.id, info);
      if (state.hovered === n) showCard(n);
    } catch {
      // keeps the short card: the engine did not give the lines
    }
  }

  function hoverAt(px, py) {
    pointer = { x: px, y: py };
    const n = nodeAt(px, py);
    if (n === state.hovered) { if (n) placeCard(); return; }
    state.hovered = n;
    TreeCanvas.requestDraw();
    if (!n) { hoverCard.hidden = true; return; }
    showCard(n);
    if (!infoCache.has(n.id)) fetchInfo(n);
  }

  // Draws the tree the engine sent for the build.
  function show(response) {
    TreeModel.load(response);
    infoCache.clear();
    hoverCard.hidden = true;
    summary.classList.remove('worse');
    summary.textContent = T.summary(state.nodes.length.toLocaleString('pt-BR'), state.totalNodes.toLocaleString('pt-BR'), state.allocated, state.version.replace('_', ','));
    TreeDetails.show(state.selected);
    if (state.searchText) search(state.searchText); else requestDrawing();
  }

  function loading() {
    if (!state.loaded) summary.textContent = T.loading;
  }

  function error(text) {
    summary.classList.add('worse');
    summary.textContent = text;
  }

  // Called when the tab appears: the screen has a size now and the drawing can be asked.
  function appear() {
    TreeCanvas.measure();
    ensureDrawing();
  }

  // The node nearest the click, within 8 pixels, at the position it has on the screen now.
  function nodeAt(px, py) {
    let best = null, smallest = 8;
    for (const n of state.nodes) {
      const p = TreeCanvas.screenOf(n);
      if (!p) return null;
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < smallest) { smallest = d; best = n; }
    }
    return best;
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
    if (!moved) TreeDetails.show(nodeAt(ev.offsetX, ev.offsetY));
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { if (!drag) hideCard(); });
  canvas.addEventListener('wheel', ev => {
    ev.preventDefault();
    // A trackpad sends many small moves: they add up until they pass a limit, and only then the level changes.
    wheelAcc += ev.deltaY;
    if (Math.abs(wheelAcc) < 40) return;
    const direction = wheelAcc < 0 ? 1 : -1;
    wheelAcc = 0;
    zoomBy(direction, ev.offsetX, ev.offsetY);
  }, { passive: false });

  // ---- keyboard: arrows move, + and - zoom, 0 shows everything ----
  canvas.addEventListener('keydown', ev => {
    const step = 40;
    const arrows = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (arrows[ev.key]) TreeViewport.pan(arrows[ev.key][0], arrows[ev.key][1]);
    else if (ev.key === '+' || ev.key === '=') zoomBy(1);
    else if (ev.key === '-') zoomBy(-1);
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
  Dom.byId('treeIn').onclick = () => zoomBy(1);
  Dom.byId('treeOut').onclick = () => zoomBy(-1);
  Dom.byId('treeFit').onclick = fitAll;
  new ResizeObserver(() => {
    TreeCanvas.measure();
    ensureDrawing();
    TreeCanvas.requestDraw();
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

  return { show, loading, error, appear };
})();
