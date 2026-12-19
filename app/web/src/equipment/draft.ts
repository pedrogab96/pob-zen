// The item being edited. The engine owns the item: each change is an operation it applies to the text, and the numbers shown are its answer.
// This file only remembers what the engine does not: what each row was at the start, and what was taken out.
import { useCallback, useEffect, useRef, useState } from 'react';
import { engine } from '../bridge/engine';
import type { EditLine, EditMod, EditOp, EditReply, Item } from '../bridge/types';
import { shapeOf } from '../common/names';

export interface Row { key: number; lines: EditLine[]; start: string[] | null; mod: string | null } // start: the lines before editing (null = added now)
export interface Gone { key: number; lines: string[]; mod: string | null; start: string[] | null }
export interface Draft { of: string; reply: EditReply; mods: EditMod[]; rows: Row[]; gone: Gone[]; dirty: boolean }
export interface PlannedRow { key: number; size: number; start: string[] | null; mod: string | null }
export type Plan = { ops: EditOp[]; rows: PlannedRow[]; gone?: Gone[] } | null;
export type Change = (d: Draft) => Plan;

let serial = 0;
export const limitOf = (item: Item) => (item.rarity === 'RARE' ? 3 : item.rarity === 'MAGIC' ? 1 : 0);
const movable = (l: EditLine) => typeof l.remove === 'number';
export const texts = (r: { lines: EditLine[] }) => r.lines.map(l => l.text);
export const placeOf = (r: Row) => r.lines[0]!.remove!;

// Lines given by the same affix are one row.
export function firstRows(lines: EditLine[]): Row[] {
  const rows: Row[] = [];
  for (const line of lines.filter(movable)) {
    const id = line.affix?.id ?? null, last = rows.at(-1);
    if (id && last?.mod === id && !last.lines.some(l => shapeOf(l.text) === shapeOf(line.text))) last.lines.push(line);
    else rows.push({ key: ++serial, lines: [line], start: null, mod: id });
  }
  for (const r of rows) r.start = texts(r);
  return rows;
}
// Puts the answer of the engine in the rows the plan expected. A different number of lines means the engine changed more than asked: start over.
export function placeRows(lines: EditLine[], plan: PlannedRow[]): Row[] {
  const list = lines.filter(movable);
  if (plan.reduce((n, r) => n + r.size, 0) !== list.length) return firstRows(lines);
  let i = 0;
  return plan.map(r => { const own = list.slice(i, i += r.size); return { key: r.key, lines: own, start: r.start, mod: own[0]?.affix?.id ?? r.mod }; });
}
const keep = (d: Draft): PlannedRow[] => d.rows.map(r => ({ key: r.key, size: r.lines.length, start: r.start, mod: r.mod }));
const takeOut = (r: Row): EditOp[] => r.lines.map(() => ({ remove: placeOf(r) }));
const linesIn = (m: EditMod) => m.text.split(' / ').length;

// Every change of the form, as operations for the engine plus what the rows become.
export const changes = {
  ops: (...ops: EditOp[]): Change => d => ({ ops, rows: keep(d) }),
  remove: (key: number): Change => d => {
    const r = d.rows.find(x => x.key === key);
    return r ? { ops: takeOut(r), rows: keep(d).filter(x => x.key !== key), gone: [...d.gone, { key, lines: texts(r), mod: r.mod, start: r.start }] } : null;
  },
  back: (key: number): Change => d => {
    const g = d.gone.find(x => x.key === key);
    return g ? { ops: g.lines.map(line => ({ line })), rows: [...keep(d), { key, size: g.lines.length, start: g.start, mod: g.mod }], gone: d.gone.filter(x => x !== g) } : null;
  },
  reset: (key: number): Change => d => {
    const r = d.rows.find(x => x.key === key), start = r?.start;
    if (!r || !start) return null;
    return { ops: [...takeOut(r), ...start.map((line, k) => ({ line, at: placeOf(r) + k }))], rows: keep(d).map(x => (x.key === key ? { ...x, size: start.length, mod: null } : x)) };
  },
  add: (mod: EditMod): Change => d => ({ ops: [{ add: mod.id, max: true }], rows: [...keep(d), { key: ++serial, size: linesIn(mod), start: null, mod: mod.id }] }),
  put: (list: { key: number; mod: EditMod }[]): Change => d => {
    // from the last to the first, so that a row with another number of lines does not move the ones still to come
    const pairs = list.flatMap(({ key, mod }) => { const row = d.rows.find(r => r.key === key); return row ? [{ row, mod }] : []; }).sort((a, b) => placeOf(b.row) - placeOf(a.row));
    if (!pairs.length) return null;
    return {
      ops: pairs.flatMap(({ row, mod }) => [...takeOut(row), { add: mod.id, max: true, at: placeOf(row) }]),
      rows: keep(d).map(r => { const p = pairs.find(x => x.row.key === r.key); return p ? { ...r, size: linesIn(p.mod), mod: p.mod.id } : r; }),
    };
  },
};

// Changes left open stay here while the app is open, one per place, until equipped or thrown away.
const drafts = new Map<string, Draft>();
export const hasDraft = (slot: string, item?: Item | null) => { const d = drafts.get(slot); return !!d && d.dirty && d.of === item?.text; };
export const dropDraft = (slot: string) => { drafts.delete(slot); };

export function useDraft(slot: string, item: Item, fresh = false) {
  const [draft, setDraft] = useState<Draft | null>(() => (hasDraft(slot, item) ? drafts.get(slot)! : null));
  const [error, setError] = useState(''), [busy, setBusy] = useState(0);
  const now = useRef(draft), line = useRef<Promise<unknown>>(Promise.resolve()), alive = useRef(true);
  const put = useCallback((d: Draft) => { now.current = d; if (d.dirty) drafts.set(slot, d); else drafts.delete(slot); setDraft(d); }, [slot]);
  // One change at a time, in the order asked; each one starts from the answer of the one before.
  const queue = useCallback((job: () => Promise<void>): Promise<boolean> => {
    setBusy(n => n + 1);
    const done = line.current.then(() => (alive.current ? job() : undefined)).then(() => { setError(''); return true; }, (e: unknown) => {
      setError(e instanceof Error && e.message ? e.message : 'Não consegui calcular. Tente de novo.');
      return false;
    }).finally(() => setBusy(n => n - 1));
    line.current = done;
    return done;
  }, []);
  const read = useCallback((text: string, dirty: boolean) => queue(async () => {
    const reply = await engine.ask('item_edit', { slot, text }, { quiet: true });
    if (!alive.current) return;
    const before = now.current, rows = firstRows(reply.lines), shape = (list: string[]) => list.map(shapeOf).join('\n');
    if (dirty && before) for (const r of rows) r.start = before.rows.find(x => x.start && shape(x.start) === shape(texts(r)))?.start ?? null;
    put({ of: item.text, reply, mods: reply.mods ?? [], rows, gone: [], dirty });
  }), [queue, slot, item.text, put]);
  useEffect(() => { alive.current = true; if (!now.current) void read(item.text, fresh); return () => { alive.current = false; }; }, [read, item.text]);
  const change = useCallback((plan: Change) => queue(async () => {
    const d = now.current, p = d && plan(d);
    if (!d || !p) return;
    const reply = await engine.ask('item_edit', { slot, text: d.reply.text, ops: p.ops }, { quiet: true });
    if (alive.current) put({ ...d, reply, rows: placeRows(reply.lines, p.rows), gone: p.gone ?? d.gone, dirty: true });
  }), [queue, slot, put]);
  return { draft, error, busy: busy > 0, change, restart: () => read(item.text, fresh), useText: (text: string) => read(text, true), settled: () => line.current, latest: () => now.current };
}

// Families of modifiers: the same effect in different tiers, best first.
export interface Family { key: string; type: string; group: string; tiers: EditMod[] }
const RANGE = /\((-?[\d.]+)-(-?[\d.]+)\)/g;
export const atMax = (m: EditMod) => m.text.replace(RANGE, '$2').split(' / ');
export const familyKey = (m: EditMod) => `${m.type}|${m.group}|${shapeOf(atMax(m).join(' / '))}`;
export function familiesOf(mods: EditMod[]): Map<string, Family> {
  const all = new Map<string, Family>();
  for (const m of mods) { const key = familyKey(m), f = all.get(key); if (f) f.tiers.push(m); else all.set(key, { key, type: m.type, group: m.group, tiers: [m] }); }
  for (const f of all.values()) f.tiers.sort((a, b) => b.level - a.level);
  return all;
}
export const best = (f: Family, level: number) => f.tiers.find(t => t.level <= level) ?? f.tiers.at(-1)!;
export const numbersOf = (lines: string[]) => lines.flatMap(l => l.match(/\d+(?:\.\d+)?/g) ?? []);
export const spanOf = (m: EditMod) => ([...m.text.matchAll(RANGE)].map(x => `${x[1]}–${x[2]}`).join(' e ') || numbersOf([m.text]).join(' e ')).replaceAll('.', ',');
