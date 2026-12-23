// The price window that opens over the game (Ctrl+D). The app sends the item copied in the game; the window lists the affixes to search
// and the cheapest listings of the trade site. The prices are the sellers' own: nothing here is estimated or calculated.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { host } from '../bridge/host';
import type { Item, ItemLine, LineAffix, TradeAnswer } from '../bridge/types';
import { itemClass } from '../common/catalog';

const BROAD = 0.9; // "Amplo (-10%)": the minimum asked is 90% of the item's value
const STATUS: [string, string][] = [['securable', 'Instant buyout'], ['available', 'Instant e em pessoa'], ['online', 'Em pessoa (online)'], ['any', 'Qualquer venda']];
const RARITY: [string, string][] = [['any', 'Qualquer'], ['nonunique', 'Menos único'], ['normal', 'Normal'], ['magic', 'Mágico'], ['rare', 'Raro'], ['unique', 'Único']];
const LISTED: [string, string][] = [['any', 'Qualquer hora'], ['1hour', 'Na última hora'], ['3hours', 'Últimas 3 horas'], ['12hours', 'Últimas 12 horas'], ['1day', 'Último dia'], ['3days', 'Últimos 3 dias'], ['1week', 'Última semana']];
const CURRENCY: [string, string][] = [['any', 'Equivalente a Exalted'], ['exalted_divine', 'Exalted ou Divine'], ['exalted', 'Só Exalted'], ['divine', 'Só Divine'], ['chaos', 'Só Caos'], ['annul', 'Só Anulação']];
const RARITY_NAME: Record<string, string> = { NORMAL: 'Normal', MAGIC: 'Mágico', RARE: 'Raro', UNIQUE: 'Único', RELIC: 'Relíquia' };
// The picture of each currency in the local catalogue
const COIN: Record<string, string> = { transmute: 'CurrencyUpgradeToMagic', aug: 'CurrencyAddModToMagic', chance: 'CurrencyUpgradeToUnique', alch: 'CurrencyUpgradeToRare', chaos: 'CurrencyRerollRare', vaal: 'CurrencyVaal', regal: 'CurrencyUpgradeMagicToRare', exalted: 'CurrencyAddModToRare', divine: 'CurrencyModValues', annul: 'AnnullOrb', mirror: 'CurrencyDuplicate', artificers: 'CurrencyAddEquipmentSocket', 'fracturing-orb': 'FracturingOrb', 'hinekoras-lock': 'HinekorasLock', wisdom: 'CurrencyIdentification', scrap: 'CurrencyArmourQuality', whetstone: 'CurrencyWeaponQuality', etcher: 'CurrencyWeaponMagicQuality', bauble: 'CurrencyFlaskQuality', gcp: 'CurrencyGemQuality', 'lesser-jewellers-orb': 'CurrencyRerollSocketNumbers01', 'greater-jewellers-orb': 'CurrencyRerollSocketNumbers02', 'perfect-jewellers-orb': 'CurrencyRerollSocketNumbers03' };
const TIERED: Record<string, string> = { 'orb-of-transmutation': 'transmute', 'orb-of-augmentation': 'aug', 'chaos-orb': 'chaos', 'regal-orb': 'regal', 'exalted-orb': 'exalted' };
// The item class of the catalogue -> the category of the trade site, for a search that takes any base of the same kind
const CATEGORY: Record<string, string> = { Claw: 'weapon.claw', Dagger: 'weapon.dagger', 'One Hand Sword': 'weapon.onesword', 'One Hand Axe': 'weapon.oneaxe', 'One Hand Mace': 'weapon.onemace', Spear: 'weapon.spear', Flail: 'weapon.flail', 'Two Hand Sword': 'weapon.twosword', 'Two Hand Axe': 'weapon.twoaxe', 'Two Hand Mace': 'weapon.twomace', Warstaff: 'weapon.warstaff', Talisman: 'weapon.talisman', Bow: 'weapon.bow', Crossbow: 'weapon.crossbow', Wand: 'weapon.wand', Sceptre: 'weapon.sceptre', Staff: 'weapon.staff', Helmet: 'armour.helmet', 'Body Armour': 'armour.chest', Gloves: 'armour.gloves', Boots: 'armour.boots', Quiver: 'armour.quiver', TowerShield: 'armour.towershield', Targe: 'armour.targe', CrestShield: 'armour.crestshield', Focus: 'armour.focus', Buckler: 'armour.buckler', Amulet: 'accessory.amulet', Belt: 'accessory.belt', Ring: 'accessory.ring', Jewel: 'jewel', LifeFlask: 'flask.life', ManaFlask: 'flask.mana', UtilityFlask: 'flask.charm' };

// The first number of a line is the one the trade site filters on ("Adds 5 to 9 Damage" counts the 5).
const valueOf = (text: string) => { const m = /-?\d+(?:\.\d+)?/.exec(text.replace(/\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/g, '')); return m ? Number(m[0]) : null; };
const NUMBER = /-?\d+(?:\.\d+)?/;
const shapeOf = (text: string) => text.replace(/-?\d+(?:\.\d+)?/g, '#');
const plain = (text: string) => (text.replace(/\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/g, '').match(/-?\d+(?:\.\d+)?/g) ?? []).length;
// The tier labels of a line, and the range of the sum of their ranges
const span = (list: LineAffix[]) => {
  const parts = list.map(a => /(-?\d+(?:\.\d+)?)–(-?\d+(?:\.\d+)?)/.exec(a.span ?? ''));
  if (list.length === 1) return list[0]?.span; if (!list.length || parts.some(p => !p)) return undefined;
  const sum = (i: number) => Math.round(parts.reduce((t, p) => t + Number(p![i]), 0) * 100) / 100;
  return `${sum(1)}–${sum(2)}`;
};
const lowered = (v: number) => (v > 0 ? (Number.isInteger(v) ? Math.floor(v * BROAD) : Math.floor(v * BROAD * 100) / 100) : v);
const number = (s: string) => { const n = Number(s.replace(',', '.')); return s.trim() === '' || Number.isNaN(n) ? undefined : n; };
const amount = (n: number) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
function ago(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 60 * 48) return `há ${Math.round(minutes / 60)} h`;
  return `há ${Math.round(minutes / 1440)} dias`;
}

type Kind = 'mod' | 'level' | 'es' | 'fact';
// stat: which trade filter a fact row feeds; show: how its value is written; affixes: every affix that gave this (summed) line
interface Row { id: string; kind: Kind; text: string; value: number | null; min: string; max: string; on: boolean; affix?: LineAffix; affixes?: LineAffix[]; implicit?: boolean; wide: boolean; stat?: string; show?: string }
type Phase = 'form' | 'wait' | 'done';

function rowsOf(item: Item): Row[] {
  const rows: Row[] = [];
  if (item.itemLevel) rows.push({ id: 'level', kind: 'level', text: 'Nível do item', value: item.itemLevel, min: String(item.itemLevel), max: '', on: false, wide: false });
  // The item's total Energy Shield: off until picked, because it already counts the affixes below.
  const es = Number(item.energyShield);
  if (item.energyShield && !Number.isNaN(es)) rows.push({ id: 'es', kind: 'es', text: 'Escudo de energia', value: es, min: String(es), max: '', on: false, wide: true });
  // Quality and the weapon's figures, as the Items tab counts them. Off until picked, like the Energy Shield.
  const fact = (stat: string, text: string, value: number | null | undefined, digits: number, unit = '', wide = false) => {
    if (value == null || !(value > 0)) return;
    const v = Math.round(value * 10 ** digits) / 10 ** digits;
    rows.push({ id: 'f-' + stat, kind: 'fact', stat, text, value: v, show: (stat === 'quality' ? '+' : '') + v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + unit, min: String(v), max: '', on: false, wide });
  };
  fact('quality', 'Qualidade', item.quality, 0, '%');
  const w = item.weapon;
  if (w) { fact('dps', 'DPS', w.dps, 2, '', true); fact('pdps', 'DPS físico', w.physical, 2, '', true); fact('edps', 'DPS elemental', w.elemental, 2, '', true); fact('crit', 'Chance de golpe crítico', w.crit, 2, '%'); fact('aps', 'Ataques por segundo', w.rate, 2); }
  const mods: Row[] = [];
  item.lines.filter(l => !l.rune).forEach((l: ItemLine, i) => {
    const value = valueOf(l.text), implicit = l.kind === 'implicit' || l.kind === 'enchant';
    const row: Row = { id: 'm' + i, kind: 'mod', text: l.text, value, min: value == null ? '' : String(value), max: '', on: true, affix: l.affix, affixes: l.affix ? [l.affix] : [], implicit, wide: true };
    // The same line from two affixes ("124% increased Physical Damage" and "22% ...") is one line of 146%: the trade site adds them up.
    const same = !implicit && value != null && plain(l.text) === 1 && mods.find(m => !m.implicit && m.value != null && shapeOf(m.text) === shapeOf(l.text) && plain(m.text) === 1);
    if (!same) { mods.push(row); return; }
    const total = Math.round((same.value! + value) * 100) / 100;
    same.text = same.text.replace(NUMBER, String(total)); same.value = total; same.min = String(total);
    same.affixes = [...(same.affixes ?? []), ...(l.affix ? [l.affix] : [])]; same.affix = same.affixes[0];
  });
  return [...rows, ...mods];
}

// A number field. With it in focus the wheel changes the value by 1 (Shift 5, Alt 0.1).
function Field({ onStep, ...rest }: InputHTMLAttributes<HTMLInputElement> & { onStep(by: number): void }) {
  const ref = useRef<HTMLInputElement>(null), step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    const input = ref.current!;
    const wheel = (e: WheelEvent) => {
      if (document.activeElement !== input) return;
      e.preventDefault();
      step.current((e.deltaY < 0 ? 1 : -1) * (e.altKey ? 0.1 : e.shiftKey ? 5 : 1));
    };
    input.addEventListener('wheel', wheel, { passive: false });
    return () => input.removeEventListener('wheel', wheel);
  }, []);
  return <input ref={ref} inputMode="decimal" autoComplete="off" {...rest} />;
}

function Coin({ id }: { id: string }) {
  const image = (key: string, name: string) => <img src={`/catalog/icons/Art/2DItems/Currency/${COIN[key]}.png`} alt={name} title={name} />;
  if (COIN[id]) return image(id, id);
  const tier = /^(greater|perfect)-(.+)$/.exec(id);
  const plain = TIERED[tier?.[2] ?? ''];
  if (tier && plain) return <>{image(plain, id.replaceAll('-', ' '))}<small>{tier[1] === 'greater' ? 'Greater' : 'Perfect'}</small></>;
  return <small>{id}</small>;
}

export function Price() {
  const [item, setItem] = useState<Item | null>(null), [effect, setEffect] = useState<string[]>([]), [rows, setRows] = useState<Row[]>([]);
  const [broad, setBroad] = useState(false), [rarity, setRarity] = useState('any'), [status, setStatus] = useState('available'), [listed, setListed] = useState('any'), [currency, setCurrency] = useState('any');
  const [mod, setMod] = useState(false), [useBase, setUseBase] = useState(true), [category, setCategory] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('form'), [answer, setAnswer] = useState<TradeAnswer | null>(null), [stale, setStale] = useState(false), [said, setSaid] = useState('');
  const serial = useRef(0), key = useRef(''), opened = useRef(0);

  useEffect(() => {
    host.on('tradeItem', m => {
      const mine = ++opened.current;
      setItem(m.item); setEffect(m.effect ?? []); setRows(rowsOf(m.item)); setBroad(false); setRarity(m.item.rarity.toLowerCase()); setStatus('available'); setListed('any'); setCurrency('any');
      setPhase('form'); setAnswer(null); setStale(false); setSaid(''); setCategory(null); setUseBase(true); setMod(false); key.current = '';
      // Like the Overlay: any base of the same kind until the name is clicked. A unique, and a kind the site does not know, always go by the base.
      if (m.item.rarity !== 'UNIQUE') itemClass(m.item.baseName).then(c => {
        const found = CATEGORY[c ?? ''] ?? null;
        if (opened.current === mine) { setCategory(found); setUseBase(!found); }
      }).catch(() => {});
    });
    host.on('tradeResult', m => {
      if (m.key !== key.current) return;
      setAnswer(m); setPhase('done');
    });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') host.send('overlayClose', {}); };
    document.addEventListener('keydown', esc);
    host.send('overlayReady', {});
    return () => document.removeEventListener('keydown', esc);
  }, []);

  // The first thing to reach is the main action; the answer is brought into view when a search starts.
  useEffect(() => { if (item) document.getElementById('pwGo')?.focus({ preventScroll: true }); }, [item]);
  useEffect(() => { if (phase !== 'form') document.getElementById('pwOut')?.scrollIntoView({ block: 'nearest' }); }, [phase, answer]);

  const touched = () => { if (phase === 'done') setStale(true); };
  const patch = (id: string, change: Partial<Row>) => { setRows(list => list.map(r => (r.id === id ? { ...r, ...change } : r))); touched(); };
  const mods = rows.filter(r => r.kind === 'mod'), allOn = mods.every(r => r.on);
  const level = rows.find(r => r.kind === 'level');

  function search(over: { currency?: string; status?: string; listed?: string; rarity?: string } = {}) {
    if (!item) return;
    const k = `${item.name}|${++serial.current}`, c = over.currency ?? currency, s = over.status ?? status, l = over.listed ?? listed, ra = over.rarity ?? rarity;
    key.current = k; setPhase('wait'); setAnswer(null); setStale(false); setSaid('Buscando no site de troca do jogo.');
    const es = rows.find(r => r.kind === 'es' && r.on), lv = level?.on ? level : null;
    const facts = rows.filter(r => r.kind === 'fact' && r.on), range = (r: Row) => ({ min: number(r.min), max: number(r.max) });
    const weapon = Object.fromEntries(facts.filter(r => r.stat !== 'quality').map(r => [r.stat, range(r)])), quality = facts.find(r => r.stat === 'quality');
    host.send('tradeSearch', {
      key: k, name: item.name.replace(', ' + item.baseName, ''), baseName: item.baseName, rarity: item.rarity, status: s, useBase, category, rarityOption: ra, listedOption: l, currencyOption: c,
      levelMin: lv ? number(lv.min) : undefined, levelMax: lv ? number(lv.max) : undefined,
      ...(es ? { shieldMin: number(es.min), shieldMax: number(es.max) } : {}),
      ...(mod ? { corrupted: !!item.corrupted } : {}),
      ...(Object.keys(weapon).length ? { weapon } : {}), ...(quality ? { quality: range(quality) } : {}),
      filters: mods.filter(r => r.on).map(r => ({ text: r.text, min: number(r.min), max: number(r.max) })),
    });
  }
  // A dropdown asks again when a list is already there.
  const filter = (set: (v: string) => void, name: 'currency' | 'status' | 'listed' | 'rarity') => (v: string) => { set(v); if (phase === 'done') search({ [name]: v }); };
  const wide = (on: boolean) => {
    setBroad(on); touched();
    setRows(list => list.map(r => (r.wide && r.value != null ? { ...r, min: String(on ? lowered(r.value) : r.value) } : r)));
    setSaid(on ? 'Amplo: mínimos 10% abaixo.' : 'Preço rápido: mínimos iguais ao item.');
  };
  const toggleAll = () => { const on = !allOn; setRows(list => list.map(r => (r.kind === 'mod' && r.value !== null ? { ...r, on } : r.kind === 'mod' ? { ...r, on } : r))); touched(); };

  const unique = item?.rarity === 'UNIQUE', rare = item?.rarity === 'RARE';
  const field = (r: Row) => {
    const label = r.kind === 'mod' ? r.text : r.text.toLowerCase();
    const base = r.min || String(r.value ?? '');
    const step = (by: number) => {
      const now = number(r.on ? r.min : '') ?? number(base) ?? 0;
      patch(r.id, { on: true, min: String(Math.round((now + by) * 10) / 10) });
    };
    return <div className="pw-in">
      <Field aria-label={'Mínimo: ' + label} placeholder={base || 'mín'} value={r.on ? r.min : ''} onStep={step}
        onPointerDown={() => { if (!r.on) patch(r.id, { on: true }); }} onChange={e => patch(r.id, { on: true, min: e.target.value })} />
      <Field aria-label={'Máximo: ' + label} placeholder="máx" value={r.on ? r.max : ''}
        onStep={by => patch(r.id, { on: true, max: String(Math.round(((number(r.max) ?? number(base) ?? 0) + by) * 10) / 10) })}
        onPointerDown={() => { if (!r.on) patch(r.id, { on: true }); }} onChange={e => patch(r.id, { on: true, max: e.target.value })} />
    </div>;
  };
  const Aff = ({ r, fact = false }: { r: Row; fact?: boolean }) => {
    const list = r.affixes ?? [], a = list[0], t = a?.type === 'Prefix' ? 'P' : a?.type === 'Suffix' ? 'S' : '', unsure = list.some(x => x.unsure);
    const label = list.map(x => (x.unsure ? '?' : (x.type === 'Prefix' ? 'P' : 'S') + (x.tier ?? ''))).join('+');
    const range = span(list) ?? '';
    const said = list.map(x => (x.unsure ? 'tier incerto' : (x.type === 'Prefix' ? 'prefixo' : 'sufixo') + (x.tier ? ', tier ' + x.tier : ''))).join(' e ');
    return <div className={'aff' + (r.kind === 'mod' ? ' pw-mod' : '') + (r.on ? '' : ' off')}>
      <span className={'tl ' + t + (list.length > 1 ? ' two' : '')} title={unsure ? 'Mais de um afixo pode ter dado esta linha: o tier não é certo.' : list.length > 1 ? 'Dois afixos somados nesta linha.' : undefined}>{list.length > 0 && <><span aria-hidden="true">{label}</span><span className="sr-only">{said}</span></>}</span>
      <div className={'pw-mid' + (fact ? ' fact' : '')}>
        <label className="pw-t"><input type="checkbox" checked={r.on} onChange={e => patch(r.id, { on: e.target.checked })} />
          <span className="hl">{fact ? <><span className="k">{r.text}: </span><span className="v">{r.show ?? r.value}</span></> : <span lang="en">{r.text}</span>}</span></label>
      </div>
      <span className={'tr' + (range.includes(',') ? ' multi' : '')}>{range ? <><span className="sr-only">faixa </span>{range.replace(/–/g, '–\u2060')}</> : ''}</span>
      {r.value != null ? field(r) : <span />}
    </div>;
  };
  const info = (text: string, cls = '', id = text) => <div className="aff" key={id}><span /><div className={'pw-mid fact ' + cls}><span>{text}</span></div><span /><span /></div>;
  const sep = (k: string) => <div className="sep" key={k} />;

  const runes = useMemo(() => item?.lines.filter(l => l.rune) ?? [], [item]);
  const implicits = mods.filter(r => r.implicit), explicits = mods.filter(r => !r.implicit);
  const needs = item?.requires ? [item.requires.level ? `Nível ${item.requires.level}` : '', item.requires.str ? `${item.requires.str} For` : '', item.requires.dex ? `${item.requires.dex} Des` : '', item.requires.int ? `${item.requires.int} Int` : ''].filter(Boolean).join(', ') : '';
  const waiting = phase === 'wait', ask = phase === 'form' || stale || (phase === 'done' && !!answer?.error);
  const results = answer && !answer.error ? answer.listings : null;

  if (!item) return <div className="pw"><div className="pw-win pw-empty"><div className="pw-bar" onMouseDown={e => { if (!(e.target as HTMLElement).closest('button')) host.send('overlayDrag', {}); }}>
    <span /><span id="pwTitle">Preço no trade</span><button type="button" aria-label="Fechar" onClick={() => host.send('overlayClose', {})}>✕</button></div>
    <p className="pw-hint" role="status">Copie um item no jogo (Ctrl+C) e aperte o atalho de preço (padrão: Ctrl+D).</p></div></div>;

  return <div className={'pw ' + item.rarity.toLowerCase()} role="region" aria-labelledby="pwTitle"><div className="pw-win">
    <div className="pw-bar" onMouseDown={e => { if (!(e.target as HTMLElement).closest('button')) host.send('overlayDrag', {}); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 3v17M7 20h10M4 6h16M4 6l-3 8h6zM20 6l-3 8h6z" /></svg>
      <span id="pwTitle">Preço no trade{answer && !answer.error && answer.league ? ` (${answer.league})` : ''}</span>
      <button type="button" aria-label="Fechar" title="Fechar (Esc)" onClick={() => host.send('overlayClose', {})}>✕</button></div>
    <fieldset className="pw-sheet" id="pwSheet"><legend className="sr-only">Item e filtros da busca</legend>
      <div className={'pw-name ' + item.rarity.toLowerCase()} id="pwName">
        {unique || !category ? (unique ? <><span>{item.name.replace(', ' + item.baseName, '')}</span><span>{item.baseName}</span></> : <span>{item.baseName}</span>)
          : <button type="button" id="pwBase" className="pw-base" aria-pressed={useBase} onClick={() => { setUseBase(!useBase); touched(); }}
              title={useBase ? 'Só esta base. Clique para aceitar qualquer base do tipo.' : 'Qualquer base do tipo. Clique para buscar só esta.'}>{item.baseName}</button>}
      </div>
      {rare && category && <p className="pw-hint">{useBase ? 'Só esta base' : 'Qualquer base do mesmo tipo'}</p>}
      {effect.length > 0 && <ul className="pw-effect">{effect.map((t, i) => <li key={i}>{t}</li>)}</ul>}
      <div id="pwAffs">
        <div className={'aff' + (rarity === 'any' ? ' off' : '')}><span /><div className="pw-mid fact"><span className="k">Raridade do item: </span><span style={{ color: unique ? '#E08A4A' : '#FFFF77' }}>{RARITY_NAME[item.rarity]}</span></div><span />
          <div className="pw-in"><select aria-label="Raridade na busca" value={rarity} onChange={e => filter(setRarity, 'rarity')(e.target.value)}>{RARITY.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></div></div>
        {level && <Aff r={level} fact />}
        {needs && info('Requer: ' + needs)}
        {rows.some(r => r.kind === 'es' || r.kind === 'fact') && sep('q')}
        {rows.filter(r => r.kind === 'es' || r.kind === 'fact').map(r => <Aff key={r.id} r={r} fact />)}
        {runes.length > 0 && <>{sep('r')}{runes.map((l, i) => info(l.text, 'r', 'rune' + i))}</>}
        {implicits.length > 0 && <>{sep('i')}{implicits.map(r => <Aff key={r.id} r={r} />)}</>}
        {explicits.length > 0 && <>{sep('e')}{explicits.some(r => r.affix) && <div className="pw-lab" aria-hidden="true"><span>Tiers</span><span>Faixa</span></div>}{explicits.map(r => <Aff key={r.id} r={r} />)}</>}
        {mods.length === 0 && <p className="pw-hint">Este item não tem afixos. A busca será só pelo nome ou tipo.</p>}
        {mods.length > 0 && <button className="pw-all" type="button" id="pwAll" onClick={toggleAll}>{allOn ? 'Desmarcar todos' : 'Marcar todos'}</button>}
        <div className="aff" key="state"><span /><div className="pw-mid fact state"><button type="button" id="pwState" className={item.corrupted ? 'bad' : 'ok'} aria-pressed={mod}
          title={mod ? 'Só itens ' + (item.corrupted ? 'corrompidos' : 'modificáveis') + ' na busca. Clique para aceitar qualquer um.' : 'Qualquer item, corrompido ou não. Clique para buscar só ' + (item.corrupted ? 'corrompidos.' : 'modificáveis.')}
          onClick={() => { setMod(!mod); touched(); }}>{item.corrupted ? 'Corrompido' : 'Modificável'}</button></div><span /><span /></div>
        {sep('end')}
      </div>
      <div className="pw-mode" role="radiogroup" aria-label="Modo da busca" id="pwMode">
        <label><input type="radio" name="pwMode" value="fast" checked={!broad} onChange={() => wide(false)} />Preço rápido</label>
        <label><input type="radio" name="pwMode" value="wide" checked={broad} onChange={() => wide(true)} />Amplo (-10%)</label>
      </div>
    </fieldset>
    <div className="pw-res">
      <div className="pw-line"><span id="pwCount" aria-label={results ? `${results.length} mais baratos de ${answer!.total}` : undefined}>{results ? `${results.length}/${answer!.total.toLocaleString('pt-BR')}` : ''}</span>
        <span><span id="pwFrom" className="sr-only">{stale ? 'Os filtros mudaram. Pesquise de novo.' : results ? answer!.league : ''}</span></span>
        <button type="button" id="pwGo" className={ask ? 'ask' : ''} disabled={waiting} aria-busy={waiting} aria-label={ask ? undefined : 'Buscar de novo'} onClick={() => search()}>
          <span>Pesquisar</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7" /></svg></button></div>
      <div className="pw-filters">
        <select aria-label="Moeda" value={currency} onChange={e => filter(setCurrency, 'currency')(e.target.value)}>{CURRENCY.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select>
        <select aria-label="Venda" value={status} onChange={e => filter(setStatus, 'status')(e.target.value)}>{STATUS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select>
        <select aria-label="Listado há" value={listed} onChange={e => filter(setListed, 'listed')(e.target.value)}>{LISTED.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select>
      </div>
      <div aria-live="polite" id="pwOut">
        {waiting && <p role="status">Buscando no site de troca do jogo… leva alguns segundos.</p>}
        {phase === 'done' && answer?.error && <div className="notice bad" role="alert"><p><strong>Não consegui falar com o site de troca.</strong> {answer.error}</p></div>}
        {phase === 'done' && answer && !answer.error && (answer.missing?.length ?? 0) > 0 && <div className="notice info" role="status"><p><strong>O site de troca não tem {answer.missing!.length > 1 ? 'estas linhas, e elas ficaram' : 'esta linha, e ela ficou'} fora da busca:</strong> {answer.missing!.join(' · ')}</p></div>}
        {results && results.length === 0 && <div className="notice" role="status"><p>Nenhum anúncio com esses valores. Desligue alguns afixos ou use Amplo.</p></div>}
        {results && results.length > 0 && <table><caption className="sr-only">Anúncios mais baratos do site de troca</caption>
          <thead><tr><th className="num" scope="col" aria-sort="ascending">↑ Preço</th><th className="num" scope="col">iLvl</th><th scope="col">Conta</th><th scope="col">Listado</th></tr></thead>
          <tbody>{results.map((l, i) => <tr key={i}>
            <td className="num"><span className="coin">{amount(l.amount)} ×<Coin id={l.currency} /></span></td>
            <td className="num">{l.ilvl ?? ''}</td><td title={l.character ? `Personagem: ${l.character}` : undefined}>{l.account ?? ''}</td><td>{ago(l.indexed)}</td></tr>)}</tbody></table>}
      </div>
    </div>
    <p className="sr-only" role="status">{said}</p>
  </div></div>;
}
