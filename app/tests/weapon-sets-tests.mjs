// Weapon set points on the tree, with the PoB rules. Tests source files directly. Does not compile, launch the app, or touch original builds.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ENGINE } from './engine-path.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url));
const shared = fileURLToPath(new URL('../../../../Shared/poe2-app/', import.meta.url));
const buildFile = shared + 'builds-teste/Zencritic.xml';
const python = spawn('py', ['-I', shared + 'prova-motor/run.py', ENGINE, root + 'app/bridge/bridge.lua'], { windowsHide: true });
const pending = new Map();
let serial = 0;
createInterface({ input: python.stdout }).on('line', line => {
  if (!line.startsWith('@@')) return;
  const reply = JSON.parse(line.slice(2)), entry = pending.get(reply.n);
  if (entry) { pending.delete(reply.n); clearTimeout(entry.timer); reply.error ? entry.reject(new Error(reply.error)) : entry.resolve(reply.ok); }
});
python.stderr.on('data', data => process.stderr.write(data));
function request(command, values = {}) {
  return new Promise((resolve, reject) => {
    const n = ++serial;
    const timer = setTimeout(() => { pending.delete(n); reject(new Error('Tempo esgotado')); }, 60000);
    pending.set(n, { resolve, reject, timer });
    python.stdin.write(JSON.stringify({ n, command, ...values }) + '\n');
  });
}
const setNodes = (xml, n) => (xml.match(new RegExp(`<WeaponSet${n}[^>]* nodes="([^"]*)"`)) || [, ''])[1].split(',').filter(Boolean);
try {
  const base = await request('open', { xml: readFileSync(buildFile, 'utf8'), name: 'armas' });
  assert.equal(base.weaponSets, 2);
  assert.equal(base.points.length, 4);
  assert.equal(base.points[1][0], setNodes(base.xml, 1).length);
  assert.equal(base.points[2][0], setNodes(base.xml, 2).length);
  // The tree follows the mode: each allocated weapon set node says which set it is in.
  const tree = await request('tree', { mode: 1 });
  assert.equal(tree.nodes.filter(n => n.weaponSet === 1).length, base.points[1][0]);
  assert.equal(tree.nodes.filter(n => n.weaponSet === 2).length, base.points[2][0]);
  // A small passive in weapon set 1 uses that set's point, not a normal one.
  const small = tree.nodes.find(n => !n.allocated && n.cost === 1 && n.type === 'Normal' && !n.ascendancy);
  assert(small);
  const added = await request('passive_allocate', { id: small.id, attribute: 'Strength', mode: 1 });
  assert.deepEqual(added.points[0], base.points[0], 'normal points stay the same');
  assert.equal(added.points[1][0], base.points[1][0] + 1);
  assert.deepEqual(added.points[2], base.points[2]);
  assert(setNodes(added.xml, 1).includes(String(small.id)));
  const reopened = await request('open', { xml: added.xml, name: 'armas' });
  assert.deepEqual(reopened.points, added.points);
  assert.equal(reopened.skill.raw, added.skill.raw);
  const removed = await request('passive_remove', { id: small.id, mode: 1 });
  assert.deepEqual(removed.points, base.points);
  // Keystones and jewel sockets are only for the normal points (PoB's own rule).
  const keystone = tree.nodes.find(n => !n.allocated && n.type === 'Keystone' && n.cost !== undefined);
  assert.match((await request('passive_info', { id: keystone.id, mode: 1 })).refused, /só entram pelos pontos normais/);
  assert.equal((await request('passive_info', { id: keystone.id })).refused, undefined);
  await assert.rejects(request('passive_allocate', { id: keystone.id, attribute: 'Strength', mode: 2 }), /só entram pelos pontos normais/);
  const owned = tree.nodes.find(n => n.allocated && n.type === 'Keystone' && !n.weaponSet);
  await assert.rejects(request('passive_remove', { id: owned.id, mode: 1 }), /pontos normais/);
  // The mode is for one command only, and wrong modes are refused.
  for (const mode of [3, 4, -1, 1.5, 'x']) await assert.rejects(request('tree', { mode }), /inválido/);
  const normal = await request('passive_allocate', { id: small.id, attribute: 'Strength' });
  assert.deepEqual(normal.points[1], base.points[1]);
  assert.equal(normal.points[0][0], base.points[0][0] + 1);
  // Attribute passives: the choice is required and comes from the engine; it can be changed later and reset on removal.
  const generic = tree.nodes.find(n => !n.allocated && n.name === 'Attribute' && n.cost > 0);
  const choices = (await request('passive_info', { id: generic.id })).attributes;
  assert.deepEqual(choices, ['Strength', 'Dexterity', 'Intelligence']);
  await assert.rejects(request('passive_allocate', { id: generic.id }), /Escolha o atributo/);
  await assert.rejects(request('passive_allocate', { id: generic.id, attribute: 'Luck' }), /Escolha o atributo/);
  const asDex = await request('passive_allocate', { id: generic.id, attribute: 'Dexterity' });
  assert.equal((await request('passive_info', { id: generic.id })).attribute, 'Dexterity');
  const asStr = await request('passive_attribute', { id: generic.id, attribute: 'Strength' });
  assert.equal(asStr.attributes.Dexterity, asDex.attributes.Dexterity - 5);
  assert.equal(asStr.attributes.Strength, asDex.attributes.Strength + 5);
  await assert.rejects(request('passive_attribute', { id: small.id, attribute: 'Strength' }), /não é de atributo/);
  await request('passive_remove', { id: generic.id });
  assert.equal((await request('passive_info', { id: generic.id })).name, 'Attribute');
  const socket = tree.nodes.find(n => n.type === 'Socket' && n.allocated);
  assert((await request('passive_info', { id: socket.id })).lines.length > 0, 'the jewel socket card has lines');
  // Attribute passives only on the way keep the last attribute used, with no question asked (PoB's click).
  const behind = tree.nodes.filter(n => !n.allocated && n.type === 'Notable' && n.cost > 1 && n.cost < 5);
  let viaAttribute;
  for (const n of behind) { if ((await request('passive_info', { id: n.id })).attributes) { viaAttribute = n; break; } }
  assert(viaAttribute);
  const walked = await request('passive_allocate', { id: viaAttribute.id });
  assert(walked.points[0][0] > base.points[0][0]);
  // Weapon set II items: PoB's I / II buttons choose which set is shown and counted, and it is saved in the build.
  const first = await request('open', { xml: readFileSync(buildFile, 'utf8'), name: 'armas' });
  assert.equal(first.weaponSet, 1);
  const weapons = r => r.items.filter(e => e.weaponSet).map(e => `${e.slot}=${e.weaponSet}:${e.item?.name ?? ''}`);
  assert(weapons(first).every(w => /^Weapon \d=1:/.test(w)), weapons(first).join());
  const second = await request('weapon_set', { set: 2 });
  assert.equal(second.weaponSet, 2);
  assert(second.items.some(e => e.slot === 'Weapon 1 Swap' && e.weaponSet === 2), weapons(second).join());
  assert(!second.items.some(e => e.slot === 'Weapon 1'));
  assert.match(second.xml, /weaponSet="2"/);
  assert.equal((await request('open', { xml: second.xml, name: 'armas' })).weaponSet, 2);
  const swapSlot = second.items.find(e => e.slot === 'Weapon 1 Swap');
  const choice = swapSlot.options.find(o => o.id !== swapSlot.item?.id);
  if (choice) assert.equal((await request('item_swap', { slot: 'Weapon 1 Swap', id: choice.id })).items.find(e => e.slot === 'Weapon 1 Swap').item.id, choice.id);
  for (const set of [0, 3, 1.5, 'x']) await assert.rejects(request('weapon_set', { set }), /inválido/);
  assert.equal((await request('weapon_set', { set: 1 })).weaponSet, 1);
  // Full DPS: the engine sums the skills marked for it, each in its own weapon set; the screen shows that number and its parts.
  const mine = await request('open', { xml: readFileSync(shared + 'builds-teste/Minha build atualizada - 06-01.xml', 'utf8'), name: 'dano total' });
  const total = mine.numbers.find(n => n.id === 'FullDPS'), parts = mine.numbers.filter(n => n.id.startsWith('SkillDPS:'));
  assert(total && total.n > 0 && parts.length > 0, 'the build has skills marked for Full DPS');
  assert(total.n >= mine.skill.n * 0.99, `Full DPS ${total.n} is not below the main skill ${mine.skill.n}`);
  assert(parts.every(p => p.skill && p.n > 0));
  assert(!first.numbers.some(n => n.id === 'FullDPS'), 'a build with no skill marked has no Full DPS number');
  // Damage of each skill: every skill counted, biggest first, and the build is left exactly as it was.
  const each = await request('skill_damage');
  assert(each.skills.length >= parts.length, 'lists at least the skills already in Full DPS');
  assert(each.skills.every((s, i) => s.name && s.n > 0 && (i === 0 || each.skills[i - 1].n >= s.n)), 'sorted, with a name and a value');
  assert(each.skills.some(s => /Comet/.test(s.name)), 'the main skill is listed');
  assert(!each.skills.some(s => / DPS$/.test(s.name)), 'the engine sums (Best Ignite DPS and the like) are not skills');
  const again = await request('weapon_set', { set: mine.weaponSet });
  assert.equal(again.xml, mine.xml, 'listing skill damage did not change the build');
  assert.equal(again.numbers.find(n => n.id === 'FullDPS').n, total.n, 'Full DPS is the same after listing');
  console.log('weapon set items:', weapons(first).join(' | '), '||', weapons(second).join(' | '));
  console.log('weapon-sets-tests: ok');
} finally {
  python.kill();
}
