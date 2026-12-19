// Pieces shared by the list, the detail and the picker of gems.
import { useEffect, useState } from 'react';
import { readGems, type GemBook, type GemRef } from '../common/catalog';
import { formatNumber } from '../common/numbers';
import { Num } from '../common/widgets';
import { Changed } from '../summary/Summary';
import type { PreviewRow } from './gem';

// Without the catalogue the gems still work, only without artwork and description.
const plain: GemBook = gem => ({ key: null, kind: gem.support ? 'support' : 'active', tags: [], icon: null, art: null });
let ready: GemBook | null = null;
export function useGems(): GemBook | null {
  const [book, setBook] = useState<GemBook | null>(() => ready);
  useEffect(() => {
    if (ready) return;
    let on = true;
    readGems().then(b => { ready = b; if (on) setBook(() => b); }, () => { if (on) setBook(() => plain); });
    return () => { on = false; };
  }, []);
  return book;
}

// Without artwork, or when it fails, a simple drawing of the same size takes its place.
export function GemPic({ of, book, big }: { of: GemRef; book: GemBook | null; big?: boolean }) {
  const info = book?.(of), src = big ? info?.art : info?.icon, [failed, setFailed] = useState<string>();
  if (src && src !== failed) return <img src={src} alt="" loading="lazy" className={big ? 'big' : undefined} onError={() => setFailed(src)} />;
  return <span className={big ? 'noart big' : 'noart'} aria-hidden="true">{info && (info.kind === 'support' ? '◆' : '✦')}</span>;
}

interface Level { lines: string[]; sets: [string, string[]][]; cost?: string; time?: number; spirit?: number; quality: string[] }
type Levels = Record<string, Level>;
const effects = new Map<string, Promise<Levels>>();
function readEffect(key: string) {
  let reading = effects.get(key);
  if (!reading) {
    reading = fetch(`${import.meta.env.BASE_URL}gemas/${key}.json`).then(r => { if (!r.ok) throw new Error('sem efeito'); return r.json() as Promise<Levels>; });
    reading.catch(() => effects.delete(key));
    effects.set(key, reading);
  }
  return reading;
}
const Lines = ({ of }: { of: string[] }) => <ul lang="en">{of.map((t, i) => <li key={i}><Num>{t}</Num></li>)}</ul>;
// What the gem does at its level, in the words of the game, without the bonuses of the build.
export function GemEffect({ gemKey, level, title }: { gemKey?: string | null; level: number; title: string }) {
  const [found, setFound] = useState<{ key: string; levels: Levels }>();
  useEffect(() => {
    if (!gemKey) return;
    let on = true;
    readEffect(gemKey).then(levels => { if (on) setFound({ key: gemKey, levels }); }, () => {});
    return () => { on = false; };
  }, [gemKey]);
  const fx = found && found.key === gemKey ? found.levels[level] : undefined;
  if (!fx) return null;
  const facts = [['Custo', fx.cost], ['Tempo de uso', fx.time && formatNumber(fx.time, 2).replace(/0$/, '') + ' s'], ['Reserva', fx.spirit && fx.spirit + ' Spirit']].filter(f => f[1]);
  if (!facts.length && !fx.lines.length && !fx.sets.length && !fx.quality.length) return null;
  return <section className="gem-fx"><h4>{title}</h4>
    {!!facts.length && <p className="cap">{facts.map(([k, v], i) => <span key={k}>{i > 0 && ' · '}{k} <b>{v}</b></span>)}</p>}
    {!!fx.lines.length && <Lines of={fx.lines} />}
    {fx.sets.map(([t, l], i) => <div key={i}><p className="cap" lang="en">{t}</p><Lines of={l} /></div>)}
    {!!fx.quality.length && <div><p className="cap">Pela qualidade, de 0 a 20%</p><Lines of={fx.quality} /></div>}</section>;
}

export const PreviewList = ({ rows }: { rows: PreviewRow[] }) => <dl className="gem-rows">{rows.map(([label, a, b], i) => <div key={label + i} style={{ display: 'contents' }}><dt>{label}</dt>
  <dd><span>{a?.text ?? 'não há'} → <b>{b?.text ?? 'não há'}</b></span><Changed now={b} was={a} /></dd></div>)}</dl>;
