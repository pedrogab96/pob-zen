// Pasting an item: what it would change is shown before anything is equipped.
import { useEffect, useRef, useState } from 'react';
import { engine } from '../bridge/engine';
import type { BuildState, PastePreview } from '../bridge/types';
import { actions } from '../builds/store';
import { english } from '../common/item-pt';
import { useNames } from '../common/names';
import { Btn, Text } from '../common/widgets';
import { Table } from './Comparison';
import { Details } from './Details';
import { findSlot, placeName, rarityClass, titles } from './items';

export interface PasteStart { text: string; prefer: string | null }
export function usePaste({ build, begin, onDone }: { build: BuildState; begin: PasteStart; onDone(slot: string): void }) {
  const names = useNames(), [text, setText] = useState(begin.text), [slot, setSlot] = useState<string | null>(null);
  const [keep, setKeep] = useState(true), [quality20, setQuality20] = useState(true);
  const [found, setFound] = useState<{ reply: PastePreview; text: string; unknown: string[] } | null>(null), [error, setError] = useState(''), [wait, setWait] = useState(false), [going, setGoing] = useState(false);
  const turn = useRef(0), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setText(begin.text); setSlot(null); }, [begin]);
  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => {
    const mine = ++turn.current;
    setError('');
    if (!text.trim()) { setFound(null); setWait(false); return; }
    setWait(true);
    const timer = setTimeout(() => void (async () => {
      try {
        const en = await english(text);
        const reply = await engine.ask('item_preview', { text: en.text, slot, prefer: begin.prefer, keep, quality20 }, { quiet: true });
        if (mine === turn.current) { setFound({ reply, ...en }); setWait(false); }
      } catch (e) { if (mine === turn.current) { setFound(null); setWait(false); setError(e instanceof Error && e.message ? e.message : 'Não consegui ler este item. Tente de novo.'); } }
    })(), 400);
    return () => { clearTimeout(timer); turn.current++; };
  }, [text, slot, keep, quality20, begin, build]);

  const r = found?.reply, at = r?.slots.find(s => s.slot === r.slot), bad = [...new Set([...(found?.unknown ?? []), ...(r?.item.lines.filter(l => l.outside).map(l => l.text) ?? [])])], place = at ? placeName(at) : '';
  const equip = async () => {
    if (!r?.slot || !found) return;
    setGoing(true);
    const failed = await actions.change(`${place}: ${titles(r.item, names).title.text} colado`, 'item_paste', { text: found.text, slot: r.slot, keep, quality20 });
    setGoing(false);
    if (failed) setError(failed); else onDone(r.slot);
  };
  const t = r && titles(r.item, names);
  const worn = (slot: string) => { const on = findSlot(build, slot)?.item; return on && titles(on, names).title.text; };
  return { going, ready: !!r?.slot && !wait && !going, incomplete: bad.length > 0, equip, body: <>
    <div className="field" style={{ maxWidth: 'none' }}><label htmlFor="pTxt">Texto do item</label>
      <textarea ref={box} className="input" id="pTxt" rows={5} lang="en" spellCheck={false} placeholder="Cole aqui o texto do item (Ctrl+V)" value={text} aria-invalid={!!error} aria-describedby="pErr" onChange={e => { setText(e.target.value); setSlot(null); }} />
      <p className="err cap" id="pErr" role="alert">{error}</p></div>
    {wait && <p className="cap" role="status">Calculando…</p>}
    {r && t && <div aria-busy={wait} style={{ display: 'grid', gap: 12 }}>
      <p><b style={{ color: `var(--rarity-${rarityClass(r.item.rarity)})` }}><Text of={t.title} /></b>{t.base && <> <span className="cap"><Text of={t.base} /></span></>}</p>
      {bad.length > 0 && <div className="notice bad" role="alert"><div><p>Comparação incompleta: não reconheci estas linhas, e elas ficaram fora da conta.</p><ul>{bad.map((l, i) => <li key={i}>{l}</li>)}</ul></div></div>}
      {r.slots.length > 1 && <div role="group" aria-label="Onde equipar"><p>{r.slot ? 'Onde equipar' : 'Este item serve em mais de um espaço. Escolha onde equipar para ver a comparação.'}</p><div className="acts">
        {r.slots.map(s => <Btn key={s.slot} aria-pressed={r.slot === s.slot} onClick={() => setSlot(s.slot)}>{placeName(s)} <span className="cap">{s.item ? `no lugar de ${worn(s.slot) ?? s.item}` : 'vazio'}</span></Btn>)}</div></div>}
      {at?.keep && <label className="chk"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} />Manter as runas e a unção de {worn(at.slot) ?? at.item}</label>}
      {r.raisable && <label className="chk"><input type="checkbox" checked={quality20} onChange={e => setQuality20(e.target.checked)} />Subir a qualidade para 20% (o item colado está com menos)</label>}
      {r.slot && r.before && <Table place={place} before={r.before} after={r.after} damage={r.damage} minion={r.minion} />}
      <details className="cmp-more"><summary>Ver a ficha do item</summary><div className={`sheet ${rarityClass(r.item.rarity)}`}><div className="poe"><Details item={r.item} place={place || 'Item colado'} panel={{ rune: null, closeRune() {} }} /></div></div></details></div>}
  </> };
}
