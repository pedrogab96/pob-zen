// Words and small conversions for the passives. Nothing here talks to the engine or the map.
import type { Damage, NumberRow, PassiveInfo } from '../bridge/types';
import { LABELS } from '../comum/texts';
import type { PreviewRow } from '../gemas/gema';

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const points = (n: number) => plural(n, 'ponto');
const TYPES: Record<string, string> = {
  Normal: 'Passiva pequena', Notable: 'Passiva notável', Keystone: 'Passiva-chave', Socket: 'Espaço de joia', ClassStart: 'Início da classe', AscendClassStart: 'Início da ascendência',
};
export const typeOf = (n: { type: string; ascendancy?: string | null }) => (n.ascendancy && n.type !== 'AscendClassStart' ? 'Ascendência' : TYPES[n.type] ?? 'Passiva');
export const nameOf = (n: { name?: string }) => n.name || 'Sem nome';

export type Tone = 'better' | 'worse' | null;
export interface Read { fx: [string, Tone][]; gain: [string, Tone][]; extra: string[] }
// The engine's text comes in one list. This separates the effect of the passive, what changes in the build, the gold and the points that come back.
export function read(i: PassiveInfo): Read {
  const fx: Read['fx'] = [], extra: string[] = [];
  let gain: Read['gain'] = [], on = false;
  i.lines.forEach((t, k) => {
    const gold = t.match(/^([\d.,]+) Gold required to (un)?allocate/), back = t.match(/^(\d+) points? gained from unallocating/);
    if (/will give you:$/.test(t)) { on = true; gain = []; }
    else if (gold) extra.push(`${gold[1]!.replace(/,/g, '.')} de ouro para ${gold[2] ? 'remover' : 'alocar'}`);
    else if (back) extra.push(`${points(+back[1]!)} ${+back[1]! === 1 ? 'volta' : 'voltam'} ao remover`);
    else if (/^\d+ points? to node|^No changes from/.test(t) || (!on && !fx.length && t === i.name)) return;
    else (on ? gain : fx).push([t.replace(/ \[[^\]]*\]/g, ''), (i.tones?.[k] || null) as Tone]);
  });
  return { fx, gain, extra };
}

// The cost of reaching a passive, in words. undefined: the engine has not said yet.
export function costText(cost: number | null | undefined) {
  if (cost === undefined) return 'Vendo o custo…';
  return cost == null ? 'Sem caminho até a build' : points(cost);
}
// In a weapon set the cost only comes with the details of the passive.
export const costOf = (n: { cost?: number | null }, i: PassiveInfo | undefined, mode: number) => (i ? i.cost : mode && n.cost != null ? undefined : n.cost ?? null);
export const where = (n: { weaponSet?: number | null }) => (n.weaponSet ? `Na build, armas ${n.weaponSet}` : 'Na build');

export interface Side { damage?: Damage | null; numbers: NumberRow[] }
// Only what changes: the damage of the main skill, EHP, and the few numbers that follow. What stays the same becomes a sentence.
export function impact(a: Side, b: Side, skill?: string | null): { rows: PreviewRow[]; same: string[] } {
  const num = (s: Side, id: string) => s.numbers.find(n => n.id === id);
  const pairs: [string, string, PreviewRow[1], PreviewRow[2]][] = [];
  if (a.damage || b.damage) pairs.push(['o dano', 'Dano' + (skill ? ' de ' + skill : ''), a.damage ?? undefined, b.damage ?? undefined]);
  pairs.push(['o EHP', 'EHP', num(a, 'TotalEHP'), num(b, 'TotalEHP')]);
  const same = pairs.filter(([, , x, y]) => x?.text === y?.text).map(p => p[0]);
  const rows = pairs.filter(([, , x, y]) => x?.text !== y?.text).map(([, l, x, y]): PreviewRow => [l, x, y]);
  for (const id of ['EnergyShield', 'Life', 'Mana', 'SpiritUnreserved']) {
    const x = num(a, id), y = num(b, id), row = y ?? x;
    if (row && x?.text !== y?.text) rows.push([LABELS[row.label] ?? row.label, x, y]);
  }
  return { rows, same };
}

// A point count that goes over what the character can have.
export function overflow(points: [number, number][] | undefined, sets: number) {
  const names = ['normais', ...Array.from({ length: sets }, (_, i) => `das armas ${i + 1}`), 'de ascendência'];
  return (points ?? []).map(([a, b], i) => a > b && `${a - b} a mais nos ${names[i]}`).filter((x): x is string => !!x);
}
export function freeText(used: number, max: number) {
  const d = max - used;
  return d < 0 ? `${points(-d)} além do limite` : d ? `${points(d)} ${d === 1 ? 'livre' : 'livres'}` : 'Nenhum ponto livre';
}
