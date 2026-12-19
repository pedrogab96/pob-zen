// The Gems screen: one card per skill with its supports below, and the chosen gem at the right.
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { BuildState, Gem, SkillDamage, SkillGroup } from '../bridge/types';
import { actions, getStore } from '../builds/store';
import type { GemBook } from '../common/catalog';
import { useNames, type Names } from '../common/names';
import { formatNumber } from '../common/numbers';
import { Btn, Text, say } from '../common/widgets';
import { Lateral, Panel, changeText, isNarrow, useFrame } from '../common/panel';
import { useSkills } from '../summary/Summary';
import { NumField, Stepper, keyFor, useDrafts, type Drafts } from './fields';
import { KIND, gemAt, groupAt, groupName, issue, needsText, settle, skillsOf, sourceName, type Place } from './gem';
import { GemEffect, GemPic, useGems } from './parts';
import { Selector } from './Selector';

const Main = () => <span className="chip" title="Conta no dano principal do resumo">Em cálculo</span>;
interface Shared {
  build: BuildState; names: Names; book: GemBook | null; drafts: Drafts; at: Place | null; damage: SkillDamage[]; stale: boolean;
  select(at: Place): void; remove(group: SkillGroup, gem: Gem): void; add(group: SkillGroup | null): void;
}
interface Of { group: SkillGroup; gem: Gem; s: Shared }

function Requirements({ build }: { build: BuildState }) {
  const of = build.gemRequirements;
  if (!of) return <p className="cap">O motor não informou os requisitos das gemas.</p>;
  if (of.ignored) return <p className="cap">Os requisitos de atributos são ignorados nesta build.</p>;
  return <div className="reqs" role="group" aria-label="Requisitos das gemas"><span className="cap">As gemas pedem</span>{of.attributes.map(a => <span key={a.name} title={a.sources.join('\n')}>
    <span lang="en">{a.name}</span><b>{formatNumber(a.required, 0)}</b><span className={`cap ${a.met ? 'better' : 'worse'}`}>{a.met ? '✓ atendido' : `falta ${formatNumber(Math.max(0, a.required - (build.attributes?.[a.name] ?? 0)), 0)}`}</span></span>)}</div>;
}

function Damage({ gem, s }: { gem: Gem; s: Shared }) {
  const rows = s.damage.filter(d => d.name === gem.name), places = s.build.skillGroups.filter(g => g.enabled && g.gems.some(x => !x.support && x.enabled && x.name === gem.name)).length;
  if (!gem.enabled) return null;
  return <>{rows.map((d, i) => <p className={`gem-dmg${s.stale ? ' stale' : ''}`} key={i}><span>Dano{d.skillPart ? ` (${d.skillPart})` : ''}</span><b>{d.text}</b>{(d.count ?? 1) > 1 && <span>×{d.count}</span>}{d.source && <small>via <Text of={s.names.gem(d.source)} /></small>}</p>)}
    {rows.length > 1 && places > 1 && <span className="cap">Esta habilidade está em {places} grupos. O motor não diz de qual é cada dano.</span>}</>;
}

const chosen = ({ group, gem, s }: Of) => s.at?.group === group.index && s.at.gem === gem.index;
const look = (of: Of) => (chosen(of) ? ' on' : '') + (of.gem.enabled ? '' : ' dis');
function GemName({ className, ...of }: Of & { className: string }) {
  const { group, gem, s } = of, name = s.names.gem(gem.name);
  return <button type="button" className={className} lang={name.en ? 'en' : undefined} data-k={`${group.index}:${gem.index}`} aria-pressed={chosen(of)} aria-controls="det" title={s.book?.(gem).description} onClick={() => s.select({ group: group.index, gem: gem.index })}>{name.text}</button>;
}
const Remove = ({ group, gem, s }: Of) => (gem.readOnly ? <span /> : <Btn kind="ghost" className="gem-x" title="Remover" aria-label={`Remover ${s.names.gem(gem.name).text} de ${groupName(group, s.names)}`} onClick={() => s.remove(group, gem)}>×</Btn>);

function Active(of: Of) {
  const { group, gem, s } = of, field = { at: keyFor(group, gem), gem, name: s.names.gem(gem.name).text, drafts: s.drafts }, problem = issue(gem), source = sourceName(group);
  return <div className={'gem' + look(of)}><GemPic of={gem} book={s.book} /><GemName {...of} className="gem-n" /><Remove {...of} />
    {gem.readOnly ? <span className="cap">Nível {gem.level}, concedida por <Text of={{ ...source, text: source.en ? source.text.split(',')[0]! : source.text }} /></span>
      : <div className="lvq"><label>Nível<NumField {...field} f="level" /></label><label>Qualidade<NumField {...field} f="quality" />%</label></div>}
    {problem && <span className="cap warn">{problem}</span>}<Damage gem={gem} s={s} /></div>;
}
function Support(of: Of) {
  const problem = issue(of.gem);
  return <div className={'sup' + look(of)}><GemPic of={of.gem} book={of.s.book} /><GemName {...of} className="sup-n" />{problem && <span className="cap warn">{problem}</span>}<Remove {...of} /></div>;
}
function Card({ group, s }: { group: SkillGroup; s: Shared }) {
  const skills = skillsOf(group), supports = group.gems.filter(x => x.support), name = groupName(group, s.names), what = skills.length ? 'suporte' : 'habilidade';
  return <article className={`skill${group.main ? ' main' : ''}${group.enabled ? '' : ' off'}`} aria-label={name}>
    {(group.main || !group.enabled || group.label) && <p className="cap skill-top">{group.label && group.label + ' '}{group.main && <Main />}{!group.enabled && ' Grupo desativado'}</p>}
    {skills.map(x => <Active key={x.index + x.id} group={group} gem={x} s={s} />)}
    {!skills.length && <p className="cap">{supports.length ? 'Só suportes, sem habilidade.' : 'Grupo vazio. Escolha uma habilidade para usar este grupo.'}</p>}
    <ul className="supports" aria-label={'Suportes de ' + name}>{supports.map(x => <li key={x.index + x.id}><Support group={group} gem={x} s={s} /></li>)}
      <li><button type="button" className="sup empty" data-add={group.index} aria-haspopup="dialog" aria-label={`Adicionar ${what} em ${name}`} onClick={() => s.add(group)}>＋ Adicionar {what}</button></li></ul></article>;
}

interface DetailProps { s: Shared; focusKey: string; onBack(): void; onToggle(group: SkillGroup, gem: Gem, on: boolean): void; onSwap(group: SkillGroup, gem: Gem): void }
function Detail({ s, focusKey, onBack, onToggle, onSwap }: DetailProps) {
  const group = s.at ? groupAt(s.build, s.at.group) : undefined, gem = gemAt(s.build, s.at), at = group && gem && keyFor(group, gem);
  useEffect(() => { const body = document.querySelector('#det .body'); if (body) body.scrollTop = 0; }, [at]);
  if (!group || !gem || !at) return <Panel focusKey={focusKey} pad title="Detalhes" onBack={onBack}><p>{group ? 'Este grupo está vazio.' : 'Escolha uma gema para ver os detalhes.'}</p></Panel>;
  const name = s.names.gem(gem.name), info = s.book?.(gem), needs = needsText(gem.requirements), plain = gem.support && gem.level === 1 && !gem.quality, source = sourceName(group);
  const field = { at, gem, name: name.text, drafts: s.drafts };
  return <Panel focusKey={focusKey} pad rarity="skill-gem" onBack={onBack} title={<Text of={name} />} base={gem.support ? `Suporte de ${groupName(group, s.names)}` : KIND[info?.kind ?? 'active']}
    footer={gem.readOnly ? undefined : <><Btn onClick={() => s.remove(group, gem)}>Remover</Btn><Btn kind="primary" id="swapBtn" aria-haspopup="dialog" onClick={() => onSwap(group, gem)}>Trocar</Btn></>}>
    <div id="gemDetails"><div className="f-top"><GemPic of={gem} book={s.book} big /><div>{!name.en && <p lang="en">{gem.name}</p>}{!!info?.tags.length && <p className="cap" lang="en">{info.tags.join(', ')}</p>}{group.main && <p className="cap"><Main /></p>}</div></div>
      {gem.readOnly ? <div className="notice info"><p>Habilidade concedida por <strong><Text of={source} /></strong>. Para mudar, altere a origem dela.</p></div>
        : <div className="f-set">{!plain && <><Stepper {...field} f="level" /><Stepper {...field} f="quality" /></>}<label className="chk"><input type="checkbox" checked={gem.enabled} onChange={e => onToggle(group, gem, e.target.checked)} />Ativada na build</label></div>}
      {!group.enabled && <p className="warn">Este grupo está desativado na build.</p>}{!gem.enabled && <p className="warn">Esta gema está desativada na build.</p>}{gem.error && <p className="warn" lang="en">{gem.error}</p>}{gem.unsupported && <p className="warn">O motor atual não calcula esta habilidade.</p>}
      {info && <p lang={info.description ? 'en' : undefined}>{info.description ?? 'O jogo não traz descrição para esta gema.'}</p>}
      <GemEffect gemKey={info?.key} level={gem.level} title={gem.support ? 'Efeito' : `Efeito no nível ${gem.level} da gema, sem os bônus da build`} />
      <p className="cap">{needs ? `Pede ${needs}.` : 'Sem requisito próprio.'}</p></div></Panel>;
}

let kept: { opened: number; at: Place | null } = { opened: -1, at: null }; // coming back to this area finds the same gem chosen
export function Gems({ build, was, busy, opened }: { build: BuildState; was: BuildState | null; busy: boolean; opened: number }) {
  const names = useNames(), book = useGems(), frame = useFrame(), [asked, setAsked] = useState(() => (kept.opened === opened ? kept.at : null)), [looks, setLooks] = useState(0);
  const [picking, setPicking] = useState<{ group: number; gem?: number } | null>(null), at = useMemo(() => settle(build, asked), [build, asked]);
  const skills = useSkills(build, true), last = useRef<SkillDamage[]>([]), damage = Array.isArray(skills) ? skills : skills ? [] : last.current; // while it calculates, the last damage stays, dimmed
  useEffect(() => { if (Array.isArray(skills)) last.current = skills; }, [skills]);
  useLayoutEffect(() => { kept = { opened, at }; }, [opened, at]);
  const nameOf = useCallback((x: Gem) => names.gem(x.name).text, [names]), drafts = useDrafts(opened, nameOf);

  const focusGem = () => requestAnimationFrame(() => {
    if (document.body.classList.contains('see-det')) { document.getElementById('dTitle')?.focus(); return; }
    const find = (q: string) => document.querySelector<HTMLElement>('#mid ' + q), now = kept.at;
    ((now && (find(`[data-k="${now.group}:${now.gem}"]`) ?? find(`[data-add="${now.group}"]`))) || document.getElementById('newSkill'))?.focus();
  });
  const [back, goBack] = useReducer((n: number) => n + 1, 0); // after the change is drawn and the window is closed, the focus goes to the gem
  useEffect(() => { if (back) focusGem(); }, [back]);
  // One change at a time, after what is still being typed.
  const act = async (label: string, command: 'gem_remove' | 'gem_update', data: { group: number; gem: number; enabled?: boolean }) => {
    await drafts.settle();
    if (await actions.change(label, command, data) !== null) return;
    if (command === 'gem_remove') { setAsked(getStore().current!.gemSelection ?? { group: data.group, gem: data.gem }); goBack(); }
    say(changeText(label));
  };
  const pick = (group: number, gem?: number) => void drafts.settle().then(() => setPicking({ group, gem }));
  const s: Shared = {
    build, names, book, drafts, at, damage, stale: skills === null,
    select(to) { setAsked(to); if (isNarrow()) { frame.openDetail(); setLooks(n => n + 1); } },
    remove(group, gem) { drafts.drop(keyFor(group, gem)); void act(`Gema removida: ${nameOf(gem)}`, 'gem_remove', { group: group.index, gem: gem.index }); },
    add: group => pick(group?.index ?? 0),
  };
  return <main id="main"><Lateral of={frame.summary} build={build} was={was} busy={busy} />
    <div id="mid" tabIndex={-1} aria-busy={busy}><div className="tools">{frame.toggle}<Requirements build={build} /><span className="push"><Btn id="newSkill" aria-haspopup="dialog" onClick={() => s.add(null)}>Adicionar habilidade</Btn></span></div>
      {build.skillGroups.length ? <div className="skills">{build.skillGroups.map(g => <Card key={g.index} group={g} s={s} />)}</div> : <div className="stage"><p>Esta build ainda não tem gemas. Use “Adicionar habilidade” para começar.</p></div>}</div>
    <Detail s={s} focusKey={String(looks)} onBack={() => frame.closeDetail(focusGem)} onSwap={(g, x) => pick(g.index, x.index)}
      onToggle={(g, x, on) => void act(`Gema ${on ? 'ativada' : 'desativada'}: ${nameOf(x)}`, 'gem_update', { group: g.index, gem: x.index, enabled: on })} />
    {picking && <Selector build={build} book={book} names={names} start={picking.group} replacing={picking.gem} onAdded={setAsked} onClose={changed => { setPicking(null); if (changed) goBack(); }} />}</main>;
}
