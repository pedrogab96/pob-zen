// "Todos os números": every number the engine gives for the build, with what the last change did to each one.
import { useState } from 'react';
import type { BuildState, NumberRow } from '../bridge/types';
import { difference, formatNumber, verdict } from '../common/numbers';
import { joinNumbers, rowName } from '../common/tables';

// A number that is in only one of the two lists is told as such: absent is not zero.
export function Cell({ now, was, lowerIsBetter }: { now?: NumberRow; was?: NumberRow; lowerIsBetter?: boolean }) {
  if (!now && !was) return null;
  const d = !now ? { text: 'deixou de existir', className: '' as const } : !was ? { text: 'novo', className: '' as const } : difference(now, was);
  if (!d) return <td className="dif" />;
  const v = verdict(d, lowerIsBetter ?? now?.lowerIsBetter);
  return <td className={`dif ${d.className}`}>{v.text}{v.word && <small> {v.word}</small>}</td>;
}

type Reading = Parameters<typeof difference>[0];
const effect = (name: string, now?: Reading, was?: Reading) => {
  const d = difference(now, was), pct = d && now?.n !== undefined && was?.n && was.n > 0 ? `${d.text[0]}${formatNumber(Math.abs(now.n / was.n - 1) * 100, 1)}%` : null;
  return <span className="effect" key={name}>{name} <b className={d?.className}>{pct ?? d?.text ?? 'igual'}</b></span>;
};

export function Numbers({ build, was, change, busy }: { build: BuildState; was: BuildState | null; change: string; busy: boolean }) {
  const [only, setOnly] = useState(false);
  const now = new Map(build.numbers.map(n => [n.id, n])), old = new Map((was?.numbers ?? []).map(n => [n.id, n]));
  const differs = (n: NumberRow) => !!was && (!now.has(n.id) || !old.has(n.id) || !!difference(now.get(n.id), old.get(n.id)));
  const groups = joinNumbers(build.numbers, was?.numbers ?? []).map(g => ({ ...g, rows: only ? g.rows.filter(differs) : g.rows })).filter(g => g.rows.length);
  const ehp = (b: BuildState) => b.numbers.find(n => n.id === 'TotalEHP');
  return <section className="numbers" aria-labelledby="nTitle" aria-busy={busy}>
    <h2 id="nTitle" className="sub">Todos os números</h2>
    {was ? <div className="notice info"><p><strong>{change || 'Última mudança'}</strong></p>
      <p className="effects">{effect('Dano', build.skill, was.skill)}{effect('EHP', ehp(build), ehp(was))}</p>
      <label className="check"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} /> Mostrar só o que mudou</label></div>
      : <p className="cap">Ainda não mudou nada nesta build. Depois de trocar um item, uma gema ou uma passiva, a coluna “Antes” mostra como era e a coluna “Diferença” mostra o que mudou.</p>}
    {!groups.length && <p className="cap" role="status">Nenhum número mudou com a última alteração.</p>}
    <div className="numbers-grid">{groups.map(g => <table key={g.group}>
      <thead><tr><th scope="col">{g.title}</th>{was && <th scope="col">Antes</th>}<th scope="col">Agora</th>{was && <th scope="col">Diferença</th>}</tr></thead>
      <tbody>{g.rows.map(n => <tr key={n.id} className={differs(n) ? 'changed' : undefined}>
        <th scope="row" title={n.label}>{rowName(n)}</th>
        {was && <td>{old.get(n.id)?.text ?? 'não há'}</td>}<td>{now.get(n.id)?.text ?? 'não há'}</td>
        {was && <Cell now={now.get(n.id)} was={old.get(n.id)} lowerIsBetter={n.lowerIsBetter} />}</tr>)}</tbody></table>)}</div>
  </section>;
}
