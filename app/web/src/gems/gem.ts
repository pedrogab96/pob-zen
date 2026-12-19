// Rules of the gem screen that draw nothing: names, search order and what a preview shows. Numbers always come from the engine.
import type { BuildState, Gem, GemNeeds, GemOption, GemPreview, SkillDamage, SkillGroup } from '../bridge/types';
import type { GemBook, GemKind } from '../common/catalog';
import type { Names, Said } from '../common/names';
import { LABELS } from '../common/texts';
import type { Reading } from '../summary/Summary';

export const KIND: Record<GemKind, string> = { support: 'Suporte', active: 'Habilidade', spirit: 'Gema de espírito' };
export const KINDS: Record<GemKind, string> = { support: 'Suportes', active: 'Habilidades', spirit: 'Espírito' };
export const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export interface Place { group: number; gem: number }
export const groupAt = (build: BuildState, index: number) => build.skillGroups.find(g => g.index === index);
export const gemAt = (build: BuildState, at: Place | null) => (at ? groupAt(build, at.group)?.gems.find(x => x.index === at.gem) : undefined);
export const skillsOf = (group?: SkillGroup) => (group?.gems ?? []).filter(x => !x.support);
export function groupName(group: SkillGroup | undefined, names: Names): string {
  const skill = skillsOf(group)[0];
  return group?.label || (skill ? names.gem(skill.name).text : 'Grupo vazio');
}
// Who grants the skill. The engine gives a code for passives and for the basic attack: the person reads words.
export function sourceName({ source }: Pick<SkillGroup, 'source'>): Said {
  const item = source?.match(/^Item:\d+:(.+)/)?.[1];
  return item ? { text: item, en: true } : { text: source?.startsWith('Tree:') ? 'uma passiva da árvore' : source === 'Default Attack' ? 'sua arma, como ataque básico' : 'um item ou passiva', en: false };
}
export const issue = (x: Gem) => (!x.enabled ? 'Desativada' : x.error ? 'Com erro' : x.unsupported ? 'Sem cálculo' : null);

const ATTRIBUTES = [['strength', 'Strength'], ['dexterity', 'Dexterity'], ['intelligence', 'Intelligence']] as const;
export const needsText = (r?: GemNeeds | null) => [r?.level ? `nível ${r.level}` : '', ...ATTRIBUTES.map(([k, t]) => (r?.[k] ? `${r[k]} ${t}` : ''))].filter(Boolean).join(' · ');

// The chosen gem may be gone: the nearest one of the group takes its place, or the first of the engine's main group. An emptied group stays chosen.
export function settle(build: BuildState, at: Place | null): Place | null {
  const group = at ? groupAt(build, at.group) : undefined, last = group?.gems.at(-1);
  if (at && group) return !last || gemAt(build, at) ? at : { group: at.group, gem: Math.min(at.gem, last.index) };
  const first = build.skillGroups.find(g => g.main && g.gems.length) ?? build.skillGroups.find(g => g.gems.length);
  return first ? { group: first.index, gem: first.gems[0]!.index } : null;
}

/* ---------- Picker ---------- */
export interface Option { gem: GemOption; kind: GemKind; said: Said; tags: string[]; description?: string; inName: string; all: string }
export function optionsOf(list: GemOption[], book: GemBook, names: Names): Option[] {
  const order = new Intl.Collator('pt', { numeric: true });
  return list.map(gem => {
    const info = book(gem), said = names.gem(gem.name), inName = norm(gem.name + ' ' + said.text);
    return { gem, kind: info.kind, said, tags: info.tags, description: info.description, inName, all: norm([inName, ...info.tags, info.description ?? ''].join(' ')) };
  }).sort((a, b) => order.compare(a.said.text, b.said.text));
}
// Who fits comes before who does not; a match in the name comes before one only in the description.
export function find(options: Option[], { kind, search, checked, only }: { kind: GemKind; search: string; checked: boolean; only: boolean }): Option[] {
  const words = norm(search).split(/\s+/).filter(Boolean), judge = kind === 'support' && checked;
  const rank = (o: Option) => (judge && !o.gem.fits ? 2 : 0) + (words.every(w => o.inName.includes(w)) ? 0 : 1);
  return options.filter(o => o.kind === kind && (!judge || !only || o.gem.fits) && words.every(w => o.all.includes(w))).sort((a, b) => rank(a) - rank(b));
}

export type PreviewRow = [label: string, before: Reading | undefined, after: Reading | undefined];
const keyOf = (s: SkillDamage) => `${s.name}|${s.skillPart ?? ''}|${s.source ?? ''}`;
// What matters when gems change: damage of the skills touched, main damage, EHP, Spirit, cost and reserves. Only what changes.
export function previewRows(build: BuildState, before: SkillDamage[] | undefined, p: GemPreview, touched: string[], names: Names): PreviewRow[] {
  const rows: PreviewRow[] = [], of = (n: string) => 'Dano de ' + names.gem(n).text, main = build.skill;
  const counted = !!(p.damage?.before || p.damage?.after); // the engine sends an empty table when the damage is of a minion
  if (before) {
    for (const name of touched) {
      if (counted && name === main?.name) continue; // the main damage has its own row
      for (const key of new Set([...before, ...p.skills].filter(s => s.name === name).map(keyOf))) {
        const a = before.find(s => keyOf(s) === key), b = p.skills.find(s => keyOf(s) === key), part = (a ?? b)!.skillPart;
        rows.push([of(name) + (part ? ` (${part})` : ''), a && { ...a, decimals: 1 }, b && { ...b, decimals: 1 }]);
      }
    }
  }
  if (counted) rows.push([main ? of(main.name) : 'Dano principal', p.damage?.before, p.damage?.after]);
  for (const id of ['TotalEHP', 'SpiritUnreserved', 'ManaCost', 'Life', 'Mana', 'EnergyShield']) {
    const a = p.before.find(n => n.id === id), b = p.after.find(n => n.id === id), row = a ?? b;
    if (row) rows.push([id === 'TotalEHP' ? 'EHP' : LABELS[row.label] ?? row.label, a, b]);
  }
  return rows.filter(([, a, b]) => a?.text !== b?.text);
}
