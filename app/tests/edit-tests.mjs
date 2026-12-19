// Tests of the edit operations of the new screen, on every magic and rare item of a build: node tests/edit-tests.mjs <build.xml>
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startEngine } from './bridge-client.mjs';
const e = startEngine(), s0 = await e.request('open', { xml: readFileSync(process.argv[2], 'utf8'), name: 'teste' });
// The edit preview has no 'Spec:' rows: they count only the passive tree, which an item does not change.
const numbers = list => Object.fromEntries(list.filter(n => !/^(minion|Spec):/.test(n.id)).map(n => [n.id, n.text]));
// 0.20 and 0.2 are the same value
const own = r => r.lines.filter(l => typeof l.remove === 'number').map(l => l.text.replace(/(\.\d*?)0+(?=\D|$)/g, '$1').replace(/\.(?=\D|$)/g, ''));
const seen = { items: 0, replaced: 0, putBack: 0, added: 0, applied: 0 };
for (const s of s0.items) {
  if (!s.item || !['MAGIC', 'RARE'].includes(s.item.rarity)) continue;
  seen.items++;
  const edit = (text, ops) => e.request('item_edit', { slot: s.slot, text, ...(ops && { ops }) });
  const first = await edit(s.item.text), before = own(first);
  assert.ok(first.mods.length > 0, `${s.slot}: no list of modifiers`);
  // taking a line out and putting it back at the same place gives the same lines
  for (let at = 1; at <= before.length; at++) {
    const gone = await edit(first.text, [{ remove: at }]);
    assert.deepEqual(own(gone), before.filter((_, i) => i !== at - 1), `${s.slot}: tirar ${at}`);
    const line = first.lines.find(l => l.remove === at).text, back = await edit(gone.text, [{ line, at }]);
    assert.deepEqual(own(back), before, `${s.slot}: put back ${at}`);
    assert.deepEqual(numbers(back.after), numbers(first.after), `${s.slot}: numbers when putting back ${line}`);
    seen.putBack++;
  }
  // a modifier replaced at its place: the others do not move, and the new one enters at its highest value
  const known = first.lines.find(l => l.remove && l.affix?.id && first.lines.filter(x => x.affix?.id === l.affix.id).length === 1);
  const mod = known && first.mods.find(m => m.id === known.affix.id);
  if (mod && !mod.text.includes(' / ')) {
    const r = await edit(first.text, [{ remove: known.remove }, { add: mod.id, max: true, at: known.remove }]);
    const top = mod.text.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$2');
    assert.deepEqual(own(r), before.map((t, i) => (i === known.remove - 1 ? top : t)), `${s.slot}: trocar ${mod.id}`);
    // the same operations, one by one, give the same text
    const one = await edit((await edit(first.text, [{ remove: known.remove }])).text, [{ add: mod.id, max: true, at: known.remove }]);
    assert.equal(one.text, r.text);
    seen.replaced++;
    const real = await e.request('item_text', { slot: s.slot, text: r.text });
    assert.deepEqual(numbers(r.after), numbers(real.numbers), `${s.slot}: preview differs from the equipped item`);
    if (r.damage) assert.equal(r.damage.after.text, real.skill.text);
    await e.request('open', { xml: s0.xml, name: 'teste' });
    seen.applied++;
  }
  const extra = await edit(first.text, [{ add: first.mods[0].id, max: true }]);
  assert.ok(own(extra).length > before.length); seen.added++;
  if (s.item.itemLevel != null) assert.equal((await edit(first.text, [{ itemLevel: 50 }])).item.itemLevel, 50);
  for (const bad of [{ itemLevel: 101 }, { line: 'a\nb' }, { line: 'x', at: 99 }, { remove: 99 }, { add: 'naoexiste' }]) await assert.rejects(edit(first.text, [bad]), JSON.stringify(bad));
}
const end = await e.request('weapon_set', { set: s0.weaponSet });
assert.equal(end.xml, s0.xml, 'editing without equipping changed the build');
console.log(seen); e.close();
