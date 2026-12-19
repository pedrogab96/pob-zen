// How the engine's numbers are grouped and named in the tables of "Todos os números" and "Comparar". Nothing here calculates.
import type { NumberRow } from '../bridge/types';
import { LABELS } from './texts';

export const GROUPS: [string, string][] = [['damage', 'Skill'], ['minion', 'Minion'], ['full', 'Full DPS'], ['attributes', 'Atributos'], ['defence', 'Defesas']];
export const groupOf = (n: NumberRow) => (/^(Req)?(Str|Dex|Int)(String)?$/.test(n.id) ? 'attributes' : n.group);
export const rowName = (n: NumberRow) => (n.skill ?? LABELS[n.label] ?? n.label) + (n.id.endsWith('UnreservedPercent') ? ', em %' : '');

// Every number of both lists, in the order of the first, then the ones only the second has. Each group keeps its rows.
export function joinNumbers(first: NumberRow[], second: NumberRow[]) {
  const ids = new Set(first.map(n => n.id)), all = [...first, ...second.filter(n => !ids.has(n.id))];
  return GROUPS.map(([group, title]) => ({ group, title, rows: all.filter(n => groupOf(n) === group) })).filter(g => g.rows.length);
}

// Passives of the tree a build uses (its active spec), read from the build's own file.
export function passivesOf(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const active = Number(doc.querySelector('Tree')?.getAttribute('activeSpec') || 1);
  const spec = doc.querySelectorAll('Tree > Spec')[active - 1] ?? doc.querySelector('Spec');
  return { ids: new Set((spec?.getAttribute('nodes') || '').split(',').filter(Boolean).map(Number)), version: spec?.getAttribute('treeVersion') ?? null };
}

// The number of a passive is only the same inside one version of the game's tree, so builds of two versions are not matched.
export type TreeDifference = { versions: [string | null, string | null] } | { mine: Set<number>; other: Set<number>; otherAll: Set<number>; both: number };
export function treeDifference(mine: string, other: string): TreeDifference {
  const a = passivesOf(mine), b = passivesOf(other);
  if (a.version !== b.version) return { versions: [a.version, b.version] };
  return { mine: new Set([...a.ids].filter(id => !b.ids.has(id))), other: new Set([...b.ids].filter(id => !a.ids.has(id))), otherAll: b.ids, both: [...a.ids].filter(id => b.ids.has(id)).length };
}

// Skills of one build against the other's: skills with the same active gem go on the same row.
interface Group { gems: { name: string; support: boolean }[]; label?: string | null }
export const skillKey = (g: Group) => g.gems.find(x => !x.support)?.name ?? g.label ?? '';
export function pairSkills<T extends Group>(mine: T[], other: T[]): [T | null, T | null][] {
  const left = other.filter(g => g.gems.length), rows: [T | null, T | null][] = [];
  for (const g of mine.filter(x => x.gems.length)) {
    const at = left.findIndex(o => skillKey(o) === skillKey(g));
    rows.push([g, at < 0 ? null : left.splice(at, 1)[0]!]);
  }
  return [...rows, ...left.map((o): [T | null, T | null] => [null, o])];
}
