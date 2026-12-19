import { useState } from 'react';
import type { BuildState, Slot } from '../bridge/types';
import { runeImage } from '../common/catalog';
import { useNames } from '../common/names';
import { Art, Scale, Text } from '../common/widgets';
import { useCard } from './Card';
import { AREAS, RARITY, artKey, artOf, placeName, plain, rarityClass, runesOf, titles } from './items';

export interface Pick { slot: string; rune: number | null }
interface Props { selected: Pick | null; onPick(slot: string, rune: number | null): void; onTrade(slot: string): void }

// A filled place has three separate actions side by side: the piece, each rune and the Trade search.
function SlotBox({ slot, selected, onPick, onTrade }: Props & { slot: Slot }) {
  const names = useNames(), card = useCard(), [tip, setTip] = useState<number | null>(null);
  const area = AREAS[plain(slot.slot)], place = placeName(slot), on = selected?.slot === slot.slot, item = slot.item;
  const style = area ? { gridArea: area } : undefined;
  if (!item) return <div className="slot-wrap" style={style}><button type="button" className="slot empty" data-slot={slot.slot} aria-pressed={on} aria-label={`${place}: nenhum item aqui`} onClick={() => onPick(slot.slot, null)}>{area ? <>{place}<br />vazio</> : 'vazio'}</button></div>;
  const t = titles(item, names), runes = runesOf(item), arm = area === 'w1' || area === 'w2';
  return <div className={`slot-wrap${!area || ['amu', 'r1', 'r2'].includes(area) ? ' small' : ''}${arm ? ' arm' : ''}`} style={style}>
    <button type="button" className="slot" data-slot={slot.slot} data-rarity={rarityClass(item.rarity)} aria-pressed={on} onClick={() => { card.close(); onPick(slot.slot, null); }}
      onPointerEnter={e => { if (e.pointerType !== 'touch') card.later({ slot: e.currentTarget, item, place }); }} onPointerLeave={card.leave}
      onFocus={e => { if (e.currentTarget.matches(':focus-visible') && !quietFocus) card.now({ slot: e.currentTarget, item, place }); }} onBlur={card.close}>
      <Art load={artOf} of={artKey(item)} fallback={<span className="cap">sem arte</span>} />
      <span className="sr">{place}: <Text of={t.title} />, {RARITY[item.rarity]}{t.base && <>, <Text of={t.base} /></>}</span></button>
    {runes.length > 0 && <div className={`runes ${arm ? 'col' : 'row'}`}>{runes.map((r, j) => {
      const empty = r.name === 'None', name = names.base(r.name);
      return <button key={j} type="button" className="rune" aria-expanded={on && selected.rune === j} aria-label={`Encaixe ${j + 1} de ${place}: ${empty ? 'vazio' : name.text}`}
        onMouseEnter={() => { card.close(); setTip(j); }} onMouseLeave={() => setTip(null)} onFocus={() => { card.close(); setTip(j); }} onBlur={() => setTip(null)}
        onKeyDown={e => { if (e.key === 'Escape') setTip(null); }} onClick={() => { setTip(null); onPick(slot.slot, j); }}>{!empty && <Art load={runeImage} of={r.name} />}</button>;
    })}</div>}
    {tip !== null && runes[tip] && <span className="tip" role="tooltip">{runes[tip].name === 'None' ? 'Encaixe vazio' : <Text of={names.base(runes[tip].name)} />}{runes[tip].lines[0] && <><br /><Text of={names.line(runes[tip].lines[0])} /></>}</span>}
    <button type="button" className="trade" aria-label={`Buscar ${place.toLowerCase()} no Trade`} title="Buscar no Trade" onClick={() => onTrade(slot.slot)}><Scale /></button>
  </div>;
}
// Focus given back by the app does not open the card: it would cover the summary that just changed.
let quietFocus = false;
export function focusSlot(slot: string | null) {
  quietFocus = true;
  (document.querySelector<HTMLElement>(`#mid [data-slot="${CSS.escape(slot ?? '')}"]`) ?? document.querySelector<HTMLElement>('#mid'))?.focus();
  quietFocus = false;
}

export function Inventory({ build, ...rest }: Props & { build: BuildState }) {
  const body = build.items.filter(s => AREAS[plain(s.slot)]), other = build.items.filter(s => !AREAS[plain(s.slot)]);
  const belt = [/^Flask/, /^Charm/].flatMap(rx => other.filter(s => rx.test(s.slot))), jewels = other.filter(s => s.jewel && /^Jewel/.test(s.slot)), more = other.filter(s => !belt.includes(s) && !jewels.includes(s));
  const row = (title: string, list: Slot[]) => list.length > 0 && <section aria-label={title}><h2>{title}</h2><div className="kit-row">
    {list.map(s => <div key={s.slot}><SlotBox slot={s} {...rest} /><span className="cap">{placeName(s)}</span></div>)}</div></section>;
  return <div id="board"><div className="inv" id="inv" role="group" aria-label="Equipamento">{body.map(s => <SlotBox key={s.slot} slot={s} {...rest} />)}</div>
    <div id="extra">{row('Frascos e charms', belt)}{row('Joias da árvore', jewels)}{row('Outros espaços', more)}</div></div>;
}
