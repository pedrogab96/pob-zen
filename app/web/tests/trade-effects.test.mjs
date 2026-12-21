// The label of a trade listing: when the main skill deals no damage, the label says so instead of leaving DPS out.
import { describe, expect, it } from 'vitest';
import { describe as label } from '../src/trade/effects';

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
