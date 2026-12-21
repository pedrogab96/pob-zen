import { useEffect, useState } from 'react';
import { engine } from '../bridge/engine';
import type { BuildState, NumberRow, SkillDamage } from '../bridge/types';
import { actions, getStore } from '../builds/store';
import { gemImage } from '../common/catalog';
import { useNames, type Names } from '../common/names';
import { difference, formatNumber } from '../common/numbers';
import { Art, Num } from '../common/widgets';
import { CONDITIONS, DAMAGE_TYPES, ENEMIES, LABELS, RESERVES, translateInfo } from '../common/texts';

type Skills = SkillDamage[];
export type Reading = Pick<NumberRow, 'n' | 'text' | 'lowerIsBetter' | 'suffix'> & { decimals?: number };

export function Changed({ now, was }: { now?: Reading | null; was?: Reading | null }) {
  const d = difference(now, was);
  if (!d || !was) return null;
  const word = d.className && (now?.lowerIsBetter ? { better: 'melhora', worse: 'piora' } : { better: 'ganho', worse: 'perda' })[d.className];
  return <span className={`chg ${d.className || 'na'}`}>{d.text}{word && ' ' + word}</span>;
}

// The damage of every skill comes in a second, quiet request, shared by whoever shows it. An answer that arrives when another build is open is thrown away.
const known = new Map<string, Skills>(), asking = new Map<string, Promise<Skills | null>>();
export const knownSkills = (xml: string) => known.get(xml);
function askSkills(xml: string) {
  let request = asking.get(xml);
  if (!request) {
    request = engine.ask('skill_damage', {}, { quiet: true }).then(r => {
      if (getStore().current?.xml !== xml) return null;
      if (known.size > 20) known.delete(known.keys().next().value!);
      known.set(xml, r.skills);
      return r.skills;
    }).finally(() => asking.delete(xml));
    asking.set(xml, request);
  }
  return request;
}
export function useSkills(build: BuildState, open: boolean): Skills | 'error' | null {
  const [, refresh] = useState(0), [failed, setFailed] = useState('');
  useEffect(() => {
    if (!open || known.has(build.xml)) return; // the engine answers one request at a time: a closed list does not use its time
    let on = true;
    askSkills(build.xml).then(() => { if (on) refresh(n => n + 1); }, () => { if (on) setFailed(build.xml); });
    return () => { on = false; };
  }, [build, open]);
  return known.get(build.xml) ?? (failed === build.xml ? 'error' : null);
}

export const keyOf = (s: Skills[number]) => `${s.name}|${s.skillPart ?? ''}|${s.source ?? ''}`;
function SkillList({ skills, before, names }: { skills: Skills | 'error' | null; before?: Skills; names: Names }) {
  if (skills === 'error') return <p className="cap">Não consegui calcular agora.</p>;
  if (!skills) return <p className="cap">Calculando…</p>;
  if (!skills.length) return <p className="cap">Nenhuma skill desta build causa dano.</p>;
  const gone = before?.filter(a => !skills.some(b => keyOf(a) === keyOf(b))) ?? [];
  return <ul>{[...skills, ...gone].map((k, i) => {
    const lost = gone.includes(k), old = before?.find(a => keyOf(a) === keyOf(k)), name = names.gem(k.name), via = k.source ? names.gem(k.source) : null;
    return <li key={keyOf(k) + i}>
      <Art load={gemImage} of={k.name} /><span lang={name.en ? 'en' : undefined}>{name.text}{k.skillPart ? ` (${k.skillPart})` : ''}{(k.count ?? 1) > 1 ? ` ×${k.count}` : ''}</span>
      <b>{lost ? 'não há' : k.text}</b>{via && <small>via <span lang={via.en ? 'en' : undefined}>{via.text}</span></small>}
      {old && !lost && <Changed now={{ ...k, decimals: 1 }} was={{ ...old, decimals: 1 }} />}</li>;
  })}</ul>;
}

function Protection({ text }: { text: string }) {
  const [, value, rest] = text.match(/^(\S+) \((.+)\)$/) ?? [null, text, undefined];
  return rest === 'Immune' ? <>imune</> : <>{value}{rest && <small>{rest} sobra</small>}</>;
}

// Same lists as the engine's "Main Skill": the gem group that counts for the damage, and which skill of the group when it has more than one.
function MainSkill({ build }: { build: BuildState }) {
  const groups = build.skillGroups.filter(g => g.gems.length && g.enabled && g.source !== 'Default Attack');
  const main = build.skillGroups.find(g => g.main);
  if (!groups.length) return null;
  const nameOf = (g: BuildState['skillGroups'][number]) => g.title || g.label || `Grupo ${g.index}`;
  return <div className="field main-skill"><label htmlFor="mainSkill">Habilidade principal</label>
    <select id="mainSkill" className="input" value={main?.index ?? ''} onChange={e => { const g = groups.find(x => x.index === Number(e.target.value)); if (g) void actions.change(`Habilidade principal: ${nameOf(g)}`, 'main_skill', { group: g.index }); }}>
      {!main || !groups.includes(main) ? <option value="" disabled>Escolha uma habilidade</option> : null}
      {groups.map(g => <option key={g.index} value={g.index}>{nameOf(g)}</option>)}
    </select>
    {main?.actives && main.actives.length > 1 && <select className="input" aria-label="Habilidade do grupo" value={main.activeIndex ?? 1} onChange={e => void actions.change(`Habilidade do grupo: ${main.actives![Number(e.target.value) - 1]}`, 'main_skill', { group: main.index, skill: Number(e.target.value) })}>
      {main.actives.map((a, i) => <option key={i} value={i + 1}>{a}</option>)}
    </select>}
  </div>;
}

let keptOpen = true; // closed by the person, it stays closed
export function Summary({ build, was, busy }: { build: BuildState; was: BuildState | null; busy: boolean }) {
  const names = useNames(), [skillsOpen, setSkillsOpen] = useState(keptOpen), skills = useSkills(build, skillsOpen), skill = build.skill, enemy = build.enemy;
  const row = (b: BuildState | null, id: string) => b?.numbers.find(n => n.id === id);
  const n = (id: string) => row(build, id), old = (id: string) => row(was, id);
  const gem = (name: string) => { const g = names.gem(name); return <span lang={g.en ? 'en' : undefined}>{g.text}</span>; };
  const foe = ENEMIES[enemy.typeId] ?? enemy.type ?? 'inimigo não definido';
  const full = n('FullDPS'), parts = build.numbers.filter(x => x.id.startsWith('SkillDPS:'));
  const conditions = [...enemy.conditions.map(c => {
    const label = CONDITIONS[c.var] ?? c.label.replace(/[:?]\s*$/, ''); return c.value === true ? label : `${label}: ${c.value}`;
  }), ...(enemy.quests ? [`${enemy.quests} recompensas de missão`] : [])];
  return <div className="summary" role="group" aria-label="Resumo da build" aria-busy={busy}>
    <section aria-label="Dano"><h2>{skill?.average ? 'Dano médio' : 'Dano por segundo'}</h2>
      <MainSkill build={build} />
      {skill ? <><p className="big">{skill.text}</p>
        {busy ? <p className="cap" role="status">Calculando…</p> : was?.skill && <Changed now={skill} was={was.skill} />}
        <p className="cap">{gem(typeof skill.minion === 'string' ? skill.minion : skill.name)} contra {foe}, nível {enemy.level}</p>
        {skill.disabled && <p className="cap">O motor não calcula esta skill assim: {skill.disabled}</p>}</> : <p className="cap">A build não tem uma skill principal.</p>}
      {full && <div><h2>{LABELS[full.label] ?? full.label}</h2><p className="big">{full.text}</p><Changed now={full} was={old('FullDPS')} />
        <p className="cap">Soma das skills marcadas para o dano total na build.</p>
        {!!parts.length && <details><summary>O que entra na soma ({parts.length})</summary><dl>{parts.map(p => <div key={p.id} style={{ display: 'contents' }}><dt>{p.skill ?? p.label}</dt><dd>{p.text}</dd></div>)}</dl></details>}</div>}
      <details open={skillsOpen} onToggle={e => { keptOpen = e.currentTarget.open; setSkillsOpen(keptOpen); }}><summary>Dano de cada habilidade</summary><SkillList skills={skills} before={was ? known.get(was.xml) : undefined} names={names} /></details>
    </section>
    <section aria-label="Atributos"><h2>Atributos</h2><dl>{['Strength', 'Dexterity', 'Intelligence'].map(k => <div key={k} style={{ display: 'contents' }}>
      <dt lang="en">{k}</dt><dd>{build.attributes?.[k] === undefined ? 'não há' : formatNumber(build.attributes[k], 0)}</dd></div>)}</dl></section>
    <section aria-label="Quanto você aguenta"><h2>Quanto você aguenta (EHP)</h2>
      <p className="big" title="Dano que os golpes do inimigo precisam somar, em média, para te matar.">{n('TotalEHP')?.text ?? 'não há'}</p><Changed now={n('TotalEHP')} was={old('TotalEHP')} />
      <dl>{RESERVES.filter(([id]) => n(id)).map(([id, label]) => <div key={id} style={{ display: 'contents' }}><dt>{label}</dt><dd>{n(id)!.text}<Changed now={n(id)} was={old(id)} /></dd></div>)}</dl>
      <table><caption className="sr">Proteção e maior golpe que aguenta, por tipo de dano</caption>
        <thead><tr><th scope="col">Dano</th><th scope="col">Proteção</th><th scope="col">Maior golpe</th></tr></thead>
        <tbody>{DAMAGE_TYPES.map(([label, color, protect, hit]) => {
          const p = n(protect), o = old(protect), spare = p && o && p.n === o.n && p.text !== o.text ? o.text.match(/\((.+)\)/)?.[1] : null;
          return <tr key={color}><th scope="row"><span className={`elm ${color}`}>{label}</span></th>
            <td>{p ? <Protection text={p.text} /> : 'não há'}{spare ? <span className="chg">era {spare}</span> : <Changed now={p} was={o} />}</td>
            <td>{n(hit)?.text ?? 'não há'}<Changed now={n(hit)} was={old(hit)} /></td></tr>;
        })}</tbody></table>
    </section>
    <section><details><summary>As contas consideram</summary><div className="cap" style={{ display: 'grid', gap: 8 }}>
      {skill && <p>{gem(skill.name)} nível {skill.level}{skill.supports?.length ? <> com {skill.supports.map((s, i) => <span key={s}>{i > 0 && ', '}{gem(s)}</span>)}</> : null}.{[skill.info, skill.info2].filter(Boolean).map(t => ' ' + translateInfo(t!) + '.')}</p>}
      <p>{foe}, nível {enemy.level}. Resistências antes das suas curses e Exposure: fogo {enemy.fire}%, gelo {enemy.cold}%, raio {enemy.lightning}%, caos {enemy.chaos}%. Armour <Num>{formatNumber(enemy.armour, 0)}</Num>, Evasion <Num>{formatNumber(enemy.evasion, 0)}</Num>.</p>
      <p>Condições ligadas: {conditions.join(', ') || 'nenhuma'}.</p></div></details></section>
  </div>;
}
