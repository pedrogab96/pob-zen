// The map itself. Its drawing files are the app's own (screen/js/tree), loaded once as they are: positions, art and WebGL stay as they were.
// This file loads them, and keeps what the screen asks of the map: which passive is where, how to move to it, how to light a path.
import { useSyncExternalStore } from 'react';

const ART = '/tree/toolkit/';
export const canvas = document.createElement('canvas');
let loading: Promise<void> | null = null;
let version = 0;
const listeners = new Set<() => void>();
// Something the screen draws changed outside React (the tree arrived, an image arrived, information about a passive arrived).
export const bump = () => { version++; listeners.forEach(f => f()); };
export const useMapSignal = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f); }; }, () => version);

const script = (src: string) => new Promise<void>((ok, bad) => {
  const s = document.createElement('script');
  s.src = src; s.onload = () => ok(); s.onerror = () => bad(new Error('Não consegui carregar o desenho da árvore.'));
  document.head.append(s);
});

type Kid = Node | string | null | undefined;
function h(tag: string, attrs: Record<string, string> = {}, ...kids: Kid[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k === 'class' ? 'class' : k, v);
  e.append(...kids.filter((k): k is Node | string => k != null));
  return e;
}

// What the drawing files expect from the page: a canvas called treeCanvas, one text, and images read from tree/toolkit/ (served at the root).
// True when the video card has no WebGL 2: the drawing files cannot show their own message because the canvas is not on the page yet.
export let noVideo = false;
export const NO_VIDEO_TEXT = 'Não consegui desenhar a árvore: a placa de vídeo deste computador não tem WebGL 2. Atualize o driver (o programa) da placa de vídeo e abra de novo. A busca e a ficha continuam funcionando.';
export function loadMap(): Promise<void> {
  loading ??= (async () => {
    canvas.id = 'treeCanvas'; canvas.tabIndex = 0;
    const w = window as unknown as Record<string, unknown>, get = window.fetch.bind(window);
    w.Dom = { byId: (id: string) => (id === 'treeCanvas' ? canvas : document.getElementById(id)), h };
    w.TREE_TEXTS = { noVideo: NO_VIDEO_TEXT };
    window.fetch = (input, init) => get(typeof input === 'string' && input.startsWith('tree/toolkit/') ? '/' + input : input, init);
    for (const f of ['model', 'viewport', 'gl', 'art', 'canvas']) await script(`/js/tree/${f}.js`);
    noVideo = !canvas.getContext('webgl2');
    // The drawing keeps "no icon" if it is made before the sheet arrives, so the first drawing waits for it (ten seconds at most).
    await Promise.race([TreeArt.init(() => { TreeCanvas.rebuild(); bump(); }), new Promise(r => setTimeout(r, 10000))]);
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

export const isStart = (n: MapNode) => TreeModel.isStart(n);
export const draw = () => TreeCanvas.requestDraw();

// The icon of a passive, cut from the sheet of the game's art. Without the sheet, a plain mark of the same size.
export function iconStyle(n: Pick<MapNode, 'type' | 'icon'>, size: number): React.CSSProperties | null {
  const r = TreeArt.ready() ? TreeArt.icon(n) : null, sheet = TreeArt.sheets().skills;
  if (!r || !sheet) return null;
  const k = size / r.w;
  return { width: size, height: size, backgroundImage: `url("${ART}skills.webp")`, backgroundSize: `${sheet.width * k}px ${sheet.height * k}px`, backgroundPosition: `${-r.x * k}px ${-r.y * k}px` };
}

export function zoom(f: number, x?: number, y?: number) { TreeViewport.zoom(f, x, y); draw(); }
export function fit() { TreeViewport.refit(); draw(); }
// Frames a group of passives, with a zoom limit so the surroundings stay in view.
export function frameOn(nodes: MapNode[], fill = 0.6, min = 0, max = 0.35) {
  if (!nodes.length) return;
  const x = nodes.map(n => n.x), y = nodes.map(n => n.y), { width: w, height: hh } = TreeViewport.size(), v = TreeViewport.v;
  const a = Math.min(...x), b = Math.max(...x), c = Math.min(...y), d = Math.max(...y);
  v.k = Math.min(Math.max(Math.min(w / Math.max(b - a, 2000), hh / Math.max(d - c, 2000)) * fill, min), max);
  v.x = w / 2 - (a + b) / 2 * v.k; v.y = hh / 2 - (c + d) / 2 * v.k;
  draw();
}
// If the chosen passive leaves the visible area, the map moves only as much as needed.
export function keepSeen(n: MapNode | null) {
  if (!n) return;
  const { width: w, height: h } = TreeViewport.size(), p = TreeCanvas.screenOf(n), m = Math.min(60, w / 4, h / 4);
  TreeViewport.pan(Math.max(m - p.x, 0) || Math.min(w - m - p.x, 0), Math.max(m - p.y, 0) || Math.min(h - m - p.y, 0));
  draw();
}
export function nodeAt(x: number, y: number, reach = 10) {
  let best: MapNode | null = null, d = reach;
  for (const n of TreeModel.state.nodes) { const p = TreeCanvas.screenOf(n), e = Math.hypot(p.x - x, p.y - y); if (e < d) { d = e; best = n; } }
  return best;
}
// The nearest passive in the direction of the arrow.
export function jumpTo(dx: number, dy: number) {
  const { width: w, height: h } = TreeViewport.size(), v = TreeViewport.v, T = TreeModel.state;
  const from = T.selected ?? { x: (w / 2 - v.x) / v.k, y: (h / 2 - v.y) / v.k, id: null };
  let best: MapNode | null = null, d = Infinity;
  for (const n of T.nodes) {
    if (n.id === from.id) continue;
    const x = n.x - from.x, y = n.y - from.y, a = x * dx + y * dy, s = Math.abs(x * dy - y * dx);
    if (a <= 0 || s > a) continue;
    const e = a + s * 2;
    if (e < d) { d = e; best = n; }
  }
  return best;
}
