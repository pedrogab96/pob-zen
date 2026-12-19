// Level and quality apply by themselves a moment after typing. While the engine works, typing goes on and nothing typed is lost.
import { useEffect, useReducer, useRef, useState } from 'react';
import { engine } from '../bridge/engine';
import type { Gem, SkillGroup } from '../bridge/types';
import { actions, getStore, useStore } from '../builds/store';
import { Btn, say } from '../common/widgets';
import { changeText } from '../common/panel';
import { gemAt } from './gem';

type Field = 'level' | 'quality';
const LIMITS: Record<Field, [min: number, max: number, label: string]> = { level: [1, 40, 'Nível'], quality: [0, 100, 'Qualidade'] };
const PAUSE = 600, pause = (ms: number) => new Promise(r => setTimeout(r, ms));
export function valid(f: Field, text: string) { const n = Number(text), [min, max] = LIMITS[f]; return text.trim() !== '' && Number.isInteger(n) && n >= min && n <= max; }

// The gem id goes in the key: if the list moves, what was typed never reaches another gem.
export const keyFor = (group: SkillGroup, gem: Gem) => `${group.index}:${gem.index}:${gem.id}`;
function makeDrafts(opened: number, nameOf: (gem: Gem) => string, changed: () => void) {
  const typed = new Map<string, Partial<Record<Field, string>>>();
  let timer = 0;
  const place = (key: string) => { const [group, gem] = key.split(':').map(Number); return { group: group!, gem: gem! }; };
  const drop = (key: string, f?: Field) => {
    const t = { ...typed.get(key) };
    if (f) delete t[f];
    if (f && Object.keys(t).length) typed.set(key, t); else typed.delete(key);
    changed();
  };
  // The first gem with something new to apply.
  const next = () => {
    const { current, opened: now } = getStore();
    if (!current || now !== opened) { typed.clear(); return null; } // another build was opened
    for (const [key, t] of typed) {
      const at = place(key), gem = gemAt(current, at);
      if (!gem || key !== `${at.group}:${at.gem}:${gem.id}`) { typed.delete(key); continue; }
      const send = (Object.keys(t) as Field[]).filter(f => valid(f, t[f]!) && Number(t[f]) !== (gem[f] ?? 0));
      if (send.length) return { key, at, gem, send, values: Object.fromEntries(send.map(f => [f, Number(t[f])])) as Partial<Record<Field, number>> };
    }
    return null;
  };
  const one = async () => {
    const job = next();
    if (!job) return;
    const { level, quality } = job.values;
    const label = `${nameOf(job.gem)}: ${[level !== undefined && `nível ${level}`, quality !== undefined && `qualidade ${quality}%`].filter(Boolean).join(', ')}`;
    const wrong = await actions.change(label, 'gem_update', { ...job.at, ...job.values });
    for (const f of job.send) if (wrong !== null || Number(typed.get(job.key)?.[f]) === job.values[f]) drop(job.key, f);
    if (wrong === null) say(changeText(label));
  };
  const later = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => void run(), ms); };
  const run = async () => {
    clearTimeout(timer); timer = 0;
    if (engine.busy()) { later(150); return; }
    await one();
    if (!timer && next()) later(PAUSE / 2);
  };
  return {
    drop, now: () => void run(),
    text: (key: string, f: Field) => typed.get(key)?.[f],
    set(key: string, f: Field, text: string) { typed.set(key, { ...typed.get(key), [f]: text }); changed(); later(PAUSE); },
    // Everything typed goes to the engine before another change.
    async settle() { clearTimeout(timer); timer = 0; while (next()) { if (engine.busy()) await pause(50); else await one(); } },
    clear() { clearTimeout(timer); timer = 0; typed.clear(); changed(); },
  };
}
export type Drafts = ReturnType<typeof makeDrafts>;
export function useDrafts(opened: number, nameOf: (gem: Gem) => string): Drafts {
  const [, refresh] = useReducer((n: number) => n + 1, 0), name = useRef(nameOf), steps = useStore(s => s.history.length), had = useRef(steps);
  const [drafts] = useState(() => makeDrafts(opened, gem => name.current(gem), refresh));
  useEffect(() => { name.current = nameOf; }, [nameOf]);
  // Undoing throws away what was still being typed; leaving the screen applies it.
  useEffect(() => { if (steps < had.current) drafts.clear(); had.current = steps; }, [steps, drafts]);
  useEffect(() => () => void drafts.settle(), [drafts]);
  return drafts;
}

interface FieldProps { at: string; gem: Gem; f: Field; name: string; drafts: Drafts }
export function NumField({ at, gem, f, name, drafts }: FieldProps) {
  const [min, max, label] = LIMITS[f], shown = drafts.text(at, f) ?? String(gem[f] ?? 0), ok = valid(f, shown);
  return <input className="input" type="number" inputMode="numeric" min={min} max={max} step={1} value={shown} aria-label={`${label} de ${name}, de ${min} a ${max}`} aria-invalid={!ok} title={ok ? undefined : `Use de ${min} a ${max}`}
    onChange={e => drafts.set(at, f, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); drafts.now(); } }}
    onBlur={() => { if (!ok) { drafts.drop(at, f); say(`${label} vai de ${min} a ${max}; o valor anterior voltou.`); } }} />;
}
export function Stepper(p: FieldProps) {
  const [min, max, label] = LIMITS[p.f], text = p.drafts.text(p.at, p.f), now = text !== undefined && valid(p.f, text) ? Number(text) : p.gem[p.f] ?? 0;
  const go = (by: number) => p.drafts.set(p.at, p.f, String(Math.max(min, Math.min(max, now + by))));
  return <div className="stepper"><span>{label}</span><span className="join"><Btn aria-label={`Diminuir ${label.toLowerCase()}`} onClick={() => go(-1)}>−</Btn><NumField {...p} /><Btn aria-label={`Aumentar ${label.toLowerCase()}`} onClick={() => go(1)}>+</Btn></span>{p.f === 'quality' && '%'}</div>;
}
