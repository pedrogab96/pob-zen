// The open build, its history and the messages shown about it. One place changes it; components only read it and call its actions.
import { useSyncExternalStore } from 'react';
import { engine } from '../bridge/engine';
import { host } from '../bridge/host';
import { start as startTrade } from '../trade/trade';
import { startGameShortcuts } from '../game-overlay/game';
import type { BuildState, Command, Commands } from '../bridge/types';

export interface Notice { text: string; error?: boolean; action?: { label: string; run(): void } }
export interface Store {
  phase: 'none' | 'loading' | 'error' | 'ready';
  opened: number; // changes when another build is opened: screens start over
  loadingName: string; loadError: string;
  current: BuildState | null;
  previous: BuildState | null; // build before the last change: the summary shows the difference
  other: BuildState | null;
  lost: { gems: string[]; passives: string[] }; // what the opened file had and the engine left out; later answers no longer say it
  lastChange: string;
  history: string[];
  savedXml: string; filePath: string;
  busy: boolean; notice: Notice | null;
}
const initial: Store = { phase: 'none', opened: 0, loadingName: '', loadError: '', current: null, previous: null, other: null, lost: { gems: [], passives: [] }, lastChange: '', history: [], savedXml: '', filePath: '', busy: false, notice: null };
let state = initial;
const listeners = new Set<() => void>();
function set(change: Partial<Store>) { state = { ...state, ...change }; listeners.forEach(fn => fn()); }
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getStore = () => state;
export function useStore<T>(pick: (s: Store) => T): T { return useSyncExternalStore(subscribe, () => pick(state)); }
export const isDirty = (s: Store) => !!s.current && s.current.xml !== s.savedXml;

export const notice = (text: string, error = false, action?: Notice['action']) => set({ notice: text ? { text, error, action } : null });
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function show(current: BuildState, rest: Partial<Store> = {}) {
  set({ current, ...rest });
  host.send('pending', { value: isDirty(state) });
}

type BuildCommand = { [K in Command]: Commands[K]['out'] extends BuildState ? K : never }[Command];

// Changes the build. Returns an error text, or null when it worked.
async function change<K extends BuildCommand>(phrase: string | ((r: BuildState) => string), command: K, data: Commands[K]['in']): Promise<string | null> {
  const before = state.current;
  if (!before || engine.busy()) return 'Espere o cálculo atual terminar.';
  notice('');
  try {
    const r = await engine.ask(command, data) as BuildState;
    show(r, { previous: before, history: [...state.history, before.xml], lastChange: typeof phrase === 'function' ? phrase(r) : phrase });
    return null;
  } catch (error) {
    const text = message(error);
    if (text) notice(text, true);
    return text || 'O motor reiniciou.';
  }
}

let opening = 0, last: Parameters<typeof openFile>[0] | null = null;
async function openFile(file: { xml: string; name: string; path?: string | null }) {
  last = file;
  const turn = ++opening, had = state.phase === 'ready' ? state.current : null;
  set({ phase: 'loading', loadingName: file.name, notice: null });
  try {
    const r = await engine.ask('open', { xml: file.xml, name: file.name, auto: true });
    if (turn !== opening) return;
    show(r, { phase: 'ready', opened: turn, previous: null, other: null, lost: { gems: r.lostGems, passives: r.lostPassives }, history: [], lastChange: '', savedXml: r.xml, filePath: file.path || '' });
    if (!file.path) host.send('rememberBuild', { name: file.name, xml: file.xml }); // no file yet (code or game import): keep a copy so the next start reopens it
  } catch (error) {
    if (turn !== opening) return;
    const text = message(error);
    if (text) set({ phase: 'error', loadError: text });
    else if (!had) set({ phase: 'none' });
  }
}

async function crashed(reason: string) {
  const build = state.current, asked = engine.busy();
  opening++;
  engine.failAll();
  host.send('restartEngine', {});
  if (!build) {
    set({ phase: 'none' });
    notice(reason + ' Liguei de novo. Tente abrir a build outra vez.', true);
    return;
  }
  try {
    const r = await engine.ask('open', { xml: build.xml, name: build.name });
    show(r, { phase: 'ready' });
    notice(reason + ' Liguei de novo e reabri sua build como estava.' + (asked ? ' Se você tinha acabado de pedir algo, peça de novo.' : ''), true);
  } catch {
    notice(reason + ' Não consegui ligar de novo.', true, { label: 'Tentar de novo', run: () => void crashed(reason) });
  }
}

// The other build is opened in the engine only to take its numbers, then the open build is put back. It is never edited or saved.
async function compareWith(file: { xml: string; name: string }) {
  const mine = state.current;
  if (!mine || engine.busy()) return;
  notice('');
  let other: BuildState | null = null;
  try { other = await engine.ask('open', { xml: file.xml, name: file.name }); } catch (error) { const text = message(error); if (text) notice(text, true); }
  try { await engine.ask('open', { xml: mine.xml, name: mine.name }); } catch (error) { return void crashed(message(error) || 'Não consegui voltar à sua build.'); }
  if (other && state.current === mine) set({ other });
}

// Asks the game's website again for the character this build came from. This is a refresh, not an edit: it replaces the build
// with no Undo and no "unsaved changes", and keeps its copy up to date by itself (the file it came from, or the remembered copy).
let updating = false, listening = false;
async function applyGameUpdate(m: { who: unknown; character: unknown }, base: BuildState) {
  const file = state.filePath;
  try {
    const r = await engine.ask('character_import', { character: m.character, name: state.current?.name ?? base.name, who: m.who }) as BuildState;
    show(r, { previous: null, other: null, lost: { gems: r.lostGems, passives: r.lostPassives }, history: [], lastChange: '', savedXml: r.xml });
    if (file) host.send('save', { name: r.name, xml: r.xml, path: file, ask: false });
    else host.send('rememberBuild', { name: r.name, xml: r.xml });
    notice('Build atualizada com o personagem do jogo.');
  } catch (error) {
    const text = message(error);
    if (text) notice(text, true);
  }
}
function updateFromGame() {
  const b = state.current;
  if (!b?.importHash || updating || engine.busy()) return;
  updating = true;
  notice('Buscando o personagem no jogo…');
  if (!listening) { // one listener for the whole session, not one more per click
    listening = true;
    host.on('poeUpdated', m => { if (!updating) return; updating = false; const cur = state.current; if (cur) void applyGameUpdate(m, cur); });
    host.on('poeError', m => { if (!updating) return; updating = false; notice(m.text, true); });
  }
  host.send('poeUpdate', { hash: b.importHash });
}

export const actions = {
  change, openFile, compareWith, updateFromGame,
  stopComparing() { set({ other: null }); },
  askCompare() { if (!engine.busy()) host.send('open', { compare: true }); },
  // Another way of looking at the same build (weapon set): nothing to undo.
  async view<K extends BuildCommand>(command: K, data: Commands[K]['in']) {
    if (!state.current || engine.busy()) return false;
    try { show(await engine.ask(command, data) as BuildState, { previous: null }); return true; }
    catch (error) { const text = message(error); if (text) notice(text, true); return false; }
  },
  async undo() {
    const xml = state.history.at(-1), now = state.current;
    if (!xml || !now || engine.busy()) return false;
    notice('');
    try {
      const r = await engine.ask('open', { xml, name: now.name });
      show(r, { previous: null, history: state.history.slice(0, -1), lastChange: '' });
      return true;
    } catch (error) { const text = message(error); if (text) notice(text, true); return false; }
  },
  save(ask: boolean) {
    const b = state.current;
    if (b && !engine.busy()) host.send('save', { name: b.name, xml: b.xml, path: state.filePath, ask });
  },
  pickFile() { if (!engine.busy()) host.send('open', {}); },
  // Leaves the loading screen. The engine still finishes the old request; its answer is ignored.
  cancelOpening() {
    opening++;
    const b = state.current;
    if (!b) { set({ phase: 'none' }); return; }
    set({ phase: 'ready' });
    void engine.ask('open', { xml: b.xml, name: b.name }).then(r => show(r), () => {});
  },
  retry() { if (last) void openFile(last); },
  closeError() { set({ phase: state.current ? 'ready' : 'none' }); },
};

export function start() {
  engine.start({ crash: reason => void crashed(reason), busy: busy => { if (busy !== state.busy) set({ busy }); } });
  host.on('file', m => { if (m.compare) void compareWith(m); else void openFile(m); });
  host.on('saved', m => {
    if (!state.current) return;
    set({ savedXml: m.xml, filePath: m.path, current: { ...state.current, name: m.name || state.current.name }, notice: { text: 'Build salva em ' + m.path } });
    host.send('pending', { value: isDirty(state) });
  });
  host.on('error', m => notice(m.text, true));
  startTrade();
  startGameShortcuts();
  host.start();
}
