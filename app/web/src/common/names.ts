// Portuguese names and modifier lines for what the engine writes in English, from the same game table that reads pasted items.
// Only for display. What the table does not have stays in English (and is marked as English for screen readers).
import { useEffect, useState } from 'react';
import { readCatalog } from './catalog';
import type { PtData } from './item-pt';

export interface Said { text: string; en: boolean }
export interface Names { base(name: string): Said; unique(name: string): Said; gem(name: string): Said; line(text: string): Said }
// Skills that only items grant are not in the list of gems: their name comes from the item line.
const GRANTS = /^Grants Skill: Level # (.+)$/, CONCEDE = /^Concede Habilidade: (.+) nível #$/;
const NUMBER = /\d+(?:\.\d+)?/g;
export const shapeOf = (line: string) => line.replace(NUMBER, '#').replaceAll('+#', '#');
const SWAP: Record<string, string> = { increased: 'reduced', reduced: 'increased', more: 'less', less: 'more' };

export function makeNames(data: PtData): Names {
  const invert = (map: Record<string, string>) => {
    const out = new Map<string, string>();
    for (const [pt, en] of Object.entries(map)) if (!out.has(en)) out.set(en, pt);
    return (name: string): Said => { const pt = out.get(name); return { text: pt ?? name, en: !pt }; };
  };
  const gems = { ...data.gems };
  const known = new Set(Object.values(gems));
  for (const [pt, en] of data.stats) {
    const name = en.match(GRANTS)?.[1], said = pt.match(CONCEDE)?.[1];
    if (name && said && !known.has(name) && !Object.hasOwn(gems, said)) { gems[said] = name; known.add(name); }
  }
  const lines = new Map<string, string>();
  for (const pass of [false, true]) for (const [pt, en, negate] of data.stats) {
    if (!!negate !== pass || pt.includes('\n') || en.includes('\n')) continue;
    if (negate && !/\b(increased|reduced|more|less)\b/.test(en)) continue;
    const key = (negate ? en.replace(/\b(increased|reduced|more|less)\b/, w => SWAP[w]!) : en).replaceAll('+#', '#');
    if (!lines.has(key)) lines.set(key, pt);
  }
  return {
    base: invert(data.items), unique: invert(data.uniques), gem: invert(gems),
    line(text) {
      const bonded = /^Bonded: /.test(text), body = bonded ? text.slice(8) : text;
      const pt = lines.get(shapeOf(body)), values = body.match(/\+?\d+(?:\.\d+)?/g) ?? [];
      if (!pt || (pt.match(/#/g)?.length ?? 0) !== values.length) return { text, en: true };
      let i = 0;
      const said = pt.replace(/\+?#/g, hole => { const v = values[i++]!; return (hole[0] === '+' && v[0] !== '+' ? '+' + v : v).replace('.', ','); });
      return { text: (bonded ? 'Vínculo: ' : '') + said, en: false };
    },
  };
}
const english: Names = (() => { const same = (text: string): Said => ({ text, en: true }); return { base: same, unique: same, gem: same, line: same }; })();
let ready: Names | null = null;
export function useNames(): Names {
  const [names, setNames] = useState(ready);
  useEffect(() => {
    if (ready) return;
    let on = true;
    readCatalog<PtData>('pt').then(data => { ready ??= makeNames(data); if (on) setNames(ready); }, () => {});
    return () => { on = false; };
  }, []);
  return names ?? english;
}
