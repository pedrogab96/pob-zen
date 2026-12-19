// Item editor: the sheet of the item with everything editable at once, and what it does to the build beside "Equipar".
import { useCallback, useId, useMemo, useState } from 'react';
import type { EditLine, EditMod, Item, Slot } from '../bridge/types';
import { actions } from '../builds/store';
import { runeImage } from '../comum/catalog';
import { Escolha } from '../comum/Escolha';
import { english } from '../comum/item-pt';
import { useNames, type Names } from '../comum/nomes';
import { Art, Btn, Num, Text, say } from '../comum/pecas';
import { Changed, type Reading } from '../resumo/Resumo';
import { Tabela, rows as compareRows } from './Comparacao';
import { placeName, titles } from './itens';
import { atMax, best, changes, dropDraft, familiesOf, familyKey, limitOf, numbersOf, spanOf, texts, useDraft, type Change, type Draft, type Family, type Gone, type Row } from './rascunho';

const KIND = { Prefix: ['P', 'Prefixos', 'prefixo'], Suffix: ['S', 'Sufixos', 'sufixo'] } as const;
const THEMES: [string, RegExp][] = [['Dano e nível das habilidades', /SkillGemLevel|WandMore|GainedAs/], ['Crítico e velocidade', /Critical|CastSpeed/], ['Vida, mana e escudo de energia', /Life|Mana|EnergyShield/],
  ['Resistências', /Resistance/], ['Atributos e requisitos', /Intelligence|Strength|Dexterity|Attribute|Requirement/], ['Efeitos nos inimigos', /Ignite|Freeze|Shock|Curse|Wither|Decay|Exposure/], ['Outros', /./]];
const THEME_NAMES = THEMES.map(([n]) => n), themeOf = (f: Family) => THEMES.find(([, rx]) => rx.test(f.group))?.[0] ?? 'Outros';
type Run = (plan: Change) => Promise<boolean>;

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange(v: number): void }) {
  const id = useId(), [typed, setTyped] = useState<string | null>(null);
  const put = (v: number) => { const n = Math.max(min, Math.min(max, v)); if (n !== value) onChange(n); };
  const finish = () => { const v = Number(typed); if (typed?.trim() && Number.isInteger(v)) put(v); setTyped(null); };
  return <div className="stepper"><label htmlFor={id}>{label}</label><span className="join">
    <Btn className="icon-btn" aria-label={`Diminuir ${label.toLowerCase()}`} disabled={value <= min} onClick={() => put(value - 1)}>−</Btn>
    <input className="input num" id={id} inputMode="numeric" autoComplete="off" value={typed ?? value} onChange={e => setTyped(e.target.value)} onBlur={finish}
      onKeyDown={e => { if (e.key === 'Enter') finish(); else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setTyped(null); put(value + (e.key === 'ArrowUp' ? 1 : -1)); } }} />
    <Btn className="icon-btn" aria-label={`Aumentar ${label.toLowerCase()}`} disabled={value >= max} onClick={() => put(value + 1)}>+</Btn></span></div>;
}

// One number of a modifier. It only goes to the engine when finished (Enter or leaving the box). onChange answers the reason when refused.
function Box({ value, label, onChange }: { value: string; label: string; onChange(v: number): string | null }) {
  const [typed, setTyped] = useState<string | null>(null), [bad, setBad] = useState(''), id = useId();
  const finish = () => {
    if (typed === null) return;
    const v = Number(typed.trim().replace(',', '.'));
    const wrong = !typed.trim() || Number.isNaN(v) || v < 0 ? 'Digite um número, sem sinal.' : String(v) === value ? null : onChange(v);
    setBad(wrong ?? '');
    if (!wrong) setTyped(null);
  };
  const shown = typed ?? value.replace('.', ',');
  return <><input className="input num" inputMode="decimal" autoComplete="off" aria-label={label} aria-invalid={!!bad} aria-describedby={bad ? id : undefined} value={shown}
    onChange={e => setTyped(e.target.value)} onBlur={finish} onFocus={e => e.target.select()}
    onKeyDown={e => { if (e.key === 'Enter') finish(); else if (e.key === 'Escape' && typed !== null) { e.stopPropagation(); setTyped(null); setBad(''); } }} />
    {bad && <span className="cap box-err" role="alert" id={id}>{bad}</span>}</>;
}
function Boxes({ lines, name, run }: { lines: EditLine[]; name: string; run: Run }) {
  const boxes = lines.flatMap((l, k) => {
    if (l.range) {
      const { n, value, span } = l.range, [low, high] = (span?.split(', ')[0] ?? '').split('–').map(Number);
      if (low === undefined || high === undefined || Number.isNaN(low) || Number.isNaN(high) || low === high) return [];
      const steps = Number.isInteger(low) && Number.isInteger(high) ? 1 : 100;
      return [<Box key={k} label={`Valor de ${name}, de ${low} a ${high}`} value={String(Math.round((low + (high - low) * value) * steps) / steps)} onChange={v => {
        if (v < Math.min(low, high) || v > Math.max(low, high)) return `O valor vai de ${low} a ${high}.`;
        void run(changes.ops({ range: { n, value: (v - low) / (high - low) } }));
        return null;
      }} />];
    }
    if (!l.values) return [];
    const list = l.text.match(/\d+(?:\.\d+)?/g) ?? [], { group, i } = l.values;
    return list.map((value, at) => <Box key={`${k}.${at}`} label={`Valor${list.length > 1 ? ` ${at + 1}` : ''} de ${name}`} value={value}
      onChange={v => { void run(changes.ops({ values: { group, i, list: list.map((x, j) => (j === at ? v : Number(x))) } })); return null; }} />);
  });
  return <span className="boxes">{boxes}</span>;
}
const Said = ({ lines, names }: { lines: string[]; names: Names }) => <>{lines.map((l, i) => <span key={i} className="said"><Text of={names.line(l)} num /></span>)}</>;

interface RowProps { row: Row; names: Names; family?: Family; level: number; run: Run; swap?(): void }
function ModRow({ row, names, family, level, run, swap }: RowProps) {
  const lines = texts(row), name = lines.map(l => names.line(l).text).join(', '), start = row.start, moved = !start || start.join('\n') !== lines.join('\n');
  const affix = row.lines[0]!.affix, exact = affix?.id ?? '';
  const top = family && numbersOf(atMax(family.tiers[0]!)), over = top && numbersOf(lines).some((v, i) => Number(v) > Number(top[i] ?? Infinity));
  return <li className={`mod${moved ? ' moved' : ''}`}>
    {family ? <button type="button" className="mod-text" title="Trocar este modificador" aria-haspopup="dialog" onClick={swap}><Said lines={lines} names={names} /></button> : <p className="mod-text"><Said lines={lines} names={names} /></p>}
    {family ? <select className="input tier-pick" aria-label={`Tier de ${name}`} value={exact} onChange={e => { const mod = family.tiers.find(t => t.id === e.target.value); if (mod) void run(changes.put([{ key: row.key, mod }])); }}>
      {!family.tiers.some(t => t.id === exact) && <option value={exact}>{affix?.unsure ? 'Tier incerto' : over ? 'Acima do T1' : 'Fora das faixas'}</option>}
      {family.tiers.map((t, i) => <option key={t.id} value={t.id}>T{i + 1} · {spanOf(t)} ({t.level > level ? 'pede item' : 'item'} nível {t.level})</option>)}</select>
      : <span className="cap tier-none">{affix?.unsure ? 'tier incerto' : 'sem tier'}</span>}
    <Boxes lines={row.lines} name={name} run={run} />
    {moved && start ? <Btn kind="icon-btn ghost" className="mod-back" aria-label={`Voltar ao valor inicial: ${name}`} title="Voltar ao valor inicial" onClick={() => void run(changes.reset(row.key))}>↺</Btn> : <span />}
    <Btn kind="icon-btn ghost" className="mod-del" aria-label={`Tirar ${name}`} title="Tirar" onClick={() => { void run(changes.remove(row.key)); say(`${name} retirado`); document.getElementById('dTitle')?.focus(); }}>✕</Btn>
    {row.lines.some(l => l.outside) && <p className="cap mod-msg err">O motor não conta esta linha.</p>}</li>;
}
function GoneRow({ gone, names, full, run }: { gone: Gone; names: Names; full: boolean; run: Run }) {
  return <li className="mod gone"><p className="mod-text"><s><Said lines={gone.lines} names={names} /></s></p>
    <Btn kind="ghost" className="mod-undo" disabled={full} title={full ? 'Tire outro modificador para abrir espaço' : undefined} onClick={() => void run(changes.back(gone.key))}>↺ Pôr de volta</Btn></li>;
}

type RuneOption = { name: string; label: string };
function Runas({ draft, names, run }: { draft: Draft; names: Names; run: Run }) {
  const [open, setOpen] = useState<number | null>(null), { runes, runeOptions, item } = draft.reply;
  const effect = (o: RuneOption) => {
    if (o.name === 'None') return '';
    const t = o.label.slice(o.name.length).replace(/^[:\s]+/, ''), one = names.line(t);
    return one.en ? t.split(', ').map(x => names.line(x).text).join(' · ') : one.text;
  };
  const called = (name: string) => (name === 'None' ? 'vazio' : names.base(name).text);
  return <div className="ed-runes" role="group" aria-label="Runas">{runes.map((r, i) => {
    const empty = r === 'None', own = runeOptions.find(o => o.name === r), lines = item.sockets?.[i]?.lines;
    return <div className="ed-add ed-rune" key={i}>{empty ? <span className="hole" aria-hidden="true" /> : <Art load={runeImage} of={r} />}
      <Btn kind="ghost" className="rune-name" title="Trocar runa" aria-label={`Encaixe ${i + 1}: ${called(r)}. Trocar runa`} aria-haspopup="dialog" onClick={() => setOpen(i)}><b>{empty ? 'Escolher runa' : <Text of={names.base(r)} />}</b><span aria-hidden="true">▾</span></Btn>
      <span className="cap">{lines?.length ? lines.filter(l => !l.startsWith('Bonded: ')).map(l => names.line(l).text).join(' · ') : own && effect(own)}</span></div>;
  })}
    {open !== null && <Escolha id="pickRune" title={`Runa do encaixe ${open + 1}`} listName="Runas que servem nesta base" all={runeOptions} keyOf={o => o.name} text={o => `${called(o.name)} ${o.label} ${effect(o)}`}
      option={o => <>{o.name === 'None' ? <span className="hole" aria-hidden="true" /> : <Art load={runeImage} of={o.name} fallback={<span className="hole" aria-hidden="true" />} />}<span><b>{o.name === 'None' ? 'Vazio' : <Text of={names.base(o.name)} />}</b><span className="cap">{effect(o) || 'Deixar o encaixe sem runa'}</span></span></>}
      none={t => `Nenhuma runa com “${t}”.`} onClose={() => setOpen(null)} onPick={o => { void run(changes.ops({ rune: { i: open + 1, name: o.name } })); say(`Encaixe ${open + 1}: ${called(o.name)}`); setOpen(null); }} />}
  </div>;
}

function TextoDoItem({ text, read }: { text: string; read(text: string): Promise<boolean> }) {
  const [typed, setTyped] = useState<string | null>(null), [wrong, setWrong] = useState('');
  const apply = async () => {
    const en = await english(typed ?? text);
    setWrong(en.unknown.length ? 'Não reconheci: ' + en.unknown.join('; ') + '.' : '');
    if (!en.unknown.length && await read(en.text)) { setTyped(null); say('texto usado'); }
  };
  return <details className="cmp-more"><summary>Texto do item</summary><div className="ed-adv">
    <textarea className="input" id="advText" rows={8} spellCheck={false} aria-label="Texto do item" aria-describedby="advErr" aria-invalid={!!wrong} value={typed ?? text} onChange={e => { setTyped(e.target.value); setWrong(''); }} />
    <p className="err cap" id="advErr" role="alert">{wrong}</p>
    <Btn disabled={typed === null} onClick={() => void apply()}>Usar o texto</Btn></div></details>;
}

interface Picking { title: string; list: Family[]; run(mod: EditMod): void }
export function useEditar({ slot, item, fresh, onDone, onCancel }: { slot: Slot; item: Item; fresh?: boolean; onDone(): void; onCancel(): void }) {
  const names = useNames(), { draft, error, busy, change: run, restart, useText, settled, latest } = useDraft(slot.slot, item, fresh);
  const [picking, setPicking] = useState<Picking | null>(null), [going, setGoing] = useState(false), [failed, setFailed] = useState('');
  const families = useMemo(() => familiesOf(draft?.mods ?? []), [draft?.mods]), mods = useMemo(() => new Map((draft?.mods ?? []).map(m => [m.id, m])), [draft?.mods]);
  const familyOf = useCallback((r: { mod: string | null }) => { const m = r.mod ? mods.get(r.mod) : undefined; return m && families.get(familyKey(m)); }, [families, mods]);
  const place = placeName(slot), title = titles(item, names).title.text;
  const cancel = () => { dropDraft(slot.slot); onCancel(); };
  const equip = async () => {
    setGoing(true); setFailed('');
    const fine = await settled(), now = latest(); // a value typed just before clicking is still on its way
    const wrong = fine === false ? 'A última mudança não entrou. Confira e tente de novo.' : now ? await actions.change(`${place}: ${title} ${fresh ? "criado" : "editado"}`, 'item_text', { slot: slot.slot, text: now.reply.text }) : 'O item ainda não carregou.';
    setGoing(false);
    if (wrong) setFailed(wrong); else { dropDraft(slot.slot); onDone(); }
  };
  if (!draft) {
    return { body: error ? <div className="notice bad" role="alert"><p>{error}</p><Btn onClick={() => void restart()}>Tentar de novo</Btn></div> : <p className="cap" role="status">Calculando…</p>, footer: <Btn onClick={cancel}>Cancelar</Btn> };
  }

  const { reply, rows, gone } = draft, limit = limitOf(reply.item), level = reply.item.itemLevel ?? 100;
  const ofType = (t: string) => rows.filter(r => familyOf(r)?.type === t), unplaced = rows.filter(r => !familyOf(r)), still = reply.lines.filter(l => typeof l.remove !== 'number' && (l.values || l.range));
  const roomFor = (t?: string) => Math.min(limit * 2 - rows.length, t ? limit - ofType(t).length : Infinity);
  const canUse = (type: string, except?: Row) => { const used = new Set(rows.filter(r => r !== except).map(r => familyOf(r)?.group)); return [...families.values()].filter(f => f.type === type && !used.has(f.group)); };
  const raise = rows.flatMap(r => {
    const f = familyOf(r); if (!f) return [];
    const mod = best(f, level), top = numbersOf(atMax(mod)), now = numbersOf(texts(r));
    return now.length === top.length && now.every((v, i) => Number(v) >= Number(top[i])) ? [] : [{ key: r.key, mod }];
  });
  const group = (type: 'Prefix' | 'Suffix') => {
    const [cls, plural, one] = KIND[type], list = ofType(type), out = gone.filter(g => familyOf(g)?.type === type), room = roomFor(type);
    return limit > 0 && <section className="mods" aria-label={plural}><h3 className={cls}>{plural} <span className="cap">{list.length} de {limit}</span></h3>
      <ul>{list.map(r => { const f = familyOf(r)!; return <ModRow key={r.key} row={r} names={names} family={f} level={level} run={run}
        swap={() => setPicking({ title: 'Trocar modificador', list: canUse(type, r).filter(x => x !== f), run: mod => void run(changes.put([{ key: r.key, mod }])) })} />; })}
        {out.map(g => <GoneRow key={g.key} gone={g} names={names} run={run} full={room < 1 || rows.some(r => familyOf(r)?.group === familyOf(g)?.group)} />)}</ul>
      {room > 0 && <div className="ed-add"><Btn className="add-line" aria-haspopup="dialog" onClick={() => setPicking({ title: `Adicionar ${one}`, list: canUse(type), run: mod => { void run(changes.add(mod)); say(`${atMax(mod).map(l => names.line(l).text).join(', ')} adicionado`); } })}>
        <b>＋ Adicionar {one}</b><span className="cap">{room === 1 ? 'cabe mais 1' : `cabem mais ${room}`}</span></Btn></div>}</section>;
  };
  const lost = gone.filter(g => !familyOf(g)), changed = compareRows(reply).length;
  const body = <div className="ed-form">
    <div className="ed-top">{typeof reply.quality === 'number' && <Stepper label="Qualidade %" min={0} max={99} value={reply.quality} onChange={v => void run(changes.ops({ quality: v }))} />}
      {typeof reply.sockets === 'number' && <Stepper label="Encaixes" min={0} max={6} value={reply.sockets} onChange={v => void run(changes.ops({ sockets: v }))} />}
      {reply.item.itemLevel != null && <Stepper label="Nível" min={1} max={100} value={reply.item.itemLevel} onChange={v => void run(changes.ops({ itemLevel: v }))} />}
      {rows.some(r => familyOf(r)) && <Btn id="edMax" title="Sobe cada modificador ao maior valor que o item alcança" onClick={() => { if (raise.length) void run(changes.put(raise)); say(raise.length ? 'modificadores no máximo' : 'os modificadores já estão no máximo'); }}>Tudo no máximo</Btn>}</div>
    {!!reply.runes?.length && <Runas draft={draft} names={names} run={run} />}
    {group('Prefix')}{group('Suffix')}
    {unplaced.length + lost.length + still.length > 0 && <section className="mods" aria-label="Outros modificadores"><h3>Outros modificadores</h3><ul>
      {unplaced.map(r => <ModRow key={r.key} row={r} names={names} level={level} run={run} />)}
      {lost.map(g => <GoneRow key={g.key} gone={g} names={names} run={run} full={roomFor() < 1} />)}
      {still.map((l, i) => <li className="mod" key={`f${i}`}><p className="mod-text"><Said lines={[l.text]} names={names} /></p><span className="cap tier-none">{l.kind === 'implicit' ? 'da base' : l.kind === 'enchant' ? 'encantamento' : ''}</span><Boxes lines={[l]} name={names.line(l.text).text} run={run} /></li>)}</ul></section>}
    <TextoDoItem text={reply.text} read={useText} />
    {picking && <Escolha id="pickMod" title={picking.title} hint="entra com o maior valor" listName="Modificadores que cabem no item" all={picking.list} groups={THEME_NAMES} groupOf={themeOf} keyOf={f => f.key}
      text={f => atMax(best(f, level)).map(l => `${l} ${names.line(l).text}`).join(' ')}
      option={f => { const m = best(f, level); return <><span><Said lines={atMax(m)} names={names} /></span><span className="cap">T{f.tiers.indexOf(m) + 1} · <Num>{spanOf(m)}</Num></span></>; }}
      none={t => (t ? `Nada com “${t}” cabe neste item.` : 'Nada mais cabe neste item.')} onClose={() => setPicking(null)} onPick={f => { picking.run(best(f, level)); setPicking(null); }} />}
  </div>;
  const ehp = (list: typeof reply.before) => list.find(x => x.id === 'TotalEHP');
  const eff = (label: string, now?: Reading, was?: Reading) => now && <span className="eff"><span className="cap">{label}</span><strong>{now.text}</strong>{draft.dirty && (now.text === was?.text ? <span className="chg na">igual</span> : <Changed now={now} was={was} />)}</span>;
  const footer = <>
    {(error || failed) && <div className="notice bad" role="alert"><p>{failed || error}</p></div>}
    <div className="impact" id="impact" aria-busy={busy}><div className="effs">{eff('Dano', reply.damage?.after, reply.damage?.before)}{eff('EHP', ehp(reply.after), ehp(reply.before))}{busy && <span className="cap" role="status">Calculando…</span>}</div>
      {draft.dirty && changed > 2 && <details className="cmp-more"><summary>Ver tudo o que muda ({changed})</summary><div className="scroll"><Tabela place={place} max={99} column="Depois" before={reply.before} after={reply.after} damage={reply.damage} /></div></details>}</div>
    <div className="ed-go">{draft.dirty && <Btn kind="ghost" id="edReset" disabled={busy || going} onClick={() => { void restart(); say('mudanças desfeitas'); }}>Desfazer mudanças</Btn>}
      <Btn disabled={going} onClick={cancel}>Cancelar</Btn><Btn kind="primary" data-go disabled={going || !draft.dirty} aria-busy={going} onClick={() => void equip()}>{going ? <><span className="spin" aria-hidden="true" />Calculando…</> : 'Equipar'}</Btn></div></>;
  return { body, footer };
}
