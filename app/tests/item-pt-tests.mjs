// Portuguese item text -> English -> engine. The sample items were copied from the game.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startEngine } from './bridge-client.mjs';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const read = p => fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
const ItemPt = new Function(read(here('../screen/js/item-pt.js')) + '\nreturn ItemPt;')();
const data = JSON.parse(read(here('../screen/catalog/pt.json')));
let failures = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASSED' : 'FAILED'}  ${name} ${extra}`); if (!ok) failures++; };

const engine = startEngine();
await engine.request('open', { xml: read(here('../../../../poe2-app/builds-teste/Zencritic.xml')), name: 'teste' });
const samples = read(here('items-pt.txt')).split('\n=====\n');
const counts = [9, 7, 14, 14]; // lines the engine shows: the helmet's "+0% to Fire Resistance" is dropped by the engine; the wand's runes become "Bonded" lines
for (const [i, sample] of samples.entries()) {
  const name = sample.split('\n').find(l => !/^(Classe do Item|Raridade|Você não pode|-{4})/.test(l));
  const { text, unknown } = ItemPt.translate(sample, data);
  check(`${name}: todas as linhas reconhecidas`, !unknown.length, unknown.join(' / '));
  let r = await engine.request('item_preview', { text });
  if (!r.slot) r = await engine.request('item_preview', { text, slot: r.slots[0].slot });
  check(`${name}: the engine shows ${counts[i]} lines`, r.item.lines.length === counts[i], `${r.item.lines.length}`);
}
const odd = ItemPt.translate(samples[0] + '\n{ Modificador de Sufixo "x"(Nível: 1) }\nGanha 3 pierogi ao coletar', data);
check('linha desconhecida aparece no aviso', odd.unknown.join() === 'Ganha 3 pierogi ao coletar', odd.unknown.join());
const simple = ItemPt.translate('Classe do Item: Peitorais\nRaridade: Raro\nAgouro Bruto\nJaqueta Clandestina\n--------\nQualidade: +20% (augmented)\n--------\nNível do Item: 56\n--------\n+22 de vida máxima\n+25% à resistência a dano elétrico\n--------\nCorrompido', data);
check('simple copy, quality and corrupted', !simple.unknown.length && ['Quality: 20', '+22 to maximum Life', '+25% to Lightning Resistance', 'Corrupted'].every(l => simple.text.split('\n').includes(l)), simple.text);
check('rare item name without accent', ItemPt.translate(samples[0], data).text.split('\n')[1] === 'Mortalha Devastacao', ItemPt.translate(samples[0], data).text.split('\n')[1]);
check('item in English is left alone', (await ItemPt.english('Rarity: Rare\nA\nB')).text === 'Rarity: Rare\nA\nB');
const low = ItemPt.translate(samples[0], data).text.replace(/Quality: \d+/, 'Quality: 5');
const asIs = await engine.request('item_preview', { text: low, slot: 'Body Armour' });
const raised = await engine.request('item_preview', { text: low, slot: 'Body Armour', quality20: true });
check('low quality stays as it is and the engine says it can be raised', asIs.raisable === true && JSON.stringify(asIs.after) !== JSON.stringify(raised.after), String(asIs.raisable));
const mixed = ItemPt.translate('Raridade: Raro\nFate Needle\nKhanda\n--------\nQuality: +20%\nPhysical Damage: 169-313\nCritical Hit Chance: 5.00%\nAttacks per Second: 1.53\n--------\nEncaixes: S S\n--------\nNível do Item: 81\n--------\nGrants 1 Rage on Hit (enchant)\n27% increased Attack Speed (fractured)\n+22 to Strength (fractured)\n60% increased Physical Damage\n+5 to Level of all Melee Skills', data);
check('texto misto (cabeçalho em português, corpo em inglês): nada fica de fora', !mixed.unknown.length && ['Quality: 20', 'Implicits: 1', '+22 to Strength (fractured)', '+5 to Level of all Melee Skills'].every(l => mixed.text.split('\n').includes(l)) && !mixed.text.includes('Physical Damage: 169'), mixed.unknown.join(' / '));
const mixedView = await engine.request('item_preview', { text: mixed.text, slot: 'Weapon 1' });
check('texto misto: o motor mostra as 5 linhas e nenhuma fica de fora', mixedView.item.lines.length === 5 && !mixedView.item.lines.some(l => l.outside), String(mixedView.item.lines.length));
engine.close();
console.log(failures ? `${failures} falha(s)` : 'Tudo passou.');
process.exit(failures ? 1 : 0);
