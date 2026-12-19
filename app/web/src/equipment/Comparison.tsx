import type { Damage, NumberRow } from '../bridge/types';
import { difference } from '../common/numbers';
import { LABELS } from '../common/texts';

interface Both { before?: NumberRow[]; after?: NumberRow[]; damage?: { before: Damage; after: Damage } | null; minion?: boolean | null }
type Row = [string, Reading | undefined, Reading | undefined];
type Reading = { n?: number; text: string; decimals?: number; suffix?: string | null; lowerIsBetter?: boolean };
const SKIP = ['TotalEHP', 'TotalDPS', 'WithIgniteDPS', 'SpiritUnreservedPercent'];
const TOP = ['EnergyShield', 'Life', 'Mana', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist', 'Armour', 'Evasion', 'EffectiveMovementSpeedMod'];

export function verdict(now?: Reading, was?: Reading): { text: string; className?: 'better' | 'worse'; word?: string } | null {
  if (!now || !was) return now || was ? { text: now ? 'novo' : 'deixou de existir' } : null;
  const d = difference(now, was);
  if (!d) return now.text === was.text ? null : { text: 'só a sobra mudou' };
  if (!d.className) return { text: d.text };
  return { text: d.text, className: d.className, word: now.lowerIsBetter ? (d.className === 'better' ? 'Melhora' : 'Piora') : d.className === 'better' ? 'Ganho' : 'Perda' };
}
export function rows({ before = [], after = [], damage }: Both): Row[] {
  const a = new Map(before.map(n => [n.id, n])), b = new Map(after.map(n => [n.id, n]));
  const rank = (id: string) => { const k = TOP.indexOf(id); return k < 0 ? 99 : k; };
  const ids = [...new Set([...a.keys(), ...b.keys()])].filter(id => !SKIP.includes(id) && a.get(id)?.text !== b.get(id)?.text).sort((x, y) => rank(x) - rank(y));
  return [...(damage ? [['Dano', damage.before, damage.after] as Row] : []), ['EHP', a.get('TotalEHP'), b.get('TotalEHP')],
    ...ids.map((id): Row => { const n = (b.get(id) ?? a.get(id))!; return [n.skill ?? LABELS[n.label] ?? n.label, a.get(id), b.get(id)]; })];
}

export function Table({ place, max = 8, column = 'Com a troca', ...both }: Both & { place: string; max?: number; column?: string }) {
  const all = rows(both);
  const table = (list: Row[], caption: string, head: boolean) => <table className="cmp"><caption className={head ? 'cap' : 'sr'}>{caption}</caption>
    <thead className={head ? undefined : 'sr'}><tr>{['Atributo', 'Antes', column, 'Diferença'].map(x => <th scope="col" key={x}>{x}</th>)}</tr></thead>
    <tbody>{list.map(([name, a, b], i) => { const d = verdict(b, a); return <tr key={name + i}><th scope="row">{name}</th><td>{a?.text ?? 'não há'}</td><td>{b?.text ?? 'não há'}</td>
      <td className="delta">{!d ? <span className="na">igual</span> : d.className ? <><b className={d.className}>{d.text}</b><small className={d.className}>{d.word}</small></> : <span className="na">{d.text}</span>}</td></tr>; })}</tbody></table>;
  return <>{both.minion && !both.damage && <p className="cap">O dano de minion só aparece depois de usar.</p>}{table(all.slice(0, max), `Em ${place}`, true)}
    {all.length > max && <details className="cmp-more"><summary>Ver mais {all.length - max} números que mudaram</summary>{table(all.slice(max), `Em ${place}, outros números`, false)}</details>}</>;
}
