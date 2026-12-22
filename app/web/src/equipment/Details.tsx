// Item sheet in the order of the game: facts, defence, runes, base bonuses and modifiers.
// "panel" is the full version (ranges, reasons, rune actions); without it, the short card shown over a slot.
import { Fragment, useState } from 'react';
import type { Item, ItemLine } from '../bridge/types';
import { runeImage } from '../common/catalog';
import { useNames, type Names } from '../common/names';
import { Art, Btn, Num, Text } from '../common/widgets';
import { formatNumber } from '../common/numbers';
import { RARITY, isUnique, requirements, runesOf } from './items';

interface Panel { rune: number | null; closeRune(): void; editRune?(): void }
const OUT = 'O motor não conta esta linha.';

function Line({ line, names }: { line: ItemLine; names: Names }) {
  return <li className="m"><Text of={names.line(line.text)} num />{line.outside && <span className="cap"> {OUT}</span>}</li>;
}
function ModRow({ line, names, panel }: { line: ItemLine; names: Names; panel: boolean }) {
  const a = line.affix, P = a?.type === 'Prefix' ? 'P' : a?.type === 'Suffix' ? 'S' : '?';
  return <li className={`r3${panel ? ' wide' : ''}`}>
    <span className={`tl ${P}`}><span aria-hidden="true">{P}{a?.tier ?? ''}</span><span className="sr">{P === 'P' ? 'Prefixo' : P === 'S' ? 'Sufixo' : 'Tier desconhecido'}{a?.tier ? `, tier ${a.tier}` : ''}: </span></span>
    <div><span className="m"><Text of={names.line(line.text)} num /></span>{line.outside && <span className="cap">{OUT}</span>}</div>
    <span className="tr">{panel && a?.span && <><span className="sr">faixa </span>{a.span.replace(/–/g, '\u2060–\u2060').replace(/, /g, ' e ')}</>}</span></li>;
}
function Allocates({ line, names, panel }: { line: ItemLine; names: Names; panel: boolean }) {
  const name = line.text.replace(/^Allocates /, '');
  return <div className="r3"><span /><div><span className="alloc-k" lang="en">Allocates</span> <span className="alloc-n" lang="en">{names.gem(name).text}</span>
    {panel && <p className="cap">Notável da árvore. Vale sem gastar ponto.</p>}</div><span /></div>;
}

// What the game writes under the name of a weapon or of armour, in its order: quality, damage ranges, critical chance and speed; or the defences.
const DAMAGE: Record<string, string> = { Physical: 'Dano físico', Fire: 'Dano de fogo', Cold: 'Dano de frio', Lightning: 'Dano de raio', Chaos: 'Dano de caos' };
function figuresOf(item: Item): [string, string | number][] {
  const out: [string, string | number][] = [];
  if (item.quality) out.push(['Qualidade', `+${item.quality}%`]);
  const w = item.weapon, d = item.defences;
  for (const r of w?.ranges ?? []) out.push([DAMAGE[r.type] ?? r.type, `${formatNumber(r.min, 0)}–${formatNumber(r.max, 0)}`]);
  if (w?.crit) out.push(['Chance de golpe crítico', `${formatNumber(w.crit, 2)}%`]);
  if (w?.rate) out.push(['Ataques por segundo', formatNumber(w.rate, 2)]);
  if (d?.armour) out.push(['Armadura', formatNumber(d.armour, 0)]);
  if (d?.evasion) out.push(['Evasão', formatNumber(d.evasion, 0)]);
  if (item.energyShield) out.push(['Escudo de energia', typeof item.energyShield === 'number' ? formatNumber(item.energyShield, 0) : item.energyShield]);
  if (d?.block) out.push(['Chance de bloqueio', `${formatNumber(d.block, 0)}%`]);
  return out;
}

export function Details({ item, place, panel }: { item: Item; place: string; panel?: Panel }) {
  const names = useNames(), full = !!panel, [closed, setClosed] = useState(false);
  const fact = (k: string, v: string | number) => <p><span className="k">{k}: </span><span className="v"><Num>{v}</Num></span></p>;
  const of = (kind: string) => item.lines.filter(l => l.kind === kind);
  const alloc = item.lines.filter(l => /^Allocates /.test(l.text)), rest = (l: ItemLine) => !alloc.includes(l);
  const enchant = of('enchant').filter(rest), implicit = [...of('classRequirement'), ...of('implicit')].filter(rest), explicit = of('explicit').filter(rest);
  const runes = runesOf(item);
  const prefix = explicit.filter(l => l.affix?.type === 'Prefix'), suffix = explicit.filter(l => l.affix?.type === 'Suffix');
  const unsure = explicit.filter(l => l.affix?.unsure), unknown = explicit.filter(l => !l.affix);
  const tiers = item.rarity === 'RARE' || item.rarity === 'MAGIC', req = requirements(item);
  const loose = (list: ItemLine[], why: string) => list.length > 0 && <div><ul>{list.map((l, i) => <ModRow key={i} line={l} names={names} panel={full} />)}</ul>{full && <p className="cap">{why}</p>}</div>;
  const figures = figuresOf(item);
  return <>
    <div><p className="k"><Num>{place}</Num> · {RARITY[item.rarity]}{item.corrupted ? ' · Corrompido' : ''}</p>
      {item.itemLevel != null && fact('Nível do item', item.itemLevel)}{req && fact('Requer', req)}</div>
    {figures.length > 0 && <div>{figures.map(([k, v]) => <Fragment key={k}>{fact(k, v)}</Fragment>)}</div>}
    {runes.length > 0 && <div>{runes.map((r, j) => {
      const empty = r.name === 'None', on = full && panel.rune === j && !closed, name = names.base(r.name);
      return <div key={j} className={`r3${on ? ' on' : ''}`}>{empty ? <span /> : <Art load={runeImage} of={r.name} />}
        <div><span className="cap">{empty ? `Encaixe ${j + 1} vazio` : <Text of={name} />}</span>
          <ul>{r.lines.filter(l => full || !l.startsWith('Bonded: ')).map((l, i) => <li className="m" key={i}><Text of={names.line(l)} num /></li>)}</ul>
          {r.unknown && <span className="cap">O motor não informa o efeito desta peça aqui.</span>}</div><span />
        {on && <div className="acts">{panel.editRune && <Btn onClick={panel.editRune}>Trocar ou tirar</Btn>}<Btn kind="ghost" onClick={() => { setClosed(true); panel.closeRune(); }}>Fechar encaixe</Btn></div>}</div>;
    })}</div>}
    {alloc.length > 0 && <div>{alloc.map((l, i) => <Allocates key={i} line={l} names={names} panel={full} />)}</div>}
    {enchant.length > 0 && <ul>{enchant.map((l, i) => <Line key={i} line={l} names={names} />)}</ul>}
    {implicit.length > 0 && <ul>{implicit.map((l, i) => <Line key={i} line={l} names={names} />)}</ul>}
    {!tiers ? explicit.length > 0 && <ul>{explicit.map((l, i) => <Line key={i} line={l} names={names} />)}</ul> : <>
      {prefix.length + suffix.length > 0 && <div>{full && <div className="r3 lab" aria-hidden="true"><span className="tl">Tiers</span><span /><span className="tr">Faixa</span></div>}
        <ul>{[...prefix, ...suffix].map((l, i) => <ModRow key={i} line={l} names={names} panel={full} />)}</ul></div>}
      {loose(unsure, 'Tier indeterminado: mais de um modificador pode dar este valor.')}
      {loose(unknown, 'Tier indisponível: nenhum modificador comum desta base dá este valor sozinho.')}</>}
    {full && isUnique(item) && explicit.length === 0 && <p className="cap">O motor não lista os efeitos deste único.</p>}
  </>;
}
