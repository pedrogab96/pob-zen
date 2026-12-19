// What the screens with three columns share: the summary that opens over the list, the panel at the right and its place on a narrow window.
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { BuildState } from '../bridge/types';
import { getStore } from '../builds/store';
import { Summary } from '../summary/Summary';
import { difference } from './numbers';
import { Btn, useMedia } from './widgets';

const NARROW = '(max-width: 859px)';
export const isNarrow = () => matchMedia(NARROW).matches;

interface PanelProps { title: ReactNode; base?: ReactNode; rarity?: string; pad?: boolean; footer?: ReactNode; children?: ReactNode; onBack(): void; editing?: boolean; focusKey: string }
// The focus goes to the title each time focusKey changes.
export function Panel({ title, base, rarity = '', pad, footer, children, onBack, editing, focusKey }: PanelProps) {
  const head = useRef<HTMLHeadingElement>(null), first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } head.current?.focus(); }, [focusKey]);
  return <aside id="det" className={`details${editing ? ' editing' : ''}`} aria-labelledby="dTitle">
    <Btn kind="ghost" id="back" onClick={onBack}>‹ Voltar</Btn>
    <header className={rarity}><h3 id="dTitle" tabIndex={-1} ref={head}>{title}</h3>{base && <p className={rarity ? undefined : 'cap'}>{base}</p>}</header>
    <div className={`body ${rarity}${pad ? ' pad' : ''}`}>{children}</div>{footer && <footer>{footer}</footer>}</aside>;
}

export function useFrame() {
  const [summaryOpen, setSummaryOpen] = useState(false), narrow = useMedia(NARROW), [detail, setDetail] = useState(false), scroll = useRef(0), summary = useRef<HTMLElement>(null), summaryBtn = useRef<HTMLButtonElement>(null);
  // On a narrow window the panel takes the place of the list; going back returns to the same point.
  const openDetail = useCallback(() => { setDetail(on => { if (!on) scroll.current = scrollY; return true; }); if (isNarrow()) scrollTo(0, 0); }, []);
  const closeDetail = useCallback((focus: () => void) => { setDetail(false); requestAnimationFrame(() => { scrollTo(0, scroll.current); focus(); }); }, []);
  useEffect(() => { document.body.classList.toggle('see-det', detail && narrow); return () => document.body.classList.remove('see-det'); }, [detail, narrow]);
  useEffect(() => {
    document.body.classList.toggle('summary-open', summaryOpen);
    if (!summaryOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setSummaryOpen(false); summaryBtn.current?.focus(); } };
    const out = (e: MouseEvent) => { const t = e.target as Node; if (!summary.current?.contains(t) && !summaryBtn.current?.contains(t)) setSummaryOpen(false); };
    addEventListener('keydown', key); addEventListener('mousedown', out);
    return () => { document.body.classList.remove('summary-open'); removeEventListener('keydown', key); removeEventListener('mousedown', out); };
  }, [summaryOpen]);
  const toggle = <Btn id="summaryBtn" ref={summaryBtn} aria-expanded={summaryOpen} aria-controls="summary-panel" onClick={() => setSummaryOpen(!summaryOpen)}>Resumo da build</Btn>;
  return { summary, toggle, narrow, detail: detail && narrow, openDetail, closeDetail };
}
export const Lateral = ({ of, build, was, busy }: { of: RefObject<HTMLElement | null>; build: BuildState; was: BuildState | null; busy: boolean }) =>
  <aside id="summary-panel" aria-label="Resumo" ref={of}><Summary build={build} was={was} busy={busy} /></aside>;

// What the last change did, in one sentence.
export function changeText(word: string) {
  const now = getStore().current!, old = getStore().previous, ehp = (b: BuildState | null) => b?.numbers.find(n => n.id === 'TotalEHP');
  const d = difference(now.skill, old?.skill), e = difference(ehp(now), ehp(old));
  return `${word}. Dano ${d?.text ?? 'igual'}, EHP ${e?.text ?? 'igual'}.`;
}
