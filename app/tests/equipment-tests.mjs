// Tests of the commands the new equipment screen adds: the swap preview must give exactly what the swap gives, and change nothing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startEngine, EXE } from './bridge-client.mjs';
const file = process.argv[2];
const e = startEngine(EXE);
const s0 = await e.request('open', { xml: readFileSync(file, 'utf8'), name: 'teste' });
const numbers = list => Object.fromEntries(list.filter(n => !n.id.startsWith('minion:')).map(n => [n.id, n.text]));
let swaps = 0, slowest = 0, leaves = 0;
const key = st => JSON.stringify([st.xml, st.numbers, st.skill?.n]);
for (const slot of s0.items) {
  const other = slot.options.find(o => o.id !== slot.item?.id);
  for (const id of [other?.id, slot.item ? 0 : undefined]) {
    if (id === undefined) continue;
    const t = performance.now();
    const p = await e.request('item_swap_preview', { slot: slot.slot, id });
    slowest = Math.max(slowest, performance.now() - t);
    const again = await e.request('weapon_set', { set: s0.weaponSet });
    assert.equal(key(again), key(s0), `the preview in ${slot.slot} changed the build`);
    const real = await e.request('item_swap', { slot: slot.slot, id });
    assert.deepEqual(numbers(p.after), numbers(real.numbers), `preview differs from the swap in ${slot.slot}`);
    if (p.damage) assert.equal(p.damage.after.text, real.skill.text);
    leaves += p.leaves.length; swaps++;
    await e.request('open', { xml: s0.xml, name: 'teste' });
  }
}
const lines = s0.items.flatMap(s => (s.item?.lines ?? []).filter(l => l.kind === 'explicit' && ['RARE', 'MAGIC'].includes(s.item.rarity)));
console.log({ swaps, leaves, slowestMs: Math.round(slowest), explicit: lines.length, known: lines.filter(l => l.affix?.id).length, unsure: lines.filter(l => l.affix?.unsure).length, none: lines.filter(l => !l.affix).map(l => l.text) });
if (process.argv[3]) for (const s of s0.items) if (s.item) console.log(s.slot, s.item.rarity, s.item.itemLevel, s.item.quality, JSON.stringify(s.item.requires), s.item.lines.filter(l => l.affix).map(l => `${l.text} = ${l.affix.unsure ? '?' : `${l.affix.type[0]}${l.affix.tier}/${l.affix.tiers} ${l.affix.span}`}`));
e.close();
