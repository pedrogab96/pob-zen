'use strict';
// Tree part 7: the piece the app uses. Joins model, images, view, drawing, cards and search,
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
  let restTimer = 0, asking = false;
  const REST_MS = 60;     // the engine is asked about a passive only after the mouse rests on it this long
  const infoCache = state.info;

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
  // PoB's tooltip is a flat list: the passive's own effects, then "Allocating this node ... will give you:" followed by the changes
  // (painted green or red by the engine, `tones`), then the gold and the points that come back. The card keeps the effects and the last
  // change block (with the whole path, which is what a click does), the gold and the points. The repeated name, the "N points to node"
  // and "No changes" lines and the "[... per point]" parts are left out.
  function hoverLines(info, n) {
    const effects = [], gains = [], extras = [];
    let inGains = false;
    info.lines.forEach((line, i) => {
      const gold = line.match(/^([\d.,]+) Gold required to (un)?allocate/);
      const back = line.match(/^(\d+) points? gained from unallocating/);
      if (/will give you:$/.test(line)) { inGains = true; gains.length = 0; }
      else if (gold) extras.push(T.gold(gold[1], !!gold[2]));
      else if (back) extras.push(T.pointsBack(+back[1]));
      else if (/^\d+ points? to node|^No changes from/.test(line) || (!effects.length && !inGains && line === n.name)) return;
      else (inGains ? gains : effects).push({ text: line.replace(/ \[[^\]]*\]/g, ''), tone: info.tones?.[i] || '' });
    });
    const list = (cls, items) => Dom.h('ul', { class: 'lines ' + cls }, items.map(l => Dom.h('li', { class: l.tone }, l.text)));
    return [
      effects.length && list('effects', effects),
      gains.length && Dom.h('div', { class: 'gain' }, Dom.h('small', {}, n.allocated ? T.hoverLose : T.hoverGain), list('', gains)),
      extras.length && list('extras', extras.map(text => ({ text, tone: '' }))),
    ];
  }

  function cardFor(n) {
    const info = infoCache.get(n.id);
    const cost = n.allocated ? null : n.cost === undefined ? T.costNone : `${T.cost}: ${T.points(n.cost)}`;
    return [
      Dom.h('strong', {}, n.name || T.noName),
      cost && Dom.h('p', { class: 'hint' }, cost),
      n.weaponSet && Dom.h('p', { class: 'hint' }, T.inSet(n.weaponSet)),
      info?.refused && Dom.h('p', { class: 'hint worse' }, info.refused),
      ...(info ? hoverLines(info, n) : []),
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

  // The engine answers one request at a time, so a queue of passives the mouse only crossed would hold back the next click.
  // It is asked only about the passive where the mouse rests, one at a time, and never before a change of the build.
  function fetchSoon() {
    clearTimeout(restTimer);
    restTimer = setTimeout(fetchInfo, REST_MS);
  }

  async function fetchInfo() {
    const n = state.hovered;
    if (!n || infoCache.has(n.id)) return;
    if (asking || Engine.busy()) { fetchSoon(); return; }
    asking = true;
    try {
      const info = await Engine.request('passive_info', { id: n.id, mode: state.mode }, { quiet: true });
      infoCache.set(n.id, info);
      if (state.hovered === n) { showCard(n); setPreview(n, info); }
    } catch {
      // keeps the short card: the engine did not give the lines
    }
    asking = false;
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
    else fetchSoon();
  }

  // Draws the tree the engine sent for the build.
  function show(response) {
    const before = state.version;
    TreeModel.load(response);
    if (state.version !== before) TreeViewport.refit();
    state.preview = null;
    hoverCard.hidden = true;
    summary.classList.remove('worse');
    summary.textContent = T.summary(state.nodes.length.toLocaleString('pt-BR'), state.totalNodes.toLocaleString('pt-BR'), state.allocated, state.version.replace('_', ','));
    TreeDetails.show(state.selected);
    if (state.searchText) search(state.searchText);
    TreeCanvas.rebuild();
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

  // Shows a passive from the Passives list: the map centres on it and its path, and the path is painted green as on hover.
  async function focusPassive(id) {
    const n = state.byId.get(id);
    if (!n || !state.loaded) return;
    let info = infoCache.get(id);
    if (!info) {
      try { info = await Engine.request('passive_info', { id, mode: state.mode }, { quiet: true }); } catch { return; }
      infoCache.set(id, info);
    }
    const nodes = [n, ...(info.pathIds ?? []).map(p => state.byId.get(p)).filter(Boolean)];
    const xs = nodes.map(p => p.x), ys = nodes.map(p => p.y);
    const { width, height } = TreeViewport.size();
    const w = Math.max(Math.max(...xs) - Math.min(...xs), 2000), hgt = Math.max(Math.max(...ys) - Math.min(...ys), 2000);
    const v = TreeViewport.v;
    v.k = Math.min(Math.max(Math.min(width / w, height / hgt) * 0.6, 0.12), 0.35);
    v.x = width / 2 - (Math.min(...xs) + Math.max(...xs)) / 2 * v.k;
    v.y = height / 2 - (Math.min(...ys) + Math.max(...ys)) / 2 * v.k;
    setPreview(n, info);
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
    if (!moved && ev.button === 0 && canvas.closest('#tree')) TreeDetails.click(nodeAt(ev.offsetX, ev.offsetY));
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

  TreeArt.init(TreeCanvas.rebuild);
  TreeDetails.show(null);

  TreeModes.onChange = () => { infoCache.clear(); state.preview = null; App.reloadTree(); };

  return { show, loading, error, appear, focusPassive };
})();
