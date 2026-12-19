// The card of the chosen passive, at the right: cost, effect, what happens to the build if it is allocated or removed, and the path.
import { useEffect, useState } from 'react';
import type { BuildState, Comparison } from '../bridge/types';
import { useNames } from '../common/names';
import { Btn } from '../common/widgets';
import { Panel } from '../common/panel';
import { PreviewList } from '../gems/parts';
import { frameOn, isStart, useMapSignal } from './drawing';
import { knownInfo, previewOf } from './engine';
import { Icon } from './Icon';
import { costOf, costText, freeText, impact, nameOf, plural, points, read, typeOf, where, type Read, type Side } from './passive';

const HELP: [string, string][] = [['Clique', 'numa passiva do mapa para alocar com o caminho, ou para remover.'], ['Passe o mouse', 'para ver o efeito antes.'],
  ['Botão direito', 'abre a ficha aqui, sem mudar a build.'], ['Arraste', 'para mover o mapa. A roda do mouse aproxima e afasta.']];

const Lines = ({ of, plain }: { of: Read['fx']; plain?: boolean }) => (of.length ? <ul className={`tree-fx${plain ? ' plain' : ''}`} lang="en">{of.map(([t, k], i) => <li key={i} className={k ?? undefined}>{t}</li>)}</ul> : null);
const Names = ({ list }: { list: string[] }) => {
  const count = new Map<string, number>();
  list.forEach(x => count.set(x, (count.get(x) ?? 0) + 1));
  return <>{[...count].map(([t, n], k) => <span key={t}>{k > 0 && ', '}<span lang="en">{t}</span>{n > 1 && ` (${n})`}</span>)}</>;
};
export interface Last { id: number; xml: string }

function Impact({ a, b, skill, minion }: { a: Side; b: Side; skill?: string | null; minion?: boolean | null }) {
  const { rows, same } = impact(a, b, skill);
  return <>{rows.length > 0 && <PreviewList rows={rows} />}{same.length > 0 && <p className="cap">Não muda {same.join(' nem ')}.</p>}
    {minion && !a.damage && !b.damage && <p className="cap">O dano de minion só aparece depois de usar.</p>}</>;
}

interface Props {
  build: BuildState; was: BuildState | null; node: MapNode | null; mode: number; waiting: boolean; last: Last | null;
  loaded: boolean; onToggle(n: MapNode): void; onAttribute(n: MapNode): void;
}
export function Details({ build, was, node: n, mode, waiting, last, loaded, onToggle, onAttribute }: Props) {
  useMapSignal();
  const names = useNames(), [sim, setSim] = useState<{ key: string; r?: Comparison; error?: string } | null>(null), [again, setAgain] = useState(0);
  const i = n && loaded ? knownInfo(n.id) : undefined, start = !!n && isStart(n), mine = !!n && !!last && last.id === n.id && last.xml === build.xml && !waiting && !!was;
  const wanted = !!n && !start && !!i && !i.refused && !(!n.allocated && (i.cost == null || i.attributes)) && !mine && !waiting;
  const key = n ? `${build.xml.length}:${build.xml.slice(-48)}|${mode}|${n.id}|${again}` : '';
  useEffect(() => {
    if (!wanted || !n) return;
    let on = true;
    const t = setTimeout(() => previewOf(build.xml, mode, n.id).then(r => { if (on) setSim({ key, r }); }, e => { if (on) setSim({ key, error: e instanceof Error ? e.message : String(e) }); }), 300);
    return () => { on = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, key]);
  useEffect(() => { const body = document.querySelector('#det .body'); if (body) body.scrollTop = 0; }, [n?.id]);

  if (!n) return <Panel focusKey="" pad title="Passiva" onBack={() => {}}><ul className="tree-help">{HELP.map(([a, b]) => <li key={a}><strong>{a}</strong> {b}</li>)}</ul>
    <p className="cap">No teclado: Shift e setas pulam entre as passivas, Enter aloca ou remove, Ctrl+Z desfaz.</p></Panel>;

  const r = i && read(i), by = TreeModel.state.byId, skill = build.skill && names.gem(build.skill.name).text;
  const can = !!i && !i.refused && !start && (n.allocated || i.cost != null);
  const path = n.allocated ? [] : (i?.pathIds ?? []).map(x => by.get(x)).filter((x): x is MapNode => !!x), dep = n.allocated ? (i?.dependIds ?? []).map(x => by.get(x)).filter((x): x is MapNode => !!x) : [];
  const set = n.ascendancy ? build.weaponSets + 1 : mode, [used, max] = build.points?.[set] ?? [0, 0], free = max - used;
  const mySim = sim?.key === key ? sim : null;
  const box = waiting ? <div className="tree-sim"><p className="cap" role="status">Calculando…</p></div>
    : mine ? <div className="tree-sim"><h4>O que mudou na build</h4><Impact a={{ damage: was!.skill, numbers: was!.numbers }} b={{ damage: build.skill, numbers: build.numbers }} skill={skill} /></div>
    : !wanted ? null
    : <div className="tree-sim"><h4>{n.allocated ? 'Se remover' : 'Se alocar'}</h4>
      {!mySim ? <p className="cap" role="status">Calculando…</p>
        : mySim.error ? <><p className="warn">Não consegui calcular. {mySim.error}</p><Btn onClick={() => { setSim(null); setAgain(x => x + 1); }}>Tentar de novo</Btn></>
        : <Impact a={{ damage: mySim.r!.damage?.before, numbers: mySim.r!.before }} b={{ damage: mySim.r!.damage?.after, numbers: mySim.r!.after }} skill={skill} minion={mySim.r!.minion} />}</div>;

  return <Panel focusKey="" pad onBack={() => {}} title={<span lang="en">{nameOf(n)}</span>} base={n.ascendancy ? <>Ascendência <span lang="en">{n.ascendancy}</span></> : typeOf(n)}
    footer={start ? undefined : <><Btn data-f="see" onClick={() => frameOn([n, ...path], 0.6, 0.12)}>Ver no mapa</Btn>
      {can && n.allocated && i!.attributes && <Btn data-f="attr" aria-haspopup="dialog" disabled={waiting} onClick={() => onAttribute(n)}>Trocar atributo</Btn>}
      {can && <Btn kind="primary" data-f="go" aria-haspopup={!n.allocated && i!.attributes ? 'dialog' : undefined} disabled={waiting} onClick={() => onToggle(n)}>
        {n.allocated ? (dep.length ? `Remover ${dep.length + 1}` : 'Remover') : i!.attributes ? 'Escolher atributo' : `Alocar (${points(i!.cost!)})`}</Btn>}</>}>
    <div className="tree-top"><Icon n={n} size={52} />
      <div><p className={n.allocated ? 'better' : undefined}>{n.allocated ? '✓ ' + where(n) : start ? 'Não usa pontos' : costText(costOf(n, i, mode))}</p>
        {can && !n.allocated && <p className={`cap${i!.cost! > free ? ' warn' : ''}`}>{i!.cost! > free && free > 0 ? 'Só ' : ''}{free > 0 ? freeText(used, max) : 'Nenhum ponto livre'}</p>}</div></div>
    {start ? <p className="cap">É o ponto de partida e não pode ser removido.</p> : !i ? <p className="cap" role="status">{waiting ? null : 'Lendo os detalhes…'}</p> : <>
      <Lines of={r!.fx} />
      {i.refused ? <p className="notice info">{i.refused}</p> : !n.allocated && i.cost == null ? <p className="notice info">{n.ascendancy && n.ascendancy !== TreeModel.state.currentAscend ? 'Pertence a outra ascendência.' : 'Não há caminho até ela a partir da sua build.'}</p> : null}</>}
    {box}
    {path.length > 0 && <p className="cap">Aloca também {path.length === 1 ? 'a passiva' : `as ${path.length} passivas`} do caminho: <Names list={path.map(nameOf)} />.</p>}
    {dep.length > 0 && <p className="cap">Ao remover, {dep.length === 1 ? 'sai junto' : `saem junto ${dep.length}`}: <Names list={dep.map(nameOf)} />.</p>}
    {r && r.extra.length > 0 && <p className="cap">{r.extra.join(' · ')}.</p>}
    {r && r.gain.length > 0 && <details className="tree-more"><summary>{n.allocated ? 'Ao remover' : 'Ao alocar'}: {plural(r.gain.length, 'número muda', 'números mudam')}</summary><Lines of={r.gain} plain /></details>}</Panel>;
}

