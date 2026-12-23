// "Dano": pick a skill and see how much each item, support gem, buff and passive raises it. Only for looking.
import { useEffect, useState } from 'react';
import { engine } from '../bridge/engine';
import type { BuildState, Commands } from '../bridge/types';
import { equipmentImage, gemImage } from '../common/catalog';
import { useNames } from '../common/names';
import { useGems } from '../gems/parts';
import { formatNumber } from '../common/numbers';
import { Art, Btn } from '../common/widgets';
import { keyOf, useSkills } from '../summary/Summary';
import { bump, loadMap } from '../tree/drawing';
import { Icon } from '../tree/Icon';

type Source = Commands['sources']['out']['list'][number];
const GROUPS: { title: string; kinds: Source['kind'][]; none: string }[] = [
  { title: 'Itens', kinds: ['item'], none: 'Nenhum item muda este dano.' },
  { title: 'Suportes e buffs', kinds: ['gem', 'buff'], none: 'Nenhum suporte ou buff muda este dano.' },
  { title: 'Passivas da árvore', kinds: ['passive'], none: 'Nenhuma passiva marcante muda este dano.' },
];
const SLOTS: Record<string, string> = { 'Weapon 1': 'Arma', 'Weapon 2': 'Mão secundária', 'Weapon 1 Swap': 'Arma do 2º conjunto', 'Weapon 2 Swap': 'Mão secundária do 2º conjunto', Helmet: 'Elmo', 'Body Armour': 'Peitoral', Gloves: 'Luvas', Boots: 'Botas', Amulet: 'Amuleto', 'Ring 1': 'Anel', 'Ring 2': 'Anel', 'Ring 3': 'Anel', Belt: 'Cinto', Jewel: 'Joia' };
const itemImage = async (key: string) => (await equipmentImage(JSON.parse(key)))?.path ?? null;

// Calculated only when a skill is picked, and kept while the same build is on screen.
let reckoned: { xml: string; skill: string; lists: Map<string, Source[]> } = { xml: '', skill: '', lists: new Map() };

export function Damage({ build }: { build: BuildState }) {
  if (reckoned.xml !== build.xml) reckoned = { xml: build.xml, skill: reckoned.skill, lists: new Map() };
  const names = useNames(), book = useGems(), skills = useSkills(build, true);
  const [picked, setPicked] = useState(reckoned.skill), [, setRead] = useState(0), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const skill = Array.isArray(skills) ? skills.find(s => keyOf(s) === picked) ?? skills[0] : undefined;
  const id = skill ? `${keyOf(skill)}|${skill.n}` : '', list = reckoned.lists.get(id);
  useEffect(() => { loadMap().then(bump, () => {}); }, []); // the passive icons are cut from the tree's art
  useEffect(() => {
    setError('');
    if (!skill || skill.n == null || reckoned.lists.has(id)) return;
    let on = true;
    engine.ask('sources', { name: skill.name, skillPart: skill.skillPart ?? undefined, dps: skill.n }, { quiet: true }).then(
      r => { if (on) { reckoned.lists.set(id, r.list); setRead(n => n + 1); } },
      (e: Error) => { if (on) setError(e.message); });
    return () => { on = false; };
  }, [id, attempt]);
  const gem = (name: string) => { const g = names.gem(name); return <span lang={g.en ? 'en' : undefined}>{g.text}</span>; };
  // What it does: the game's own text for a gem (only in English), the node's lines for a passive.
  const about = (name: string) => book?.({ name }).description;
  const does = (x: Source) => {
    if (x.kind === 'item') return null;
    const said = x.kind === 'passive' ? (x.lines ?? []).map(l => names.line(l.text)) : about(x.name) ? [{ text: about(x.name)!, en: true }] : [];
    return said.length > 0 && <small className="about" title={said.map(l => l.text).join('\n')}>{said.map((l, i) => <span key={i} lang={l.en ? 'en' : undefined}>{l.text} </span>)}</small>;
  };
  if (skills === 'error') return <div className="damage"><p role="alert">Não consegui calcular o dano agora.</p></div>;
  if (!skills) return <div className="damage"><p role="status">Calculando…</p></div>;
  if (!skill) return <div className="damage"><p>Nenhuma skill desta build causa dano.</p></div>;
  const top = Math.max(...(list ?? []).filter(x => !x.needed).map(x => x.gain), 1);
  return <div className="damage">
    <h2 className="sub">De onde vem o dano</h2>
    <ul className="skills" aria-label="Escolha a skill">{skills.map((s, i) => <li key={keyOf(s) + i}>
      <button type="button" aria-pressed={s === skill} onClick={() => { reckoned.skill = keyOf(s); setPicked(keyOf(s)); }}>
        <Art load={gemImage} of={s.name} /><span>{gem(s.name)}{s.skillPart ? ` (${s.skillPart})` : ''}{s.source && <small>via {gem(s.source)}</small>}</span><b>{s.text}</b></button></li>)}</ul>
    {about(skill.name) && <p className="cap" lang="en">{about(skill.name)}</p>}
    {error ? <div><p role="alert">{error}</p><Btn onClick={() => setAttempt(a => a + 1)}>Tentar de novo</Btn></div>
      : !list ? <p className="cap" role="status">Calculando de onde vem…</p>
        : <><p className="cap">Quanto a skill perderia sem cada um. Os valores não se somam.</p>
          <div className="columns">{GROUPS.map(g => {
            const rows = list.filter(x => g.kinds.includes(x.kind));
            return <section key={g.title} aria-label={g.title}><h3>{g.title}</h3>
              {!rows.length ? <p className="cap">{g.none}</p> : <ul>{rows.map((x, i) => <li key={x.name + i}>
                {x.kind === 'item' ? <Art load={itemImage} of={JSON.stringify({ name: x.full, title: x.title, baseName: x.base, rarity: x.rarity })} className="ico" />
                  : x.kind === 'passive' ? <Icon n={{ type: x.type ?? 'Notable', icon: x.icon }} size={36} />
                    : <Art load={gemImage} of={x.name} className="ico" />}
                <span>{x.kind === 'gem' || x.kind === 'buff' ? gem(x.name) : <span lang="en">{x.name}</span>}
                  <small>{x.kind === 'item' ? SLOTS[x.detail ?? ''] ?? x.detail : x.kind === 'gem' ? 'Suporte' : x.kind === 'buff' ? 'Buff' : x.near ? 'Só com o inimigo perto' : x.detail ? 'Ascendência' : 'Passiva'}{x.needed && ' · sem isto a skill não causa dano'}</small>{does(x)}</span>
                <b>{x.gain > 0 ? '+' + formatNumber(x.gain, 0) : x.gain < 0 ? '−' + formatNumber(-x.gain, 0) : 'não muda o dano'}</b>
                {!x.needed && x.gain > 0 && <i aria-hidden="true" style={{ width: `${Math.max(x.gain / top * 100, 2)}%` }} />}</li>)}</ul>}
            </section>;
          })}</div></>}
  </div>;
}
