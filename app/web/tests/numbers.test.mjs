// Tables of "Todos os números" and "Comparar": grouping, matching skills of two builds, and the difference between two trees.
import { beforeAll, describe, expect, it } from 'vitest';
import { difference, verdict } from '../src/common/numbers';
import { groupOf, joinNumbers, pairSkills, rowName, treeDifference } from '../src/common/tables';

const row = (id, group, rest = {}) => ({ id, label: id, group, decimals: 0, text: '1', n: 1, ...rest });

describe('numbers', () => {
  it('groups by group and moves the attributes into their group', () => {
    expect(groupOf(row('Str', 'defence'))).toBe('attributes');
    expect(groupOf(row('ReqInt', 'damage'))).toBe('attributes');
    expect(groupOf(row('Life', 'defence'))).toBe('defence');
  });
  it('joins the two lists: first those of the first, then those only the second has', () => {
    const groups = joinNumbers([row('A', 'damage'), row('B', 'defence')], [row('B', 'defence'), row('C', 'damage')]);
    expect(groups.map(g => [g.group, g.rows.map(r => r.id)])).toEqual([['damage', ['A', 'C']], ['defence', ['B']]]);
  });
  it('marks the reservation percentage in the name', () => {
    expect(rowName(row('SpiritUnreservedPercent', 'defence', { label: 'Spirit' }))).toMatch(/, em %$/);
  });
  it('the difference says gain or loss, and flips when lower is better', () => {
    const up = difference({ n: 10, text: '10', decimals: 0 }, { n: 5, text: '5' });
    expect(verdict(up, false)).toMatchObject({ text: '+5', className: 'better', word: 'ganho' });
    const less = difference({ n: 5, text: '5', lowerIsBetter: true }, { n: 10, text: '10' });
    expect(verdict(less, true)).toMatchObject({ text: '−5', className: 'better', word: 'melhora' });
    expect(difference({ n: 3, text: '3' }, { n: 3, text: '3' })).toBeNull();
  });
  it('zero is not absence: 0 against 5 is a loss, and no number reads "changed"', () => {
    expect(difference({ n: 0, text: '0' }, { n: 5, text: '5' })).toMatchObject({ text: '−5', className: 'worse' });
    expect(difference({ text: 'imune' }, { n: 5, text: '5' })?.text).toBe('mudou');
  });
});

describe('compare', () => {
  const group = (label, ...gems) => ({ label, gems: gems.map(([name, support]) => ({ name, support: !!support })) });
  it('puts skills with the same active gem on the same row and leaves the others alone', () => {
    const mine = [group('', ['Bola de Fogo'], ['Mais', 1]), group('', ['Raio'])], other = [group('', ['Bola de Fogo']), group('', ['Gelo'])];
    const rows = pairSkills(mine, other);
    expect(rows.map(([a, b]) => [a && a.gems[0].name, b && b.gems[0].name])).toEqual([['Bola de Fogo', 'Bola de Fogo'], ['Raio', null], [null, 'Gelo']]);
  });
  it('ignores groups without a gem', () => {
    expect(pairSkills([group('vazio')], [group('vazio')])).toEqual([]);
  });
  describe('trees', () => {
    beforeAll(() => {
      globalThis.DOMParser = class { parseFromString(xml) { const spec = xml.match(/<Spec[^>]*>/)?.[0] ?? ''; const get = k => spec.match(new RegExp(`${k}="([^"]*)"`))?.[1] ?? null; return { querySelector: () => ({ getAttribute: () => '1' }), querySelectorAll: () => [{ getAttribute: k => get(k) }] }; } };
    });
    const tree = (version, nodes) => `<Tree activeSpec="1"><Spec treeVersion="${version}" nodes="${nodes}"/></Tree>`;
    it('says what only one build has and how many are in common', () => {
      const d = treeDifference(tree('0_4', '1,2,3'), tree('0_4', '2,3,4,5'));
      expect([[...d.mine], [...d.other], d.both]).toEqual([[1], [4, 5], 2]);
    });
    it('does not compare trees of different game versions', () => {
      expect(treeDifference(tree('0_3', '1,2'), tree('0_4', '1,2'))).toEqual({ versions: ['0_3', '0_4'] });
    });
  });
});
