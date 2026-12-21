// The label of a trade listing: when the main skill deals no damage, the label says so instead of leaving DPS out.
import { describe, expect, it } from 'vitest';
import { describe as label, describeSlots } from '../src/trade/effects';

const ehp = n => [{ id: 'TotalEHP', n }];
const preview = (before, after) => ({ slot: 'Weapon 1', slots: [{ slot: 'Weapon 1' }], before: ehp(1000), after: ehp(993), damage: { before: { n: before }, after: { n: after } } });

describe('trade effects label', () => {
  it('says there is no DPS when the main skill deals 0 damage', () => {
    expect(label(preview(0, 0)).text).toBe('Sem DPS (habilidade principal sem dano) · EHP −0,7%');
  });
  it('shows the damage change when the main skill deals damage', () => {
    expect(label(preview(1000, 1100)).text).toContain('Dano +10%');
  });
});

describe('trade effects label with another skill', () => {
  it('names the skill the rows were compared with', () => {
    const p = { ...preview(9726, 5158.6), skillName: 'Eviscerate' };
    expect(label(p).text).toContain('Dano −47');
    expect(label(p).text).toContain('com Eviscerate');
  });
});

describe('trade effects label for an item that fits two places', () => {
  const two = [{ slot: 'Weapon 1', label: 'Weapon 1' }, { slot: 'Weapon 2', label: 'Weapon 2' }];
  const at = (slot, after) => ({ ...preview(1000, after), slot, slots: two, skillName: 'Eviscerate' });
  it('writes one line for each place and the skill once', () => {
    const r = describeSlots([at('Weapon 1', 1400), at('Weapon 2', 1500)]);
    const lines = r.text.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Dano +40%'); expect(lines[1]).toContain('Dano +50%'); expect(lines[2]).toBe('com Eviscerate');
  });
  it('sorts and colours by the best place', () => {
    const r = describeSlots([at('Weapon 1', 1400), at('Weapon 2', 900)]);
    expect(r.damage).toBeCloseTo(40); expect(r.tone).toBe('mixed');
  });
});
