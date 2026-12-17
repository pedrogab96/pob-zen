// Portuguese item text -> English -> engine. The sample items were copied from the game.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startEngine } from './bridge-client.mjs';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const read = p => fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
const ItemPt = new Function(read(here('../screen/js/item-pt.js')) + '\nreturn ItemPt;')();
const data = JSON.parse(read(here('../screen/catalog/pt.json')));
let failures = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASSOU' : 'FALHOU'}  ${name} ${extra}`); if (!ok) failures++; };

const engine = startEngine();
await engine.request('open', { xml: read(here('../../../../Shared/poe2-app/builds-teste/Zencritic.xml')), name: 'teste' });
const samples = read(here('itens-pt.txt')).split('\n=====\n');
const counts = [9, 7, 14, 14]; // lines the engine shows: the helmet's "+0% to Fire Resistance" is dropped by the engine; the wand's runes become "Bonded" lines
for (const [i, sample] of samples.entries()) {
  const name = sample.split('\n').find(l => !/^(Classe do Item|Raridade|Você não pode|-{4})/.test(l));
  const { text, unknown } = ItemPt.translate(sample, data);
  check(`${name}: todas as linhas reconhecidas`, !unknown.length, unknown.join(' / '));
  let r = await engine.request('item_preview', { text });
  if (!r.slot) r = await engine.request('item_preview', { text, slot: r.slots[0].slot });
  check(`${name}: o motor mostra ${counts[i]} linhas`, r.item.lines.length === counts[i], `${r.item.lines.length}`);
}
const odd = ItemPt.translate(samples[0] + '\n{ Modificador de Sufixo "x"(Nível: 1) }\nGanha 3 pierogi ao coletar', data);
check('linha desconhecida aparece no aviso', odd.unknown.join() === 'Ganha 3 pierogi ao coletar', odd.unknown.join());
const simple = ItemPt.translate('Classe do Item: Peitorais\nRaridade: Raro\nAgouro Bruto\nJaqueta Clandestina\n--------\nQualidade: +20% (augmented)\n--------\nNível do Item: 56\n--------\n+22 de vida máxima\n+25% à resistência a dano elétrico\n--------\nCorrompido', data);
check('cópia simples, qualidade e corrompido', !simple.unknown.length && ['Quality: 20', '+22 to maximum Life', '+25% to Lightning Resistance', 'Corrupted'].every(l => simple.text.split('\n').includes(l)), simple.text);
check('nome de item raro sem acento', ItemPt.translate(samples[0], data).text.split('\n')[1] === 'Mortalha Devastacao', ItemPt.translate(samples[0], data).text.split('\n')[1]);
check('item em inglês não é mexido', (await ItemPt.english('Rarity: Rare\nA\nB')).text === 'Rarity: Rare\nA\nB');
const low = ItemPt.translate(samples[0], data).text.replace(/Quality: \d+/, 'Quality: 5');
const asIs = await engine.request('item_preview', { text: low, slot: 'Body Armour' });
const raised = await engine.request('item_preview', { text: low, slot: 'Body Armour', quality20: true });
check('qualidade baixa fica como está e o motor avisa que dá para subir', asIs.raisable === true && JSON.stringify(asIs.after) !== JSON.stringify(raised.after), String(asIs.raisable));
engine.close();
console.log(failures ? `${failures} falha(s)` : 'Tudo passou.');
process.exit(failures ? 1 : 0);
