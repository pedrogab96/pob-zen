// Search: marks every hit on the map and lists up to 40 that the build can reach. Clicking one takes the map to it and to its path.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Btn } from '../common/widgets';
import { Icon } from './Icon';
import { draw } from './drawing';
import { searchTree, type Found } from './engine';
import { costText, nameOf, plural, typeOf } from './passive';

const memo = { opened: -1, text: '' }; // coming back to the area finds the same search
export function Search({ loaded, opened, xml, mode, chosen, onPick }: { loaded: boolean; opened: number; xml: string; mode: number; chosen: number | null; onPick(id: number): void }) {
  if (memo.opened !== opened) { memo.opened = opened; memo.text = ''; }
  const [text, setText] = useState(memo.text), [found, setFound] = useState<Found | null>(null), [error, setError] = useState(''), [open, setOpen] = useState(true), [go, setGo] = useState(0);
  const delay = useRef(250), box = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  memo.text = text;
  const wanted = text.trim();

  useEffect(() => {
    if (!loaded) return;
    if (!wanted) { TreeModel.state.searchIds = null; draw(); setFound(null); setError(''); return; }
    let on = true;
    const timer = setTimeout(() => searchTree(wanted).then(f => {
      if (!on) return;
      setFound(f); setError(''); TreeModel.state.searchIds = new Set(f.ids); draw();
    }, e => {
      if (!on) return;
      setFound(null); setError(e instanceof Error ? e.message : String(e)); TreeModel.state.searchIds = null; draw();
    }), delay.current);
    delay.current = 250;
    return () => { on = false; clearTimeout(timer); };
  }, [wanted, xml, loaded, go]);

  const hits = () => [...(list.current?.querySelectorAll<HTMLElement>('.tree-hit') ?? [])];
  const typing = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { delay.current = 0; setGo(n => n + 1); }
    else if (e.key === 'ArrowDown' && hits()[0]) { e.preventDefault(); hits()[0]!.focus(); }
    else if (e.key === 'Escape' && text) { e.preventDefault(); e.stopPropagation(); setText(''); }
  };
  const inList = (e: KeyboardEvent) => {
    const l = hits(), i = l.indexOf(document.activeElement as HTMLElement), n = ({ ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: l.length - 1 } as Record<string, number>)[e.key];
    if (i < 0 || n === undefined) return;
    e.preventDefault();
    if (n < 0) box.current?.focus(); else l[Math.min(n, l.length - 1)]!.focus();
  };

  const current = found && found.text === wanted ? found : null, by = loaded ? TreeModel.state.byId : new Map<number, MapNode>();
  const rows = current ? current.list.map(x => [x, by.get(x.id)] as const).filter((p): p is [typeof p[0], MapNode] => !!p[1]) : [];
  let body: React.ReactNode = null;
  if (error) body = <div className="notice bad" role="alert"><p>A busca falhou. {error}</p><Btn onClick={() => setGo(n => n + 1)}>Tentar de novo</Btn></div>;
  else if (wanted && !current) body = <p className="cap" role="status">Procurando…</p>;
  else if (current && !current.ids.length) body = <p className="cap" role="status">Nada com “{current.text}”. Confira se o texto está em inglês, como no jogo.</p>;
  else if (current) {
    const n = current.ids.length;
    body = <><div className="tree-count"><p className="cap" role="status">{plural(n, 'encontrada')} no mapa{!rows.length ? '. Nenhuma ao alcance da build' : rows.length < n ? `, ${rows.length} na lista` : ''}</p>
      {rows.length > 0 && <Btn kind="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Esconder lista' : 'Mostrar lista'}</Btn>}</div>
      {open && rows.length > 0 && <div className="tree-list" role="group" aria-label="Passivas encontradas" ref={list} onKeyDown={inList}>
        {rows.map(([x, node]) => <button type="button" className="tree-hit" key={x.id} data-id={x.id} aria-pressed={chosen === x.id} onClick={() => onPick(x.id)}>
          <Icon n={node} size={28} />
          <span><span className="tree-name" lang="en">{nameOf(node)}</span><span className="cap" lang="en">{x.lines.map(l => l.text).join(' · ') || typeOf(node)}</span></span>
          <span className={`cap${node.allocated ? ' in' : ''}`}>{node.allocated ? '✓ na build' : mode ? null : costText(x.cost)}</span></button>)}</div>}</>;
  }
  return <section id="search" className="tree-find" role="search" aria-label="Procurar na árvore">
    <div className="field"><label htmlFor="q">Procurar na árvore</label>
      <div className="q"><input id="q" ref={box} className="input" type="search" autoComplete="off" spellCheck={false} placeholder="Nome ou efeito, em inglês. Ex.: life" value={text} onChange={e => setText(e.target.value)} onKeyDown={typing} />
        {text && <Btn onClick={() => { setText(''); box.current?.focus(); }}>Limpar</Btn>}</div></div>
    {body}</section>;
}
