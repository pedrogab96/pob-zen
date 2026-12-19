// The window to choose gems. Several can be marked, of any kind and search, and they enter together as one change.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { engine } from '../bridge/engine';
import type { BuildState, GemOption } from '../bridge/types';
import { actions, getStore, notice } from '../builds/store';
import type { GemBook, GemKind } from '../common/catalog';
import type { Names } from '../common/names';
import { Btn, Text, say } from '../common/widgets';
import { changeText } from '../common/panel';
import { knownSkills } from '../summary/Summary';
import { KIND, KINDS, find, groupAt, groupName, needsText, optionsOf, previewRows, skillsOf, type Option, type Place, type PreviewRow } from './gem';
import { GemEffect, GemPic, PreviewList } from './parts';

const count = (n: number) => `${n} ${n === 1 ? 'gema' : 'gemas'}`;
const skillsFirst = (list: Option[]) => [...list].sort((a, b) => Number(a.kind === 'support') - Number(b.kind === 'support'));

interface RowProps { o: Option; i: number; book: GemBook | null; current: boolean; marked: boolean; many: boolean; note: string; onPick(i: number, tick: boolean): void; onTwice(): void }
const Row = memo(function Row({ o, i, book, current, marked, many, note, onPick, onTwice }: RowProps) {
  const inside = note === 'No grupo';
  return <div role="option" id={'gm' + i} aria-selected={many ? marked : current} className={`${note ? 'off' : ''}${current ? ' cur' : ''}`} onClick={e => onPick(i, !!(e.target as HTMLElement).closest('.tick'))} onDoubleClick={many ? undefined : onTwice}>
    {many && <span className={`tick${inside ? ' none' : ''}`} aria-hidden="true" title={inside ? undefined : 'Marcar para adicionar'}><i /></span>}<GemPic of={o.gem} book={book} />
    <span className="nm"><b lang={o.said.en ? 'en' : undefined}>{o.said.text}</b><span className="cap" lang="en">{o.description ?? o.tags.join(', ')}</span></span>{note && <span className="cap">{note}</span>}</div>;
});

interface Props { build: BuildState; book: GemBook | null; names: Names; start: number; replacing?: number; onAdded(at: Place): void; onClose(changed: boolean): void }
export function Selector({ build, book, names, start, replacing, onAdded, onClose }: Props) {
  const many = replacing === undefined, [target, setTarget] = useState(start), group = groupAt(build, target), [old] = useState(() => (many ? undefined : group?.gems.find(x => x.index === replacing)));
  const skills = skillsOf(group), creating = !target, skillNames = skills.length > 2 ? 'alguma habilidade do grupo' : skills.map(x => names.gem(x.name).text).join(' ou ');
  const [kind, setKind] = useState<GemKind>(() => (old ? (old.support ? 'support' : book?.(old).kind ?? 'active') : skills.length ? 'support' : 'active'));
  const [reply, setReply] = useState<{ list: GemOption[]; checked: boolean } | null>(null), [fail, setFail] = useState(''), [loads, setLoads] = useState(0);
  const [search, setSearch] = useState(''), [only, setOnly] = useState(true), [at, setAt] = useState(0), [marks, setMarks] = useState<Option[]>([]);
  const [steps, setSteps] = useState<{ options: Option[]; first: boolean }[]>([]), [busy, setBusy] = useState<'add' | 'undo' | null>(null), [said, setSaid] = useState<{ text: string; bad?: boolean }>({ text: '' });
  const dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null), box = useRef<HTMLInputElement>(null), detail = useRef<HTMLElement>(null), undoBtn = useRef<HTMLButtonElement>(null), changed = useRef(false);

  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null, window = dialog.current!;
    window.showModal(); box.current!.focus();
    return () => { window.close(); if (opener?.isConnected) opener.focus(); }; // closed first: behind an open window nothing takes the focus
  }, []);
  useEffect(() => {
    let on = true;
    setReply(null); setFail('');
    engine.ask('gem_options', { group: target }, { quiet: true }).then(r => { if (on) setReply(r); }, (e: Error) => { if (on) setFail(e.message || 'O motor reiniciou. Tente de novo.'); });
    return () => { on = false; };
  }, [target, loads]);

  const checked = !!reply?.checked, judge = kind === 'support' && checked;
  const options = useMemo(() => (reply && book ? optionsOf(reply.list, book, names) : null), [reply, book, names]);
  const shown = useMemo(() => (options ? find(options, { kind, search, checked, only }) : []), [options, kind, search, checked, only]);
  const has = useMemo(() => new Set(group?.gems.map(x => x.id)), [group]), here = Math.max(0, Math.min(at, shown.length - 1)), current = shown[here];
  const note = (o: Option) => (has.has(o.gem.id) ? 'No grupo' : o.gem.unsupported ? 'Sem cálculo' : o.kind === 'support' && checked && !o.gem.fits ? 'Não serve' : '');
  const isMarked = (o: Option) => marks.some(m => m.gem.id === o.gem.id);
  const kinds: GemKind[] = old ? (old.support ? ['support'] : ['active', 'spirit']) : creating ? ['active', 'spirit'] : ['support', 'active', 'spirit'];

  const top = () => { setAt(0); if (list.current) list.current.scrollTop = 0; };
  const look = (text: string, k = kind) => { setSearch(text); setKind(k); top(); };
  const move = (i: number) => { const n = Math.max(0, Math.min(i, shown.length - 1)); setAt(n); document.getElementById('gm' + n)?.scrollIntoView({ block: 'nearest' }); };
  useEffect(() => { if (detail.current) detail.current.scrollTop = 0; }, [current?.gem.id]);
  const toggle = (o?: Option) => {
    if (!o || busy || has.has(o.gem.id)) return;
    setSaid({ text: '' }); setMarks(m => (m.some(x => x.gem.id === o.gem.id) ? m.filter(x => x.gem.id !== o.gem.id) : [...m, o]));
  };
  const close = () => { if (!busy) onClose(changed.current); };

  // Skills enter before supports. With nothing marked, the gem shown at the right enters.
  const chosen = skillsFirst(marks.length ? marks : current && !has.has(current.gem.id) ? [current] : []);
  const put = async () => {
    if (busy || !options || !chosen.length) return;
    const list = chosen.map(o => o.said.text).join(', '), first = creating, ids = chosen.map(o => o.gem.id), word = ids.length > 1 ? count(ids.length) + ' adicionadas' : 'Gema adicionada';
    setBusy('add'); setSaid({ text: '' });
    const wrong = old ? await actions.change(`Troca: ${names.gem(old.name).text} por ${list}`, 'gem_replace', { group: target, gem: replacing!, id: ids[0]! })
      : await actions.change(`${word}: ${list}`, 'gem_add', { group: target, ids });
    setBusy(null);
    if (wrong !== null) { notice(''); setSaid({ text: wrong, bad: true }); box.current?.focus(); return; } // the message is here: this window covers the screen
    const now = getStore().current!.gemSelection;
    changed.current = true; setMarks([]);
    if (now) onAdded(now);
    say(changeText(old ? 'Gema trocada' : word));
    if (old || (first && ids.length > 1)) { onClose(true); return; }
    setSteps(s => [...s, { options: chosen, first }]);
    if (first && now) { setTarget(now.group); look('', 'support'); } else if (chosen.some(o => o.kind !== 'support')) setLoads(n => n + 1);
    setSaid({ text: first ? `Habilidade criada: ${list}. Agora escolha os suportes.` : `${word}: ${list}` });
    box.current?.focus(); box.current?.select();
  };
  const undo = async () => {
    const step = steps.at(-1);
    if (busy || !step) return;
    setBusy('undo'); setSaid({ text: '' });
    const fine = await actions.undo();
    setBusy(null);
    if (!fine) { setSaid({ text: getStore().notice?.text || 'Não consegui desfazer. Tente de novo.', bad: true }); notice(''); return; }
    setSteps(s => s.slice(0, -1)); changed.current = steps.length > 1; // all undone: closing goes back to where the person was
    if (step.first) { setTarget(0); look('', 'active'); } else if (step.options.some(o => o.kind !== 'support')) setLoads(n => n + 1);
    setSaid({ text: `${step.options.length > 1 ? count(step.options.length) + ' retiradas' : 'Gema retirada'}: ${step.options.map(o => o.said.text).join(', ')}` });
    if (steps.length < 2) box.current?.focus(); else undoBtn.current?.focus();
  };

  // The numbers with the marked gems and the one shown. It waits a moment, so walking through the list asks nothing.
  const withShown = !!current && !isMarked(current) && !['No grupo', 'Não serve'].includes(note(current)), tested = skillsFirst(withShown ? [...marks, current] : marks);
  const testKey = busy || !options || !tested.length ? '' : [target, ...tested.map(o => o.gem.id)].join('|');
  const [preview, setPreview] = useState<{ key: string; build: BuildState; rows: PreviewRow[] | null; minion?: boolean }>();
  useEffect(() => {
    if (!testKey) return;
    let on = true;
    const timer = setTimeout(() => {
      const before = old && !old.support ? [old] : tested.some(o => o.kind === 'support') ? skills : [];
      const touched = [...new Set([...before.map(x => x.name), ...tested.filter(o => o.kind !== 'support').map(o => o.gem.name)])];
      engine.ask('gem_preview', { group: target, gem: replacing, ids: tested.map(o => o.gem.id) }, { quiet: true }).then(
        p => { if (on) setPreview({ key: testKey, build, rows: previewRows(build, knownSkills(build.xml), p, touched, names), minion: !!p.minion }); },
        () => { if (on) setPreview({ key: testKey, build, rows: null }); });
    }, 350);
    return () => { on = false; clearTimeout(timer); };
  }, [testKey, build]); // testKey says everything that matters about the gems
  const result = preview?.key === testKey && preview.build === build ? preview : undefined, others = marks.length - (current && isMarked(current) ? 1 : 0);
  const heading = old ? 'Com a troca' : !others ? 'Com esta gema' : withShown ? `Com esta e ${marks.length === 1 ? 'a marcada' : `as ${marks.length} marcadas`}` : marks.length === 1 ? 'Com a gema marcada' : `Com as ${marks.length} marcadas`;

  const keys = (e: KeyboardEvent) => {
    const page = Math.max(1, Math.floor((list.current?.clientHeight ?? 300) / 50) - 1), to = ({ ArrowDown: here + 1, ArrowUp: here - 1, PageDown: here + page, PageUp: here - page } as Record<string, number>)[e.key];
    if (to !== undefined) { e.preventDefault(); move(to); }
    else if ((e.key === 'Home' || e.key === 'End') && e.ctrlKey) { e.preventDefault(); move(e.key === 'Home' ? 0 : shown.length - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (many && !e.ctrlKey) toggle(current); else void put(); }
  };
  // Stable functions: moving in the list draws again two rows, not hundreds.
  const live = useRef({ move, toggle, put, shown });
  useEffect(() => { live.current = { move, toggle, put, shown }; });
  const pick = useCallback((i: number, tick: boolean) => { const l = live.current; l.move(i); if (tick) l.toggle(l.shown[i]); box.current?.focus(); }, []);
  const twice = useCallback(() => void live.current.put(), []);

  const n = marks.length, inside = current && !n && has.has(current.gem.id);
  const main = busy === 'add' ? <><span className="spin" aria-hidden="true" />{old ? 'Trocando…' : 'Adicionando…'}</> : inside ? 'Já está no grupo' : old ? 'Trocar por esta'
    : creating ? (n > 1 ? `Criar ${n} habilidades` : n ? 'Criar habilidade' : 'Criar com esta habilidade') : n ? `Adicionar ${count(n)}` : 'Adicionar esta gema';
  let empty: ReactNode = null;
  if (fail) empty = <div className="listempty" role="alert"><p>{fail}</p><Btn onClick={() => setLoads(x => x + 1)}>Tentar de novo</Btn></div>;
  else if (!options) empty = <div className="listempty"><span className="spin" aria-hidden="true" /> Buscando as gemas no motor…</div>;
  else if (!shown.length) empty = <div className="listempty"><p>{judge && only ? `Nenhum suporte que sirva em ${skillNames} com essa busca.` : 'Nenhuma gema encontrada.'}</p>{search && <Btn onClick={() => { look(''); box.current?.focus(); }}>Limpar busca</Btn>}</div>;

  const about = (o: Option) => {
    const why = note(o), needs = needsText(o.gem.requirements), tags = o.tags.filter(t => t !== 'Support');
    return <><div className="gm-head"><GemPic of={o.gem} book={book} big /><div><h3><Text of={o.said} /></h3>{!o.said.en && <p className="cap" lang="en">{o.gem.name}</p>}<p className="cap">{KIND[o.kind]}{!!tags.length && <span lang="en"> · {tags.join(', ')}</span>}</p></div></div>
      {many && why !== 'No grupo' && <Btn className="gm-mark" aria-pressed={isMarked(o)} disabled={!!busy} onClick={() => toggle(o)}>{isMarked(o) ? '✓ Marcada para adicionar' : 'Marcar para adicionar'}</Btn>}
      {why === 'Não serve' ? <p className="warn">O motor diz que nenhuma habilidade deste grupo aceita este suporte.</p> : o.gem.unsupported && <p className="warn">O motor ainda não calcula esta gema.</p>}
      {old && why !== 'No grupo' && <p className="cap">A qualidade é mantida e o nível se ajusta à nova gema.</p>}
      {testKey && <div className="gm-sim" aria-live="polite"><h4>{heading}</h4>{!result ? <p className="cap">Calculando…</p> : !result.rows ? <p className="cap">Não deu para calcular agora.</p>
        : <>{result.rows.length ? <PreviewList rows={result.rows} /> : <p className="cap">{result.minion ? 'EHP não muda.' : 'Dano e EHP não mudam.'}</p>}{result.minion && <p className="cap">O dano de minion só aparece depois de usar.</p>}</>}</div>}
      <p lang={o.description ? 'en' : undefined}>{o.description ?? 'O jogo não traz descrição para esta gema.'}</p>
      <GemEffect gemKey={book?.(o.gem).key} level={o.gem.level} title={o.kind === 'support' ? 'Efeito' : `Efeito no nível ${o.gem.level}`} />
      <p className="cap">{needs ? `Pede ${needs}.` : o.kind === 'support' ? 'Sem requisito próprio.' : `Entra no nível ${o.gem.level}, sem requisitos.`}</p></>;
  };
  return <dialog className="pick gm" ref={dialog} aria-labelledby="gmT" onCancel={e => { e.preventDefault(); close(); }} onMouseDown={e => { if (e.target === dialog.current) { e.preventDefault(); if (!n) close(); } }}
    onKeyDown={e => { e.stopPropagation(); if (e.key !== 'Escape') return; e.preventDefault(); if (e.target === box.current && search) look(''); else close(); }}>
    <div className="pick-in"><header><h2 id="gmT">{old ? 'Trocar ' + names.gem(old.name).text : creating ? 'Nova habilidade' : 'Adicionar em ' + groupName(group, names)}</h2></header>
      <div className="gm-find"><input className="input" id="gmQ" ref={box} role="combobox" aria-expanded="true" aria-controls="gmList" aria-autocomplete="list" aria-activedescendant={current ? 'gm' + here : undefined} autoComplete="off" spellCheck={false} aria-label="Buscar gema" placeholder="Nome, efeito ou etiqueta"
        title={many ? 'Enter marca a gema, Ctrl+Enter adiciona' : 'Enter troca pela gema escolhida'} value={search} onChange={e => look(e.target.value)} onKeyDown={keys} />
        {kinds.length > 1 && <div className="seg" role="group" aria-label="Tipo de gema">{kinds.map(k => <button type="button" key={k} aria-pressed={k === kind} onClick={() => look(search, k)}>{KINDS[k]}</button>)}</div>}
        {judge && <label className="chk"><input type="checkbox" checked={only} onChange={e => { setOnly(e.target.checked); top(); }} /><span>Só os que servem em {skillNames}</span></label>}
        <span className="cap" role="status">{options && count(shown.length)}</span></div>
      {options && kind === 'support' && !checked && <p className="cap gm-note">Este grupo não tem habilidade calculada, então o motor só confirma se o suporte serve depois que ele entra.</p>}
      <div className="gm-body"><div className="listbox" id="gmList" ref={list} role="listbox" aria-label="Gemas" aria-multiselectable={many || undefined} aria-busy={!options && !fail} onMouseDown={e => { if ((e.target as HTMLElement).closest('[role=option]')) e.preventDefault(); }}>
        {empty ?? shown.map((o, i) => <Row key={o.gem.id} o={o} i={i} book={book} current={i === here} marked={isMarked(o)} many={many} note={note(o)} onPick={pick} onTwice={twice} />)}</div>
        <aside className="gm-detail" ref={detail} aria-label="Detalhes da gema" tabIndex={0}>{current ? about(current) : options && <p className="cap">Escolha uma gema na lista.</p>}</aside></div>
      {!!n && <div className="gm-tray"><span className="cap">{count(n)}{n === 1 ? ' marcada' : ' marcadas'}</span><ul aria-label="Gemas marcadas">{marks.map(o => <li key={o.gem.id}><GemPic of={o.gem} book={book} /><Text of={o.said} /><Btn kind="ghost" disabled={!!busy} title="Desmarcar" aria-label={'Desmarcar ' + o.said.text} onClick={() => { toggle(o); box.current?.focus(); }}>×</Btn></li>)}</ul>
        {n > 1 && <Btn kind="ghost" disabled={!!busy} onClick={() => { setMarks([]); box.current?.focus(); }}>Limpar</Btn>}</div>}
      <footer className="gm-foot"><p className={`gm-said${said.bad ? ' err' : said.text ? ' ok' : ''}`} role="status">{said.text}</p>{many && <Btn ref={undoBtn} disabled={!!busy || !steps.length} onClick={() => void undo()}>{busy === 'undo' ? 'Desfazendo…' : 'Desfazer'}</Btn>}
        <Btn disabled={!!busy} onClick={close}>{old ? 'Cancelar' : steps.length ? 'Concluir' : 'Fechar'}</Btn><Btn kind="primary" id="gmAdd" disabled={!!busy || !options || !chosen.length} onClick={() => void put()}>{main}</Btn></footer></div></dialog>;
}
