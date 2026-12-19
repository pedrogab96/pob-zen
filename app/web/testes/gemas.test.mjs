// Search, order and preview of the gem screen; names of skills that only items grant.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeNames } from '../src/comum/nomes';
import { find, needsText, optionsOf, previewRows, settle, sourceName } from '../src/gemas/gema';
import { valid } from '../src/gemas/campos';

const pt = JSON.parse(readFileSync(new URL('../../screen/catalog/pt.json', import.meta.url), 'utf8'));
const names = makeNames(pt);
const INFO = { Bolt: { kind: 'active', tags: ['Fire'], description: 'Launches a ball.' }, Aura: { kind: 'spirit', tags: ['Aura'] }, Ember: { kind: 'support', tags: ['Support', 'Fire'], description: 'Adds bolt speed.' }, 'Bolt Speed': { kind: 'support', tags: ['Support'] }, Chill: { kind: 'support', tags: ['Support'], description: 'A bolt that does not fit.' } };
const book = gem => ({ key: null, icon: null, art: null, ...INFO[gem.name] });
const said = { ...names, gem: name => (name === 'Ember' ? { text: 'Brasa Ágil', en: false } : { text: name, en: true }) };
const options = optionsOf(Object.keys(INFO).map(name => ({ id: name, name, support: INFO[name].kind === 'support', level: 1, fits: name !== 'Chill' })), book, said);
const search = (text, rest = {}) => find(options, { kind: 'support', search: text, checked: true, only: false, ...rest }).map(o => o.gem.name);

describe('search of gems', () => {
  it('finds without accents, in both languages', () => { expect(search('agil')).toEqual(['Ember']); expect(search('EMBER')).toEqual(['Ember']); });
  it('puts a match in the name first and who does not fit last', () => expect(search('bolt')).toEqual(['Bolt Speed', 'Ember', 'Chill']));
  it('hides who does not fit only when the engine could tell', () => { expect(search('', { only: true })).not.toContain('Chill'); expect(search('', { only: true, checked: false })).toContain('Chill'); });
  it('keeps the kinds apart', () => { expect(search('', { kind: 'spirit' })).toEqual(['Aura']); expect(search('', { kind: 'active' })).toEqual(['Bolt']); });
  it('asks for every word', () => { expect(search('fire speed')).toEqual(['Ember']); expect(search('fire nothing')).toEqual([]); });
});

const group = (index, n, main) => ({ index, main, enabled: true, gems: Array.from({ length: n }, (_, i) => ({ index: i + 1, id: 'x' + i, name: 'x' })) });
describe('chosen gem', () => {
  const build = { skillGroups: [group(1, 0), group(2, 3), group(3, 2, true)] };
  it('stays, or goes to the nearest of the group', () => { expect(settle(build, { group: 2, gem: 2 })).toEqual({ group: 2, gem: 2 }); expect(settle(build, { group: 2, gem: 9 })).toEqual({ group: 2, gem: 3 }); });
  it('an emptied group stays chosen', () => expect(settle(build, { group: 1, gem: 1 })).toEqual({ group: 1, gem: 1 }));
  it('starts in the main group', () => { expect(settle(build, null)).toEqual({ group: 3, gem: 1 }); expect(settle(build, { group: 8, gem: 1 })).toEqual({ group: 3, gem: 1 }); });
  it('a build without gems has none', () => expect(settle({ skillGroups: [] }, null)).toBeNull());
});

describe('preview', () => {
  const row = (id, n) => ({ id, label: id, n, text: String(n), decimals: 0 }), build = { skill: { name: 'Bolt' } };
  const p = { before: [row('TotalEHP', 5), row('Mana', 3)], after: [row('TotalEHP', 5), row('Mana', 2)], damage: { before: { n: 1, text: '1' }, after: { n: 2, text: '2' } }, skills: [{ name: 'Bolt', text: '2' }, { name: 'Nova', text: '9' }] };
  it('shows only what changes, each number once', () => expect(previewRows(build, [{ name: 'Bolt', text: '1' }], p, ['Bolt', 'Nova'], said).map(r => [r[0], r[1]?.text, r[2]?.text])).toEqual([['Dano de Nova', undefined, '9'], ['Dano de Bolt', '1', '2'], ['Mana', '3', '2']]));
  it('a minion damage comes as an empty table: no row for it', () => expect(previewRows(build, undefined, { ...p, damage: [] }, [], said).map(r => r[0])).toEqual(['Mana']));
  it('says nothing about a skill whose damage is not known yet', () => expect(previewRows(build, undefined, p, ['Nova'], said).map(r => r[0])).toEqual(['Dano de Bolt', 'Mana']));
});

it('level and quality accept only whole numbers inside the limits', () => {
  expect(['1', '40', '0', '41', '', ' ', '1.5', 'x'].map(t => valid('level', t))).toEqual([true, true, false, false, false, false, false, false]);
  expect(['0', '100', '101', '-1'].map(t => valid('quality', t))).toEqual([true, true, false, false]);
});
it('says who grants a skill without codes', () => expect(['Item:6:Wrath Pole, Staff', 'Tree:8415', 'Default Attack', undefined].map(source => sourceName({ source }).text)).toEqual(['Wrath Pole, Staff', 'uma passiva da árvore', 'sua arma, como ataque básico', 'um item ou passiva']));
it('writes the requirements', () => { expect(needsText({ level: 10, intelligence: 30, strength: 0 })).toBe('nível 10 · 30 Intelligence'); expect(needsText(null)).toBe(''); });
it('names in Portuguese the skills that only items grant, when the game table has them', () => {
  const granted = pt.stats.find(([p, en]) => /^Grants Skill: Level # /.test(en) && /^Concede Habilidade: (.+) nível #$/.test(p) && !Object.values(pt.gems).includes(en.slice(22)));
  expect(names.gem(granted[1].match(/# (.+)$/)[1])).toEqual({ text: granted[0].match(/: (.+) nível #$/)[1], en: false });
});
