// The Equipment screen: summary, inventory and the panel of the chosen piece. Only this file knows which panel is open.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { engine } from '../bridge/engine';
import type { BuildState, Item, ItemName, Slot, SwapPreview } from '../bridge/types';
import { actions, getStore } from '../builds/store';
import { useNames } from '../comum/nomes';
import { Art, Btn, Text, say } from '../comum/pecas';
import { Lateral, Panel, changeText, isNarrow, useFrame } from '../comum/quadro';
import { CardProvider } from './Cartao';
import { useColar, type PasteStart } from './Colar';
import { Tabela } from './Comparacao';
import { Criar } from './Criar';
import { useEditar } from './Editar';
import { Ficha } from './Ficha';
import { Inventario, focusSlot, type Pick } from './Inventario';
import { AREAS, artKey, artOf, findSlot, placeName, plain, rarityClass, titles } from './itens';
import { hasDraft } from './rascunho';

type Mode = { at: 'sheet' } | { at: 'swap' } | { at: 'preview'; id: number } | { at: 'edit' } | { at: 'create' } | { at: 'make'; item: Item } | { at: 'paste'; begin: PasteStart };
const Working = () => <><span className="spin" aria-hidden="true" />Calculando…</>;

function Trocar({ build, slot, onPick }: { build: BuildState; slot: Slot; onPick(id: number): void }) {
  const names = useNames(), options = slot.options.filter(o => o.id !== slot.item?.id);
  const inUse = (o: ItemName) => build.items.find(s => s.slot !== slot.slot && s.item?.id === o.id);
  return <div className="opts">
    {options.map(o => { const t = titles(o, names), other = inUse(o); return <button type="button" className="opt" key={o.id} onClick={() => onPick(o.id)}>
      <Art load={artOf} of={artKey(o)} /><span><b style={{ color: `var(--rarity-${rarityClass(o.rarity)})` }}><Text of={t.title} /></b>{t.base && <span className="cap"><Text of={t.base} /></span>}</span>
      <span className="cap">{other ? `em ${placeName(other).toLowerCase()}` : 'Comparar'}</span></button>; })}
    {!options.length && <p className="cap">A build não tem outro item guardado para este espaço.</p>}</div>;
}

function usePreview(slot: string, id: number | null, build: BuildState, going: boolean) {
  const [state, setState] = useState<{ key: string; reply?: SwapPreview; error?: string }>(), [again, setAgain] = useState(0), key = `${slot}|${id}|${again}`;
  useEffect(() => {
    if (id === null || going) return; // while the swap is made, its own answer must not ask for one more preview
    let on = true;
    engine.ask('item_swap_preview', { slot, id }, { quiet: true }).then(reply => { if (on) setState({ key, reply }); }, (e: Error) => { if (on) setState({ key, error: e.message || 'O cálculo foi interrompido. Tente de novo.' }); });
    return () => { on = false; };
  }, [slot, id, key, build]);
  return { ...(state?.key === key ? state : undefined), retry: () => setAgain(n => n + 1) };
}

interface Doing { slot: Slot; place: string; title: string }
function PreviewPanel({ build, slot, id, onCancel, onDone, onBack }: { build: BuildState; slot: Slot; id: number; onCancel(): void; onDone(text: string): void; onBack(): void }) {
  const names = useNames(), [going, setGoing] = useState(false), { reply, error, retry } = usePreview(slot.slot, id, build, going), [failed, setFailed] = useState('');
  const next = slot.options.find(o => o.id === id), t = next && titles(next, names), place = placeName(slot);
  const doing: Doing = { slot, place, title: t?.title.text ?? '' };
  const go = async () => {
    setGoing(true); setFailed('');
    const wrong = await actions.change(next ? `${doing.place}: trocado por ${doing.title}` : `${doing.place}: sem item`, 'item_swap', { slot: slot.slot, id });
    setGoing(false);
    if (wrong) setFailed(wrong); else onDone(next ? 'Equipado' : 'Retirado');
  };
  return <Panel focusKey={`preview${id}`} onBack={onBack} pad rarity={next && rarityClass(next.rarity)} title={t ? <Text of={t.title} /> : `Tirar ${place.toLowerCase()}`} base={t?.base ? <Text of={t.base} /> : undefined}
    footer={<><Btn disabled={going} onClick={onCancel}>Cancelar</Btn><Btn kind="primary" data-go disabled={!reply || going} aria-busy={going} onClick={() => void go()}>{going ? <Working /> : next ? 'Equipar' : 'Tirar'}</Btn></>}>
    <div style={{ display: 'grid', gap: 12 }}>
      <p className="cap">Prévia. Nada muda até você {next ? 'equipar' : 'tirar'}.</p>
      {(error || failed) && <div className="notice bad" role="alert"><p>{failed || error}</p>{error && <Btn onClick={retry}>Tentar de novo</Btn>}</div>}
      {!reply && !error && <p className="cap" role="status">Calculando…</p>}
      {reply && <>{reply.leaves.map(l => { const from = findSlot(build, l.slot), t = from?.item && titles(from.item, names); return <div className="notice info" key={l.slot}><p>{placeName(from ?? { slot: l.slot, label: l.slot })} fica sem item: <b>{t ? <Text of={t.title} /> : l.name}</b>{t?.base && <> (<Text of={t.base} />)</>} sai junto.</p></div>; })}
        <Tabela place={place} before={reply.before} after={reply.after} damage={reply.damage} minion={reply.minion} />
        {reply.item && <details className="cmp-more"><summary>Ver a ficha do item</summary><div className={`sheet ${rarityClass(reply.item.rarity)}`}><div className="poe"><Ficha item={reply.item} place={place} panel={{ rune: null, closeRune() {} }} /></div></div></details>}</>}
    </div></Panel>;
}
function PastePanel({ build, begin, onCancel, onDone, onBack }: { build: BuildState; begin: PasteStart; onCancel(): void; onDone(slot: string): void; onBack(): void }) {
  const paste = useColar({ build, begin, onDone });
  return <Panel focusKey="paste" onBack={onBack} pad title="Colar outro item" base="Copie no jogo com Ctrl + C, com o mouse no item"
    footer={<><Btn disabled={paste.going} onClick={onCancel}>Cancelar</Btn><Btn kind="primary" data-go disabled={!paste.ready} aria-busy={paste.going} onClick={() => void paste.equip()}>{paste.going ? <Working /> : paste.incomplete ? 'Equipar mesmo incompleto' : 'Equipar'}</Btn></>}>{paste.body}</Panel>;
}
function EditPanel({ slot, item, fresh, onCancel, onDone, onBack }: { slot: Slot; item: Item; fresh?: boolean; onCancel(): void; onDone(): void; onBack(): void }) {
  const names = useNames(), t = titles(item, names), edit = useEditar({ slot, item, fresh, onDone, onCancel });
  return <Panel focusKey="edit" editing onBack={onBack} pad rarity={rarityClass(item.rarity)} title={<><span className="sr">{fresh ? "Criando " : "Editando "}</span><Text of={t.title} /></>} base={t.base ? <Text of={t.base} /> : undefined} footer={edit.footer}>{edit.body}</Panel>;
}

export function Equipamento({ build, was, busy, onTrade, incoming, onTaken }: { build: BuildState; was: BuildState | null; busy: boolean; onTrade(item: Item): void; incoming?: { text: string; n: number } | null; onTaken?(): void }) {
  const names = useNames(), [pick, setPick] = useState<Pick | null>(null), [mode, setMode] = useState<Mode>({ at: 'sheet' }), [done, setDone] = useState('');
  const frame = useFrame(), { openDetail, closeDetail } = frame;
  const slot = findSlot(build, pick?.slot ?? null), item = slot?.item ?? null;

  const back = useCallback(() => { setMode({ at: 'sheet' }); closeDetail(() => focusSlot(pick?.slot ?? null)); }, [pick, closeDetail]);
  const paste = useCallback((text: string) => { setDone(''); setMode({ at: 'paste', begin: { text, prefer: pick?.slot ?? null } }); openDetail(); }, [pick, openDetail]);
  useEffect(() => { if (incoming) { paste(incoming.text); onTaken?.(); } }, [incoming]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const hear = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, dialog')) return;
      const text = e.clipboardData?.getData('text/plain');
      if (text?.trim()) { e.preventDefault(); paste(text); }
    };
    addEventListener('paste', hear);
    return () => removeEventListener('paste', hear);
  }, [paste]);

  const choose = (name: string, rune: number | null) => { setPick({ slot: name, rune }); setMode({ at: 'sheet' }); setDone(''); openDetail(); };
  const finished = (word: string, at: string) => {
    const text = changeText(word);
    setPick({ slot: at, rune: null }); setMode({ at: 'sheet' }); setDone(text); say(text);
    if (!isNarrow()) requestAnimationFrame(() => focusSlot(at));
  };
  const setWeapon = async (set: number) => {
    const same = pick && AREAS[plain(pick.slot)]?.startsWith('w') ? plain(pick.slot) : null;
    if (!await actions.view('weapon_set', { set })) return;
    const now = getStore().current;
    if (same && now) { const s = now.items.find(x => plain(x.slot) === same); setPick(s ? { slot: s.slot, rune: null } : null); setMode({ at: 'sheet' }); }
    setDone('');
  };
  const sheet = () => setMode({ at: 'sheet' });

  let panel: ReactNode;
  if (mode.at === 'paste') panel = <PastePanel key="paste" build={build} begin={mode.begin} onBack={back} onCancel={() => (pick ? sheet() : back())} onDone={at => finished('Equipado', at)} />;
  else if (!slot) panel = <Panel key="none" focusKey="none" pad title="Detalhes" onBack={back}><p>Escolha um item para ver os detalhes e comparar.</p></Panel>;
  else if (mode.at === 'preview') panel = <PreviewPanel key={`p${slot.slot}${mode.id}`} build={build} slot={slot} id={mode.id} onBack={back} onCancel={() => setMode({ at: 'swap' })} onDone={word => finished(word, slot.slot)} />;
  else if (mode.at === 'swap') {
    panel = <Panel key="swap" focusKey="swap" pad onBack={back} title={`Trocar ${placeName(slot).toLowerCase()}`} base={item ? <>Agora: <Text of={titles(item, names).title} /></> : 'Agora: vazio'} footer={<Btn onClick={sheet}>Cancelar</Btn>}>
      <Trocar build={build} slot={slot} onPick={id => setMode({ at: 'preview', id })} />
      <div className="acts" style={{ marginTop: 12 }}>{item && <Btn onClick={() => setMode({ at: 'preview', id: 0 })}>Tirar e deixar vazio</Btn>}<Btn onClick={() => paste('')}>Colar outro item</Btn><Btn onClick={() => setMode({ at: 'create' })}>Criar do zero</Btn></div></Panel>;
  } else if (mode.at === 'create') panel = <Panel key="create" focusKey="create" pad onBack={back} title={`Criar item para ${placeName(slot).toLowerCase()}`} base="Do zero, a partir de uma base"><Criar slot={slot} onCancel={sheet} onMade={made => setMode({ at: 'make', item: made })} /></Panel>;
  else if (mode.at === 'make') panel = <EditPanel key={`m${slot.slot}${mode.item.text}`} slot={slot} item={mode.item} fresh onBack={back} onCancel={() => setMode({ at: 'create' })} onDone={() => finished('Criado e equipado', slot.slot)} />;
  else if (mode.at === 'edit' && item) panel = <EditPanel key={`e${slot.slot}${item.text}`} slot={slot} item={item} onBack={back} onCancel={sheet} onDone={() => finished('Equipado', slot.slot)} />;
  else {
    const place = placeName(slot), t = item && titles(item, names);
    const ok = done && <div className="notice ok" id="done"><p>{done}</p><Btn onClick={() => void actions.undo().then(fine => { if (fine) { setDone(''); say('Desfeito.'); } })}>Desfazer</Btn></div>;
    panel = item && t ? <Panel key="sheet" focusKey={`${slot.slot}|${pick?.rune ?? ''}|${mode.at}`} onBack={back} rarity={rarityClass(item.rarity)} title={<Text of={t.title} />} base={t.base ? <Text of={t.base} /> : undefined}
      footer={<><Btn onClick={() => onTrade(item)}>Buscar no Trade</Btn><Btn onClick={() => setMode({ at: 'swap' })}>Trocar ou tirar</Btn><Btn kind="primary" onClick={() => setMode({ at: 'edit' })}>{hasDraft(slot.slot, item) ? 'Continuar edição' : 'Editar'}</Btn></>}>
      {ok}<div className="poe"><Ficha key={`${slot.slot}${pick?.rune}`} item={item} place={place} panel={{ rune: pick?.rune ?? null, closeRune: () => setPick({ slot: slot.slot, rune: null }), editRune: () => setMode({ at: 'edit' }) }} /></div></Panel>
      : <Panel key="sheet" focusKey={`${slot.slot}|empty`} pad onBack={back} title={place} base="Nenhum item aqui" footer={<><Btn disabled={!slot.options.length} onClick={() => setMode({ at: 'swap' })}>Escolher da build</Btn><Btn onClick={() => setMode({ at: 'create' })}>Criar do zero</Btn><Btn kind="primary" onClick={() => paste('')}>Colar outro item</Btn></>}>
        {ok}<p>Este espaço está vazio. Cole um item para equipar.</p></Panel>;
  }
  const sets = ['I', 'II', 'III'].slice(0, build.weaponSets);
  return <CardProvider><main id="main" className={mode.at === 'edit' || mode.at === 'make' ? 'editing' : undefined}>
    <Lateral of={frame.res} build={build} was={was} busy={busy} />
    <div id="mid" tabIndex={-1}>
      <div className="tools">{frame.toggle}
        {sets.length > 1 && <div className="seg" id="sets" role="group" aria-label="Conjunto de armas"><span className="cap">Conjunto de armas</span>{sets.map((s, i) => <button key={s} type="button" disabled={busy} aria-pressed={build.weaponSet === i + 1} onClick={() => void setWeapon(i + 1)}>{s}</button>)}</div>}
        <span className="push acts"><Btn onClick={() => paste('')}>Colar outro item</Btn></span></div>
      {build.calcWeaponSet && build.calcWeaponSet !== build.weaponSet ? <p className="cap">A habilidade principal só usa o conjunto {sets[build.calcWeaponSet - 1]}. Os números são desse conjunto.</p> : null}
      <Inventario build={build} selected={mode.at === 'paste' ? null : pick} onPick={choose} onTrade={name => { const i = findSlot(build, name)?.item; if (i) onTrade(i); }} />
    </div>{panel}</main></CardProvider>;
}
