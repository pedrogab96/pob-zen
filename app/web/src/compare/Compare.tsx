// "Comparar": the open build against a second one that is only read. The engine calculated both, so every number is the engine's.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BuildState, Gem, Slot } from '../bridge/types';
import { actions } from '../builds/store';
import { Btn, Art, Text, say } from '../common/widgets';
import { gemImage } from '../common/catalog';
import { useNames, type Names } from '../common/names';
import { difference, verdict } from '../common/numbers';
import { joinNumbers, pairSkills, rowName, skillKey, treeDifference } from '../common/tables';
import { ENEMIES } from '../common/texts';
import { TreeMap } from '../tree/TreeMap';
import { draw, fit, frameOn, loadMap, useMapSignal, zoom } from '../tree/drawing';
import { nameOf } from '../tree/passive';
import { syncOpened } from '../tree/engine';
import { findSlot, placeName, rarityClass, titles } from '../equipment/items';

const foe = (b: BuildState) => ENEMIES[b.enemy.typeId] ?? b.enemy.type ?? 'inimigo não definido';
const what = (b: BuildState) => `${b.skill?.minion ? String(b.skill.minion) : b.skill?.name ?? 'sem skill principal'} contra ${foe(b)}, nível ${b.enemy.level}`;

function Dif({ other, mine, lowerIsBetter }: { other?: Parameters<typeof difference>[0]; mine?: Parameters<typeof difference>[0]; lowerIsBetter?: boolean }) {
  if (!other || !mine) return <td className="dif">{mine ? 'só nesta' : 'só na outra'}</td>;
  const d = difference(other, mine);
  if (!d) return <td className="dif" />;
  const v = verdict(d, lowerIsBetter ?? other.lowerIsBetter);
  return <td className={`dif ${d.className}`}>{v.text}{v.word && <small> {v.word}</small>}</td>;
}

function Headline({ mine, other }: { mine: BuildState; other: BuildState }) {
  const find = (b: BuildState, id: string) => b.numbers.find(n => n.id === id);
  const rows = [['Dano', mine.skill, other.skill], ['Full DPS', find(mine, 'FullDPS'), find(other, 'FullDPS')], ['EHP', find(mine, 'TotalEHP'), find(other, 'TotalEHP')]] as const;
  return <table className="cmp-head"><caption className="sr">Resumo da diferença</caption>
    <thead><tr><th scope="col">Resumo</th><th scope="col">Esta</th><th scope="col">Outra</th><th scope="col">Diferença</th></tr></thead>
    <tbody>{rows.filter(([, a, b]) => a || b).map(([label, a, b]) => <tr key={label}><th scope="row">{label}</th><td>{a?.text ?? 'não há'}</td><td>{b?.text ?? 'não há'}</td><Dif other={b} mine={a} /></tr>)}</tbody></table>;
}

function Skills({ mine, other, names }: { mine: BuildState; other: BuildState; names: Names }) {
  const rows = pairSkills(mine.skillGroups, other.skillGroups);
  const box = (g: BuildState['skillGroups'][number] | null, against: BuildState['skillGroups'][number] | null, side: string) => {
    if (!g) return <article className="cmp-group empty"><p className="cap">Esta skill não existe {side}.</p></article>;
    const only = !against, shown = [...g.gems.filter(x => !x.support), ...g.gems.filter(x => x.support)];
    const label = g.label || skillKey(g) || 'Grupo de gemas';
    return <article className={`cmp-group${g.enabled ? '' : ' off'}${only ? ' only' : ''}`}>
      <h4>{names.gem(label).text === label ? label : <Text of={names.gem(label)} />}{g.main && <small className="badge">Em cálculo</small>}{only && <small className="badge">só {side === 'nesta build' ? 'nesta' : 'na outra'}</small>}</h4>
      <ul>{shown.map((x: Gem) => {
        const diff = !!against && !against.gems.some(y => y.name === x.name), n = names.gem(x.name);
        return <li key={x.index} className={`${x.support ? 'support' : ''}${diff ? ' diff' : ''}`}>
          <Art load={gemImage} of={x.name} /><span><Text of={n} />{diff && <small className="badge">só {side === 'nesta build' ? 'nesta' : 'na outra'}</small>}<small className="cap">{x.enabled ? `Nível ${x.level}` : 'Desativada'}</small></span></li>;
      })}</ul></article>;
  };
  return <section aria-labelledby="cSkills"><h3 id="cSkills">Habilidades</h3>
    <p className="cap">Skills com a mesma gema de ativa ficam na mesma linha. Gemas de suporte que só um lado tem ficam com borda tracejada e a etiqueta “só nesta” ou “só na outra”.</p>
    {rows.length ? <div className="cmp-skills"><div className="cmp-skill-head" aria-hidden="true"><b>Desta build</b><b>Da outra</b></div>
      {rows.map(([a, b], i) => <div className="cmp-skill-row" key={i}>{box(a, b, 'nesta build')}{box(b, a, 'na outra')}</div>)}</div>
      : <p className="cap">Nenhuma das duas builds tem skills.</p>}</section>;
}

function Gear({ mine, other, names }: { mine: BuildState; other: BuildState; names: Names }) {
  const slots = [...new Set([...mine.items, ...other.items].map(x => x.slot))];
  const cell = (s: Slot | undefined) => {
    const it = s?.item;
    if (!it) return <td className="empty">vazio</td>;
    const t = titles(it, names);
    return <td><b style={{ color: `var(--rarity-${rarityClass(it.rarity)})` }}><Text of={t.title} /></b>{t.base && <small className="cap"><Text of={t.base} /></small>}
      {!!it.sockets?.length && <small className="cap">Encaixes: {it.sockets.map(x => x.name || 'vazio').join(', ')}</small>}</td>;
  };
  const same = (a?: Slot, b?: Slot) => a?.item?.name === b?.item?.name && (a?.item?.sockets ?? []).map(x => x.name).join() === (b?.item?.sockets ?? []).map(x => x.name).join();
  return <section aria-labelledby="cGear"><h3 id="cGear">Equipamento</h3>
    <table className="cmp-gear"><thead><tr><th scope="col">Lugar</th><th scope="col">Esta</th><th scope="col">Outra</th><th scope="col">Igual?</th></tr></thead>
      <tbody>{slots.map(slot => { const a = findSlot(mine, slot), b = findSlot(other, slot), ref = a ?? b!;
        return <tr key={slot} className={same(a, b) ? undefined : 'changed'}><th scope="row">{placeName(ref)}</th>{cell(a)}{cell(b)}<td className="dif">{same(a, b) ? 'sim' : 'diferente'}</td></tr>; })}</tbody></table></section>;
}

function Numbers({ mine, other }: { mine: BuildState; other: BuildState }) {
  const a = new Map(mine.numbers.map(n => [n.id, n])), b = new Map(other.numbers.map(n => [n.id, n]));
  return <section aria-labelledby="cNums"><h3 id="cNums">Números</h3><p className="cap">A diferença mostra a outra build em relação a esta.</p>
    <div className="numbers-grid">{joinNumbers(mine.numbers, other.numbers).map(g => <table key={g.group}>
      <thead><tr><th scope="col">{g.title}</th><th scope="col">Esta</th><th scope="col">Outra</th><th scope="col">Diferença</th></tr></thead>
      <tbody>{g.rows.map(n => <tr key={n.id}><th scope="row" title={n.label}>{rowName(n)}</th><td>{a.get(n.id)?.text ?? 'não há'}</td><td>{b.get(n.id)?.text ?? 'não há'}</td><Dif other={b.get(n.id)} mine={a.get(n.id)} lowerIsBetter={n.lowerIsBetter} /></tr>)}</tbody></table>)}</div></section>;
}

const remarkable = (ids: Set<number>) => [...ids].map(id => TreeModel.state.byId.get(id)).filter((n): n is MapNode => !!n && (n.type === 'Notable' || n.type === 'Keystone'));

function Tree({ mine, other, opened }: { mine: BuildState; other: BuildState; opened: number }) {
  const diff = useMemo(() => treeDifference(mine.xml, other.xml), [mine.xml, other.xml]);
  const [ready, setReady] = useState<'wait' | 'ok' | 'fail'>('wait'), [problem, setProblem] = useState('');
  useMapSignal();
  const framed = useRef(false);
  const same = !('versions' in diff), loaded = ready === 'ok', drawn = loaded && TreeModel.state.loaded;
  useEffect(() => { if (!same) return; let on = true; loadMap().then(() => { if (on) setReady('ok'); }, () => { if (on) setReady('fail'); }); return () => { on = false; }; }, [same]);
  useEffect(() => {
    if (!loaded) return;
    syncOpened(opened, mine.xml).then(() => { if (!TreeModel.state.currentAscend) draw(); }, e => { if (e instanceof Error && e.message) setProblem('Não consegui atualizar o mapa. ' + e.message); });
  }, [loaded, mine.xml, opened]);
  // The colours follow the passives of the build now: a click in the Tree screen shows up here at once.
  useEffect(() => {
    if (!drawn || !same) return;
    const T = TreeModel.state, mineOnly = { has: (id: number) => !!T.byId.get(id)?.allocated && !diff.otherAll.has(id) }, otherOnly = { has: (id: number) => !T.byId.get(id)?.allocated && diff.otherAll.has(id) };
    T.compare = { otherAll: diff.otherAll, mine: mineOnly, other: otherOnly };
    TreeCanvas.rebuild(); draw();
    // The first time, the map opens on what differs.
    if (!framed.current) { framed.current = true; const nodes = [...diff.mine, ...diff.other].map(id => T.byId.get(id)).filter((n): n is MapNode => !!n && !n.ascendancy); if (nodes.length) requestAnimationFrame(() => frameOn(nodes, 0.85)); }
    return () => { T.compare = null; T.selected = null; T.hovered = null; TreeCanvas.rebuild(); };
  }, [drawn, same, diff, mine.xml]);
  if ('versions' in diff) return <section aria-labelledby="cTree"><h3 id="cTree">Árvore de passivas</h3>
    <p>As árvores são de versões diferentes do jogo (esta: {diff.versions[0] ?? '?'}, outra: {diff.versions[1] ?? '?'}). O número de cada passiva muda de uma versão para a outra, por isso não dá para ver a diferença na árvore. Skills, equipamento e números valem normalmente.</p></section>;
  const names = (ids: Set<number>) => remarkable(ids).map(n => nameOf(n)).sort();
  const note = (n: MapNode) => { const mineOn = !!n.allocated, otherOn = diff.otherAll.has(n.id); return mineOn && otherOn ? 'Nas duas builds' : mineOn ? 'Só nesta build' : otherOn ? 'Só na outra build' : 'Em nenhuma das duas'; };
  const column = (label: string, cls: string, ids: Set<number>) => <div><p><strong className={cls}>{label}</strong> {ids.size} passivas</p>
    {drawn && <p className="cap" lang="en">{names(ids).join(', ') || 'Nenhuma notable ou keystone.'}</p>}</div>;
  return <section aria-labelledby="cTree"><h3 id="cTree">Árvore de passivas</h3>
    <p>{diff.both} passivas em comum. Os caminhos seguem o que está marcado na aba Árvore: se você mudar lá, muda aqui.</p>
    <p className="tree-legend cap"><span className="legend-mine">Laranja: só nesta build</span> · <span className="legend-other">Roxo: só na outra</span></p>
    <div className="cmp-tree-cols">{column('Só nesta build', 'legend-mine', diff.mine)}{column('Só na outra', 'legend-other', diff.other)}</div>
    {ready === 'fail' && <div className="notice bad" role="alert"><p>Não consegui carregar o desenho da árvore. As listas acima continuam valendo.</p></div>}
    {problem && <div className="notice bad" role="alert"><p>{problem}</p></div>}
    <div className="cmp-map"><TreeMap loaded={loaded} drawn={drawn} xml={mine.xml} mode={0} waiting={false} note={note}
      onChoose={n => { TreeModel.state.selected = n; draw(); if (n) say(`${nameOf(n)}, ${note(n).toLowerCase()}`); }} onToggle={() => {}} /></div>
    <div className="tree-zoom" role="group" aria-label="Zoom da árvore">
      <Btn className="icon-btn" aria-label="Afastar" disabled={!drawn} onClick={() => zoom(1 / 1.25)}>−</Btn>
      <Btn className="icon-btn" aria-label="Aproximar" disabled={!drawn} onClick={() => zoom(1.25)}>+</Btn>
      <Btn disabled={!drawn} onClick={() => frameOn([...diff.mine, ...diff.other].map(id => TreeModel.state.byId.get(id)).filter((n): n is MapNode => !!n && !n.ascendancy), 0.85)}>Enquadrar diferenças</Btn>
      <Btn disabled={!drawn} onClick={fit}>Ver tudo</Btn></div>
    <p className="sr" id="mapHelp">Setas movem o mapa. Mais e menos mudam o zoom. Zero mostra tudo. Shift com as setas pula de passiva em passiva e diz de qual build ela é.</p>
    <p className="cap">Passe o mouse sobre uma passiva para ver de qual build ela é. A árvore aqui só é lida: clicar não aloca nada.</p></section>;
}

export function Compare({ build, other, opened, busy }: { build: BuildState; other: BuildState; opened: number; busy: boolean }) {
  const names = useNames();
  return <main id="main" className="solo"><div className="compare" aria-busy={busy}>
    <header className="cmp-top"><h2 className="sub">Comparar builds</h2>
      <p><strong>Esta: </strong>{build.name}. {what(build)}.</p><p><strong>Outra: </strong>{other.name}. {what(other)}.</p>
      <p className="cap">Cada build é calculada com a skill e o inimigo dela, como estão no arquivo. A outra build só é lida: não muda e não é salva.</p>
      <div className="acts"><Btn onClick={actions.stopComparing}>Parar de comparar</Btn><Btn onClick={actions.askCompare} disabled={busy}>Escolher outra build</Btn></div></header>
    <Headline mine={build} other={other} />
    <Skills mine={build} other={other} names={names} />
    <Tree mine={build} other={other} opened={opened} />
    <Gear mine={build} other={other} names={names} />
    <Numbers mine={build} other={other} />
  </div></main>;
}
