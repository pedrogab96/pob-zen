// The rules moved to TypeScript must answer the same as the current screen; the edit draft must plan the right operations.
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { siteTextHeaders, translate } from '../src/comum/item-pt';
import { decodeBuild } from '../src/comum/import-code';
import { difference } from '../src/comum/numeros';
import { translateWarning, slotName, warningTitle } from '../src/comum/texts';
import { makeNames } from '../src/comum/nomes';
import { atMax, best, changes, familiesOf, familyKey, firstRows, placeRows, texts } from '../src/equipamento/rascunho';

const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const data = JSON.parse(read('screen/catalog/pt.json'));
const old = (file, name, extra = '') => new Function(`${extra}${read('screen/js/' + file)}\nreturn ${name};`)();

describe('same answers as the current screen', () => {
  const OldItemPt = old('item-pt.js', 'ItemPt');
  for (const [i, sample] of read('tests/itens-pt.txt').split('\n=====\n').entries()) {
    for (const [what, text] of [['', sample], [' with an unknown line', sample + '\n{ Modificador de Sufixo "x"(Nível: 1) }\nGanha 3 pierogi ao coletar']]) {
      it(`item in Portuguese ${i + 1}${what}`, () => expect(translate(text, data)).toEqual(OldItemPt.translate(text, data)));
    }
  }
  it('differences between numbers', () => {
    const OldDom = old('dom.js', 'Dom');
    const pairs = [[{ n: 10, text: '10', decimals: 0 }, { n: 8, text: '8', decimals: 0 }], [{ n: 8, text: '8', decimals: 0 }, { n: 10, text: '10', decimals: 0 }], [{ n: 1234.5, text: '1.234,5', decimals: 1 }, { n: 1000, text: '1.000,0', decimals: 1 }], [{ n: 5, text: '5', decimals: 0 }, { n: 5, text: '5', decimals: 0 }], [{ n: 5, text: '5' }, undefined], [{ n: 3, text: '3', decimals: 0, lowerIsBetter: true }, { n: 2, text: '2', decimals: 0, lowerIsBetter: true }]];
    for (const [a, b] of pairs) expect(difference(a, b)?.text ?? '').toEqual(OldDom.difference(a, b)?.text ?? '');
  });
  it('warnings and names of slots', () => {
    const Old = old('texts.js', '{ translateWarning, slotName, warningTitle }');
    for (const t of ['You have 3 Weapon set 2 passives available', 'Your unreserved Spirit is negative', 'You have too many gems in your Helmet socket group', 'Unknown engine text', 'Socket #3', 'Flask 1', 'Weapon 2']) {
      expect([translateWarning(t), slotName(t), warningTitle(t)]).toEqual([Old.translateWarning(t), Old.slotName(t), Old.warningTitle(t)]);
    }
    expect([slotName('Socket #3'), slotName('Flask 1')]).toEqual(['Joia 3', 'Frasco 1']);
  });
});

describe('import code', () => {
  it('reads what Path of Building exports', async () => {
    const xml = '<PathOfBuilding2><Build level="1"/></PathOfBuilding2>';
    expect(await decodeBuild(deflateSync(xml).toString('base64').replaceAll('+', '-').replaceAll('/', '_'))).toBe(xml);
  });
  it('explains a wrong code', () => expect(decodeBuild('isto não é um código')).rejects.toThrow(/\S/));
});

describe('names', () => {
  it('marks as English what has no translation', () => expect(makeNames(data).line('Zzz has 3 unknown things')).toEqual({ text: 'Zzz has 3 unknown things', en: true }));
});

const line = (text, remove, id) => ({ text, remove, kind: 'explicit', affix: id ? { id } : undefined });
const mod = (id, type, group, text, level) => ({ id, type, group, text, level, name: id });
describe('draft of the editor', () => {
  const lines = [line('+50 to maximum Life', 1, 'Life2'), line('10% increased Armour', 2, 'Hybrid'), line('+20 to maximum Mana', 3, 'Hybrid'), line('+30% to Fire Resistance', 4, 'Fire1'), { text: 'base', kind: 'implicit' }];
  const draft = () => ({ of: 'x', reply: { lines }, mods: [], rows: firstRows(lines), gone: [], dirty: false });
  it('keeps the lines of one affix together', () => expect(firstRows(lines).map(texts)).toEqual([['+50 to maximum Life'], ['10% increased Armour', '+20 to maximum Mana'], ['+30% to Fire Resistance']]));
  it('two equal affixes stay in two rows', () => expect(firstRows([line('+5 to Life', 1, 'A'), line('+6 to Life', 2, 'A')])).toHaveLength(2));
  it('takes out and puts back a modifier with two lines', () => {
    const d = draft(), key = d.rows[1].key, out = changes.remove(key)(d);
    expect(out.ops).toEqual([{ remove: 2 }, { remove: 2 }]);
    const after = { ...d, rows: placeRows([lines[0], { ...lines[3], remove: 2 }], out.rows), gone: out.gone };
    expect(after.rows.map(r => r.key)).toEqual([d.rows[0].key, d.rows[2].key]);
    expect(changes.back(key)(after).ops).toEqual([{ line: '10% increased Armour' }, { line: '+20 to maximum Mana' }]);
  });
  it('replaces from the last to the first, so that positions stay right', () => {
    const d = draft(), one = mod('LifeMax', 'Prefix', 'Life', '+(90-99) to maximum Life', 60), two = mod('FireMax', 'Suffix', 'Fire', '+(40-45)% to Fire Resistance', 70);
    expect(changes.put([{ key: d.rows[0].key, mod: one }, { key: d.rows[2].key, mod: two }])(d).ops).toEqual([{ remove: 4 }, { add: 'FireMax', max: true, at: 4 }, { remove: 1 }, { add: 'LifeMax', max: true, at: 1 }]);
  });
  it('starts over when the engine changes the number of lines', () => expect(placeRows(lines.slice(0, 1), draft().rows.map(r => ({ key: r.key, size: r.lines.length, start: r.start, mod: r.mod })))).toHaveLength(1));
  it('groups the tiers of the same effect, best first, within the item level', () => {
    const tiers = [mod('L1', 'Prefix', 'Life', '+(10-19) to maximum Life', 1), mod('L3', 'Prefix', 'Life', '+(90-99) to maximum Life', 80), mod('L2', 'Prefix', 'Life', '+(50-59) to maximum Life', 40)];
    const f = familiesOf(tiers).get(familyKey(tiers[0]));
    expect(f.tiers.map(t => t.id)).toEqual(['L3', 'L2', 'L1']);
    expect([best(f, 100).id, best(f, 79).id, best(f, 1).id]).toEqual(['L3', 'L2', 'L1']);
    expect(atMax(tiers[1])).toEqual(['+99 to maximum Life']);
  });
});

describe('item copied from the trade site', () => {
  const quiver = "Rarity: Rare\nSeta Perdição\nAljava de Ponta Larga\n--------\nItem Level: 5\n--------\nAdiciona de 1 a 3 de dano físico aos ataques (implicit)\nDano com habilidades de arco aumentado em 21% (fractured)\nAdiciona de 1 a 3 de dano de fogo aos ataques";
  it('a Portuguese base gets the game headers and is translated', () => {
    const text = siteTextHeaders(quiver, data);
    expect(text.startsWith('Raridade: Raro')).toBe(true);
    expect(text).toContain('Nível do Item: 5');
    const r = translate(text, data);
    expect(r.text).toContain('Broadhead Quiver');
    expect(r.unknown).toEqual([]);
  });
  it('English text is left as it is', () => {
    const en = "Rarity: Magic\nSapphire Ring\n--------\n+10 to maximum Mana";
    expect(siteTextHeaders(en, data)).toBe(en);
  });
});
