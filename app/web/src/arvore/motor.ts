// What the tree asks of the engine, besides the changes themselves: the tree, the details of a passive, the numbers "if I allocate", the search.
// All of these are quiet requests: they never block the screen. The engine answers one at a time, in the order asked.
import { engine } from '../bridge/engine';
import type { Comparison, PassiveHit, PassiveInfo } from '../bridge/types';
import { bump, canvas, draw, fit, isStart, loadMap } from './desenho';

// ---- the tree on the map ----
// A click lights the passives at once; the lights are only drawing and come off when the engine's tree arrives (or the change fails).
let held: MapMark[] = [];
let syncedXml = '', chain: Promise<void> = Promise.resolve();
export const holdMarks = (marks: MapMark[]) => { held.push(...marks); };
export const dropMarks = (marks: MapMark[]) => { held = held.filter(m => !marks.includes(m)); TreeModel.unmark(marks); TreeCanvas.rebuild(); };
export const treeIs = (xml: string) => syncedXml === xml;

// Brings the map to the state of this build. After the first time only the passives that changed come back.
export function syncTree(xml: string, fresh = false): Promise<void> {
  const run = chain.then(async () => {
    await loadMap();
    if (!fresh && syncedXml === xml) return;
    if (fresh) TreeModel.state.stamp = undefined;
    const have = TreeModel.state.loaded && !fresh ? TreeModel.state.stamp : undefined;
    const r = await engine.ask('tree', have === undefined ? { mode: 0 } : { mode: 0, have }, { quiet: true });
    TreeModel.load(r);
    TreeModel.unmark(held.splice(0));
    TreeCanvas.rebuild();
    if (fresh) fit();
    syncedXml = xml;
    bump();
  });
  chain = run.then(() => {}, () => {});
  return run;
}
export const forgetTree = () => { syncedXml = ''; held = []; };
// Both screens that show the map (Tree and Compare) ask through here: the whole tree comes once for each opened build, then only the changes.
let treeFor = -1;
export async function syncOpened(opened: number, xml: string) {
  const fresh = treeFor !== opened;
  if (fresh) forgetTree();
  await syncTree(xml, fresh);
  treeFor = opened;
}

// ---- details of a passive ----
const cache = { xml: '', mode: 0, done: new Map<number, PassiveInfo>(), pending: new Map<number, Promise<PassiveInfo>>(), turn: 0 };
export function forgetInfo() { cache.turn++; cache.done.clear(); cache.pending.clear(); }
export const knownInfo = (id: number) => cache.done.get(id);
export function infoOf(xml: string, mode: number, id: number): Promise<PassiveInfo> {
  if (cache.xml !== xml || cache.mode !== mode) { forgetInfo(); cache.xml = xml; cache.mode = mode; }
  const known = cache.done.get(id);
  if (known) return Promise.resolve(known);
  let p = cache.pending.get(id);
  if (!p) {
    const turn = cache.turn;
    p = engine.ask('passive_info', { id, mode }, { quiet: true }).then(i => { if (turn === cache.turn) cache.done.set(id, i); return i; })
      .finally(() => { if (cache.pending.get(id) === p) cache.pending.delete(id); });
    cache.pending.set(id, p);
  }
  return p;
}

// Green: the path to the passive. Red: what leaves with it. Valid for the passive under the mouse or, without one, the chosen one.
export function paint() {
  const T = TreeModel.state, n = T.hovered ?? T.selected, i = n && cache.done.get(n.id);
  T.preview = !T.compare && i && n && !isStart(n) ? { id: n.id, green: new Set(n.allocated ? [] : i.pathIds), red: new Set(n.allocated ? i.dependIds : []) } : null;
  draw();
}

// ---- "if I allocate" numbers ----
const previews = new Map<string, Promise<Comparison>>();
export function previewOf(xml: string, mode: number, id: number): Promise<Comparison> {
  const key = `${xml.length}:${xml.slice(-64)}:${mode}:${id}`;
  let p = previews.get(key);
  if (!p) {
    if (previews.size > 30) previews.delete(previews.keys().next().value!);
    p = engine.ask('passive_preview', { id, mode }, { quiet: true });
    p.catch(() => previews.delete(key));
    previews.set(key, p);
  }
  return p;
}

// ---- search ----
export interface Found { text: string; ids: number[]; list: PassiveHit[] }
export async function searchTree(text: string): Promise<Found> {
  const ids = await engine.ask('tree_search', { text }, { quiet: true }), list = await engine.ask('passive_search', { text }, { quiet: true });
  return { text, ids: ids.ids, list: list.list };
}

export { canvas };
