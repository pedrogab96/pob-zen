// Small visual pieces shared by every screen. They receive data and report actions; none of them knows the engine.
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import type { Said } from './nomes';

export function Btn({ kind = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: string; ref?: React.Ref<HTMLButtonElement> }) {
  return <button type="button" {...rest} className={`btn ${kind} ${rest.className ?? ''}`.trim()} />;
}

// Numbers never break in the middle of a line.
export function Num({ children }: { children: string | number }) {
  return <>{String(children).split(/([+−-]?\d+(?:[.,]\d+)*%?)/).map((x, k) => (k % 2 ? <span className="n" key={k}>{x}</span> : x))}</>;
}
export const Text = ({ of, num }: { of: Said; num?: boolean }) => <span lang={of.en ? 'en' : undefined}>{num ? <Num>{of.text}</Num> : of.text}</span>;

export const Scale = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M8 2v12M4 14h8M2 4h12M4 4l-2 5h4zM12 4l-2 5h4z" /></svg>;

// Artwork that arrives later; without it, an empty space of the same size.
export function Art({ load, of, className, fallback }: { load: (key: string) => Promise<string | null>; of: string; className?: string; fallback?: ReactNode }) {
  const [found, setFound] = useState<{ of: string; path: string | null }>();
  useEffect(() => {
    let on = true;
    load(of).catch(() => null).then(path => { if (on) setFound({ of, path }); });
    return () => { on = false; };
  }, [load, of]);
  const path = found?.of === of ? found.path : undefined;
  if (path) return <img src={path} alt="" className={className} />;
  return <>{path === null && fallback ? fallback : <span className={className} aria-hidden="true" />}</>;
}

export function useMedia(query: string) {
  const [match, setMatch] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query), change = () => setMatch(media.matches);
    media.addEventListener('change', change); change();
    return () => media.removeEventListener('change', change);
  }, [query]);
  return match;
}

export function Menu({ label, items, disabled, onOpen }: { label: string; disabled?: boolean; onOpen?(open: boolean): void; items: { label: string; run(): void; disabled?: boolean }[] }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), id = useId();
  const buttons = () => [...(box.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not(:disabled)') ?? [])];
  const close = (focus: boolean) => { setOpen(false); if (focus) button.current?.focus(); };
  useEffect(() => onOpen?.(open), [open, onOpen]);
  useEffect(() => {
    if (!open) return;
    buttons()[0]?.focus();
    const outside = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, [open]);
  const keys = (e: KeyboardEvent) => {
    const list = buttons(), i = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = ({ ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 } as Record<string, number>)[e.key];
    if (next !== undefined) { e.preventDefault(); list[(next + list.length) % list.length]?.focus(); }
    else if (e.key === 'Escape') { e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close(false);
  };
  return <div className="more" ref={box}>
    <button ref={button} type="button" className="btn" aria-haspopup="menu" aria-expanded={open} aria-controls={id} disabled={disabled} onClick={() => setOpen(!open)}>{label} ▾</button>
    <div className="menu" id={id} role="menu" hidden={!open} onKeyDown={keys}>
      {items.map(x => <button key={x.label} className="btn" role="menuitem" type="button" tabIndex={-1} disabled={x.disabled} onClick={() => { close(true); x.run(); }}>{x.label}</button>)}
    </div>
  </div>;
}

export function Tabs({ label, tabs, value, onChange, controls }: { label: string; tabs: { id: string; label: string; count?: number }[]; value: string; onChange(id: string): void; controls: string }) {
  const bar = useRef<HTMLDivElement>(null);
  const select = (i: number) => { onChange(tabs[i]!.id); (bar.current?.children[i] as HTMLElement | undefined)?.focus(); };
  const keys = (e: KeyboardEvent) => {
    const i = tabs.findIndex(t => t.id === value);
    const next = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[e.key];
    if (next === undefined) return;
    e.preventDefault(); select((next + tabs.length) % tabs.length);
  };
  return <div className="tabs" role="tablist" aria-label={label} ref={bar} onKeyDown={keys}>
    {tabs.map((t, i) => <button key={t.id} role="tab" type="button" aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1} aria-controls={controls} onClick={() => select(i)}>
      {t.label}{t.count !== undefined && <> <span className="count">{t.count}</span></>}</button>)}
  </div>;
}

// One polite voice for the whole app.
const listeners = new Set<(text: string) => void>();
export const say = (text: string) => listeners.forEach(fn => fn(text));
export function Live() {
  const [text, setText] = useState('');
  useEffect(() => {
    const hear = (t: string) => { setText(''); setTimeout(() => setText(t), 30); };
    listeners.add(hear);
    return () => { listeners.delete(hear); };
  }, []);
  return <p className="sr" role="status">{text}</p>;
}
