// Window to pick one thing from a long list by typing. Enter picks, Escape closes; the focus goes back to whatever opened it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Btn } from './widgets';

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
interface Props<T> {
  id: string; title: string; hint?: string; listName: string; all: T[]; keyOf(x: T): string; text(x: T): string; option(x: T): ReactNode;
  groups?: string[]; groupOf?(x: T): string; none(search: string): string; onPick(x: T): void; onClose(): void;
}
export function Choice<T>({ id, title, hint, listName, all, keyOf, text, option, groups, groupOf, none, onPick, onClose }: Props<T>) {
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null), [search, setSearch] = useState(''), [at, setAt] = useState(-1);
  const sorted = useMemo(() => (groups && groupOf ? groups.flatMap(g => all.filter(x => groupOf(x) === g)) : all), [all, groups, groupOf]);
  const words = norm(search).split(/\s+/).filter(Boolean), found = sorted.filter(x => { const t = norm(text(x)); return words.every(w => t.includes(w)); });
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null, d = dialog.current!;
    d.showModal(); d.querySelector('input')!.focus();
    list.current!.style.height = list.current!.offsetHeight + 'px'; // the list keeps its height while the search filters
    return () => { if (opener?.isConnected) opener.focus(); };
  }, []);
  useEffect(() => { if (at >= 0) document.getElementById(`${id}o${at}`)?.scrollIntoView({ block: 'nearest' }); else list.current!.scrollTop = 0; }, [at, search, id]);
  const row = (x: T, i: number) => <div key={keyOf(x)} role="option" id={`${id}o${i}`} aria-selected={i === at} onClick={() => onPick(x)}>{option(x)}</div>;
  const body = groups && groupOf ? groups.map(g => {
    const rows = found.map((x, i) => (groupOf(x) === g ? row(x, i) : null)).filter(Boolean);
    return rows.length > 0 && <div className="pick-group" role="group" aria-label={g} key={g}><div className="list-head" aria-hidden="true">{g}</div>{rows}</div>;
  }) : found.map(row);
  return <dialog className="pick" ref={dialog} aria-labelledby={id + 'T'} onCancel={e => { e.preventDefault(); onClose(); }} onMouseDown={e => { if (e.target === dialog.current) onClose(); }}
    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}>
    <div className="pick-in"><header><h2 id={id + 'T'}>{title}</h2><span className="cap">{hint}</span><Btn kind="ghost" className="pick-x" onClick={onClose}>Fechar</Btn></header>
      <input className="input" id={id} role="combobox" autoComplete="off" aria-label="Buscar" aria-expanded="true" aria-controls={id + 'lb'} aria-autocomplete="list" aria-activedescendant={at >= 0 ? `${id}o${at}` : undefined}
        placeholder="Escreva parte do texto" value={search} onChange={e => { setSearch(e.target.value); setAt(e.target.value.trim() ? 0 : -1); }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt(e.key === 'ArrowDown' ? Math.min(at + 1, found.length - 1) : Math.max(at - 1, 0)); }
          else if (e.key === 'Enter') { const x = found[at]; if (x !== undefined) { e.preventDefault(); onPick(x); } }
        }} />
      <div className="listbox" id={id + 'lb'} role="listbox" aria-label={listName} ref={list}>{found.length ? <div className="pick-flow" role="presentation">{body}</div> : <p className="listempty">{none(search.trim())}</p>}</div></div></dialog>;
}
