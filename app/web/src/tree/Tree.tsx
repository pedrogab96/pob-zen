// The Tree screen: points and weapon sets, the map, search, and the card of the chosen passive. The map is the app's own drawing.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BuildState } from '../bridge/types';
import { actions, getStore, notice } from '../builds/store';
import { Btn, say } from '../common/widgets';
import { Lateral, changeText, isNarrow, useFrame } from '../common/panel';
import { Attribute } from './Attribute';
import { Search } from './Search';
import { Details, type Last } from './Details';
import { TreeMap } from './TreeMap';
import { bump, fit, frameOn, isStart, loadMap, NO_VIDEO_TEXT, noVideo, useMapSignal, zoom } from './drawing';
import { dropMarks, forgetTree, holdMarks, infoOf, knownInfo, paint, syncOpened, syncTree } from './engine';
import { freeText, nameOf, overflow } from './passive';

const memo = { opened: -1, mode: 0, chosen: null as number | null, fresh: true };
const KEY: [string, string, string?][] = [['free', 'livre'], ['on', 'na build'], ['w1', 'armas 1', '1'], ['w2', 'armas 2', '2'], ['w3', 'armas 3', '3'], ['found', 'encontrada'], ['path', 'caminho'], ['lost', 'sai junto']];
type Ask = { n: MapNode; attribute?: string } | null;

export function Tree({ build, was, busy, opened }: { build: BuildState; was: BuildState | null; busy: boolean; opened: number }) {
  if (memo.opened !== opened) { Object.assign(memo, { opened, mode: 0, chosen: null, fresh: true }); forgetTree(); }
  const frame = useFrame(), [ready, setReady] = useState<'wait' | 'ok' | 'fail'>('wait'), [mode, setModeState] = useState(memo.mode), [chosen, setChosen] = useState<number | null>(memo.chosen);
  const [waiting, setWaiting] = useState(0), [problem, setProblem] = useState(''), [ask, setAsk] = useState<Ask>(null), [last, setLast] = useState<Last | null>(null);
  const line = useRef<Promise<void>>(Promise.resolve()), now = useRef({ build, mode, waiting });
  now.current = { build, mode, waiting };
  useMapSignal();
  const loaded = ready === 'ok', drawn = loaded && TreeModel.state.loaded, T = () => TreeModel.state;
  const sets = build.weaponSets, pts = build.points ?? [];

  useEffect(() => { let on = true; loadMap().then(() => { if (on) setReady(noVideo ? 'fail' : 'ok'); }, () => { if (on) setReady('fail'); }); return () => { on = false; }; }, []);
  // The map follows the build: the first time the whole tree comes, then only the passives that changed.
  useEffect(() => {
    if (!loaded) return;
    const first = memo.fresh;
    memo.fresh = false;
    syncOpened(opened, build.xml).then(() => { if (first) fit(); }).catch(e => { if (e instanceof Error && e.message) setProblem('Não consegui atualizar o mapa. ' + e.message); });
  }, [loaded, build.xml]);
  useEffect(() => { if (loaded) { T().mode = mode; paint(); } }, [loaded, mode]);
  useEffect(() => {
    if (!drawn) return;
    const n = memo.chosen == null ? null : T().byId.get(memo.chosen) ?? null;
    if (n && T().selected?.id !== n.id) { T().selected = n; paint(); }
  }, [drawn]);

  const choose = useCallback((n: MapNode | null, o: { ring?: boolean; quiet?: boolean } = {}) => {
    const t = T();
    t.selected = n; t.picked = o.ring && n ? n.id : null;
    memo.chosen = n?.id ?? null; setChosen(memo.chosen);
    paint();
    if (!n || isStart(n)) return;
    const { build: b, mode: m } = now.current;
    infoOf(b.xml, m, n.id).then(() => { if (T().selected?.id === n.id) { paint(); bump(); } }, e => { if (T().selected?.id === n.id && e instanceof Error && e.message) setProblem(e.message); });
  }, []);

  // The passive lights up at once; the numbers arrive later. If the engine refuses or fails, the build stays as it was.
  const run = (label: string, command: 'passive_allocate' | 'passive_remove' | 'passive_attribute', data: { id: number; mode?: number; attribute?: string }, ids: number[], on: boolean) => {
    const marks = TreeModel.mark(ids.map(id => ({ id, allocated: on, weaponSet: on && mode ? mode : undefined })));
    TreeCanvas.rebuild();
    setProblem(''); setWaiting(w => w + 1);
    line.current = line.current.then(async () => {
      let ok = false;
      try {
        const err = await actions.change(label, command, data as never);
        if (err) { notice(''); dropMarks(marks); if (err.trim()) setProblem(`Não consegui aplicar “${label}”. ${err}`); }
        else {
          ok = true; holdMarks(marks);
          const xml = getStore().current!.xml;
          setLast({ id: data.id, xml });
          try { await syncTree(xml); } catch (e) { dropMarks(marks); setProblem('A build mudou, mas não consegui atualizar o mapa. ' + (e instanceof Error ? e.message : '')); }
        }
      } finally { setWaiting(w => w - 1); }
      if (ok) say(changeText(label));
    });
  };
  const inSet = () => (mode ? ` nas armas ${mode}` : '');
  const allocate = (n: MapNode, i: { pathIds: number[] }, attribute?: string) =>
    run(`${nameOf(n)} alocada${inSet()}${attribute ? ' com ' + attribute : ''}`, 'passive_allocate', { id: n.id, mode, ...(attribute && { attribute }) }, [n.id, ...i.pathIds], true);
  // A click does what the click of the original tree does: allocates with the path, or removes.
  const toggle = useCallback(async (n: MapNode) => {
    if (!n || isStart(n)) return;
    const { build: b, mode: m } = now.current;
    let i;
    try { i = await infoOf(b.xml, m, n.id); } catch (e) { if (e instanceof Error && e.message) setProblem(e.message); return; }
    const node = T().byId.get(n.id);
    if (!node || T().selected?.id !== node.id) return;
    if (i.refused || (!node.allocated && i.cost == null)) return bump();
    if (node.allocated) return run(`${nameOf(node)} removida${i.dependIds.length ? `, com mais ${i.dependIds.length}` : ''}`, 'passive_remove', { id: node.id, mode: m }, [node.id, ...i.dependIds], false);
    if (i.attributes) { setAsk({ n: node }); return; }
    allocate(node, i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  const toggleNow = useCallback((n: MapNode) => void toggleRef.current(n), []);

  const setMode = (m: number) => {
    if (m === mode) return;
    memo.mode = m; setModeState(m); T().mode = m;
    const n = T().selected;
    if (n) { const keep = n; setTimeout(() => choose(keep), 0); }
    say(m ? `os próximos pontos entram nas armas ${m}` : 'os próximos pontos entram nos normais');
  };
  // From the list: the map goes to the passive and its path.
  const pick = async (id: number) => {
    const n = T().byId.get(id);
    if (!n) return;
    choose(n, { ring: true });
    if (isNarrow()) document.querySelector('.tree-map')?.scrollIntoView({ block: 'start' });
    let i; try { i = await infoOf(build.xml, mode, id); } catch { /* the card says it */ }
    if (T().selected?.id === id) frameOn([n, ...(i?.pathIds ?? []).map(x => T().byId.get(x)).filter((x): x is MapNode => !!x)], 0.6, 0.12);
  };
  useEffect(() => {
    const undo = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName) || document.querySelector('dialog[open]') || now.current.waiting) return;
      e.preventDefault(); setProblem('');
      void actions.undo().then(ok => { if (ok) say('Desfeito.'); });
    };
    addEventListener('keydown', undo);
    return () => removeEventListener('keydown', undo);
  }, []);

  const over = overflow(pts, sets), node = drawn && chosen != null ? T().byId.get(chosen) ?? null : null;
  const hint = (m: number) => freeText(pts[m]?.[0] ?? 0, pts[m]?.[1] ?? 0), count = (m: number) => `${pts[m]?.[0] ?? 0} de ${pts[m]?.[1] ?? 0}`, bad = (m: number) => ((pts[m]?.[0] ?? 0) > (pts[m]?.[1] ?? 0) ? ' over' : '');
  const asked = ask && knownInfo(ask.n.id);
  return <main id="main" className="tree"><Lateral of={frame.summary} build={build} was={was} busy={busy} />
    <Search loaded={loaded} opened={opened} xml={build.xml} mode={mode} chosen={chosen} onPick={id => void pick(id)} />
    <div id="mid" tabIndex={-1} aria-busy={busy || waiting > 0}>
      <div className="tools">{frame.toggle}
        <div className="tree-pts" role="group" aria-labelledby="ptsT"><span className="cap" id="ptsT">Usar pontos</span>
          {Array.from({ length: sets + 1 }, (_, m) => <button type="button" key={m} className={`btn pt${m ? ' s' + m : ''}${bad(m)}`} data-mode={m} aria-pressed={mode === m} title={hint(m)} onClick={() => setMode(m)}>
            <span>{m ? `Armas ${m}` : 'Normais'}</span><b>{count(m)}</b></button>)}
          {pts.length > sets + 1 && <p className={`pt${bad(sets + 1)}`} title={hint(sets + 1)}><span>Ascendência</span><b>{count(sets + 1)}</b></p>}</div>
        {mode > 0 && <p className="cap">Só para o conjunto de armas {mode}. Passivas-chave e espaços de joia usam pontos normais.</p>}</div>
      <div id="tree-notice">
        {ready === 'fail' && <div className="notice bad" role="alert"><p>{noVideo ? NO_VIDEO_TEXT : 'Não consegui carregar o desenho da árvore. A busca e a ficha continuam funcionando.'}</p></div>}
        {problem && <div className="notice bad" role="alert"><p><strong>A build não mudou. </strong>{problem}</p><Btn kind="ghost" onClick={() => { setProblem(''); document.getElementById('treeCanvas')?.focus(); }}>Fechar</Btn></div>}
        {over.length > 0 && <div className="notice bad"><p><strong>Pontos além do limite: </strong>{over.join(', ')}. A conta continua, mas esta árvore não cabe no personagem.</p></div>}</div>
      <TreeMap loaded={loaded} drawn={drawn} xml={build.xml} mode={mode} waiting={waiting > 0} onChoose={choose} onToggle={toggleNow} />
      <div className="tree-bar"><ul className="tree-key cap" aria-label="Legenda">{KEY.map(([c, t, n]) => <li key={c}><i className={c}>{n}</i>{t}</li>)}</ul>
        <div className="tree-zoom" role="group" aria-label="Zoom da árvore">
          <Btn className="icon-btn" aria-label="Afastar" title="Afastar (tecla -)" disabled={!drawn} onClick={() => zoom(1 / 1.25)}>−</Btn>
          <Btn className="icon-btn" aria-label="Aproximar" title="Aproximar (tecla +)" disabled={!drawn} onClick={() => zoom(1.25)}>+</Btn>
          <Btn title="Enquadra as passivas da build" disabled={!drawn} onClick={() => frameOn(T().nodes.filter(n => n.allocated && !n.ascendancy), 0.9)}>Minha build</Btn>
          <Btn title="Ver a árvore inteira (tecla 0)" disabled={!drawn} onClick={fit}>Ver tudo</Btn></div></div>
      <p className="sr" id="mapHelp">Setas movem o mapa. Mais e menos mudam o zoom. Zero mostra tudo. Shift com as setas pula de passiva em passiva. Enter aloca ou remove a escolhida. Esc solta a escolhida.</p></div>
    <Details build={build} was={was} node={node} mode={mode} waiting={waiting > 0} last={last} loaded={loaded} onToggle={toggleNow} onAttribute={n => setAsk({ n })} />
    {ask && asked && <Attribute node={ask.n} info={asked} build={build} mode={mode} onClose={() => setAsk(null)}
      onChoose={a => { const n = ask.n, i = asked; setAsk(null); if (n.allocated) run(`Atributo trocado: ${i.attribute} por ${a}`, 'passive_attribute', { id: n.id, attribute: a }, [], true); else allocate(n, i, a); }} />}
  </main>;
}

