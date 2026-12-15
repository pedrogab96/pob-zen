// Tests source files directly. Does not compile, launch the app, or touch original builds.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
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
try {
  const steps = { base: await request('open', { xml: readFileSync(buildFile, 'utf8'), name: 'gemas' }) };
  const group = steps.base.skillGroups.find(g => g.main);
  const comet = group.gems.find(g => g.name === 'Comet');
  const support = group.gems.find(g => g.name === 'Supercritical');
  assert.equal(steps.base.skillGroups.length, 10);
  assert.equal(steps.base.skillGroups.reduce((n, g) => n + g.gems.length, 0), 48);
  assert.deepEqual(steps.base.gemRequirements.attributes.map(a => [a.name, a.required, a.met]), [['Strength', 35, true], ['Dexterity', 30, true], ['Intelligence', 157, true]]);
  assert.notEqual(steps.base.gemRequirements.attributes[0].required, steps.base.attributes.Strength);
  steps.level = await request('gem_update', { group: group.index, gem: comet.index, level: 20 });
  assert.equal(steps.level.skillGroups[group.index - 1].gems[comet.index - 1].level, 20);
  assert.notEqual(steps.level.skill.raw, steps.base.skill.raw);
  steps.quality = await request('gem_update', { group: group.index, gem: comet.index, quality: 0 });
  steps.disabled = await request('gem_update', { group: group.index, gem: support.index, enabled: false });
  assert.equal(steps.disabled.skillGroups[group.index - 1].gems[support.index - 1].enabled, false);
  assert(!steps.disabled.skill.supports.includes('Supercritical'));
  for (const invalid of [{ level: 0 }, { level: 1.5 }, { quality: -1 }, { enabled: 'false' }, { level: 19, quality: 101 }]) {
    await assert.rejects(request('gem_update', { group: group.index, gem: comet.index, ...invalid }), /inválid/);
  }
  const granted = steps.base.skillGroups.flatMap(g => g.gems.filter(gem => gem.readOnly).map(gem => ({ group: g.index, gem: gem.index })))[0];
  assert(granted);
  await assert.rejects(request('gem_update', { ...granted, level: 1 }), /origem/);
  await assert.rejects(request('gem_update', { group: 999, gem: 1, level: 1 }), /Selecione/);
  const afterErrors = await request('gem_update', { group: group.index, gem: comet.index, quality: 0 });
  assert.equal(afterErrors.xml, steps.disabled.xml, 'invalid changes must roll back');
  const reopened = await request('open', { xml: steps.disabled.xml, name: 'gemas' });
  assert.equal(reopened.xml, steps.disabled.xml);
  assert.equal(reopened.skill.raw, steps.disabled.skill.raw);
  assert.deepEqual(reopened.skillGroups, steps.disabled.skillGroups);
  const undone = await request('open', { xml: steps.base.xml, name: 'gemas' });
  assert.equal(undone.skill.raw, steps.base.skill.raw);
  // The list the gem window shows: every gem the engine offers, and for supports its own answer to "does this fit the group".
  const named = (reply, name, support) => reply.list.find(g => g.name === name && g.support === support);
  const mainOptions = await request('gem_options', { group: group.index });
  assert(mainOptions.list.length > 500);
  assert.equal(new Set(mainOptions.list.map(g => g.id)).size, mainOptions.list.length);
  assert.equal(mainOptions.checked, true);
  assert(mainOptions.list.every(g => g.support ? typeof g.fits === 'boolean' : g.fits === undefined));
  assert(mainOptions.list.some(g => g.fits === true) && mainOptions.list.some(g => g.fits === false));
  // The game's id ("gameId") is the key of the artwork catalogue: through it every gem the engine offers has a picture entry and a description.
  // A null description is the game's own data (a few new ascendancy gems have no text in the game or in the engine): the screen says so.
  const catalogue = JSON.parse(readFileSync(root + 'app/screen/catalog/gems.json', 'utf8'));
  const entryOf = g => catalogue[g.gameId?.split('/').pop()];
  const withoutEntry = mainOptions.list.filter(g => !entryOf(g) || entryOf(g).description === undefined).map(g => g.name);
  assert.deepEqual(withoutEntry, [], 'toda gema do motor precisa ter entrada no catalogo pelo gameId');
  assert(mainOptions.list.filter(g => !entryOf(g).description).length <= 10, 'quase toda gema precisa ter descricao');
  assert(steps.base.skillGroups.every(g => g.gems.every(gem => !gem.id || gem.gameId)), 'as gemas dos grupos carregam o gameId');
  // The engine also lists meta skills (Cast on Critical) among the applied supports; those are not support gems, so only real supports are compared.
  const appliedSupports = steps.base.skill.supports.map(name => named(mainOptions, name, true)).filter(Boolean);
  assert(appliedSupports.length >= 3);
  for (const applied of appliedSupports) assert.equal(applied.fits, true, `${applied.name}: suporte que o motor aplica precisa constar como compativel`);
  const newSkillOptions = await request('gem_options', { group: 0 });
  assert.equal(newSkillOptions.checked, false);
  assert(newSkillOptions.list.every(g => g.fits === undefined));
  assert.equal(newSkillOptions.list.length, mainOptions.list.length);
  await assert.rejects(request('gem_options', { group: 999 }), /não está mais/);
  // Engine v0.26 merged Cold Penetration into Elemental Penetration.
  const chosen = ['Cold Penetration', 'Elemental Penetration'].map(name => named(mainOptions, name, true)).find(Boolean);
  assert(chosen && chosen.fits === true);
  const misfit = mainOptions.list.find(g => g.fits === false && !g.unsupported);
  assert(misfit);
  const added = await request('gem_add', { group: group.index, id: chosen.id });
  assert.equal(added.skillGroups[group.index - 1].gems.length, group.gems.length + 1);
  assert.equal(added.skillGroups[group.index - 1].gems.at(-1).id, chosen.id);
  assert.deepEqual(added.gemSelection, { group: group.index, gem: group.gems.length + 1 });
  assert(added.skill.supports.includes(chosen.name), 'um suporte compativel entra nos suportes aplicados');
  const addedGem = added.skillGroups[group.index - 1].gems.at(-1);
  assert.equal(addedGem.level, chosen.level);
  assert.deepEqual(addedGem.requirements, chosen.requirements);
  const addedCopy = await request('open', { xml: added.xml, name: 'gemas' });
  assert.equal(addedCopy.skillGroups[group.index - 1].gems.at(-1).id, chosen.id);
  const removed = await request('gem_remove', { group: group.index, gem: group.gems.length + 1 });
  assert.deepEqual(removed.skillGroups, steps.base.skillGroups);
  assert.equal(removed.skill.raw, steps.base.skill.raw);
  const misfitAdded = await request('gem_add', { group: group.index, id: misfit.id });
  assert(!misfitAdded.skill.supports.includes(misfit.name), 'um suporte incompativel nao e aplicado');
  assert.equal(misfitAdded.skill.raw, steps.base.skill.raw);
  assert.deepEqual((await request('gem_remove', { group: group.index, gem: group.gems.length + 1 })).skillGroups, steps.base.skillGroups);
  const replaced = await request('gem_replace', { group: group.index, gem: support.index, id: chosen.id });
  assert.equal(replaced.skillGroups[group.index - 1].gems[support.index - 1].id, chosen.id);
  assert.equal(replaced.skillGroups[group.index - 1].gems.length, group.gems.length);
  await assert.rejects(request('gem_add', { group: group.index, id: 'unknown' }), /não reconhece/);
  await assert.rejects(request('gem_replace', { ...granted, id: chosen.id }), /origem/);
  await assert.rejects(request('gem_remove', granted), /origem/);
  await assert.rejects(request('gem_remove', { group: 999, gem: 1 }), /Selecione/);
  await assert.rejects(request('gem_add', { group: 0, id: chosen.id }), /habilidade/);
  const active = named(newSkillOptions, 'Frostbolt', false);
  assert(active);
  const newGroup = await request('gem_add', { group: 0, id: active.id });
  assert.equal(newGroup.skillGroups.length, steps.base.skillGroups.length + 1);
  assert.equal(newGroup.skillGroups.at(-1).gems[0].id, active.id);
  const empty = await request('gem_remove', { group: newGroup.gemSelection.group, gem: 1 });
  assert.equal(empty.skillGroups.at(-1).gems.length, 0);
  const refilled = await request('gem_add', { group: empty.skillGroups.at(-1).index, id: active.id });
  assert.equal(refilled.skillGroups.at(-1).gems[0].id, active.id);
  const baseAgain = await request('open', { xml: steps.base.xml, name: 'gemas' });
  assert.deepEqual(baseAgain.skillGroups, steps.base.skillGroups);
  const removedMain = await request('gem_remove', { group: group.index, gem: comet.index });
  assert(!removedMain.skillGroups[group.index - 1].gems.some(g => g.name === 'Comet'));
  await request('open', { xml: steps.base.xml, name: 'gemas' });
  const strengthGem = named(newSkillOptions, 'Earthquake', false);
  assert(strengthGem);
  steps.strengthSkill = await request('gem_add', { group: 0, id: strengthGem.id });
  const earthquake = steps.strengthSkill.skillGroups.at(-1).gems[0];
  assert.equal(earthquake.level, strengthGem.level);
  assert.deepEqual(earthquake.requirements, strengthGem.requirements);
  const earthquakeOptions = await request('gem_options', { group: steps.strengthSkill.gemSelection.group });
  assert.equal(earthquakeOptions.checked, true);
  assert(earthquakeOptions.list.some(g => g.fits === true) && earthquakeOptions.list.some(g => g.fits === false));
  const strengthRequirement = steps.strengthSkill.gemRequirements.attributes.find(a => a.name === 'Strength');
  assert(strengthRequirement.required > steps.base.gemRequirements.attributes[0].required);
  assert.equal(strengthRequirement.met, false);
  const afterRemoval = await request('gem_remove', { group: steps.strengthSkill.gemSelection.group, gem: 1 });
  assert.deepEqual(afterRemoval.gemRequirements, steps.base.gemRequirements);
  console.log('PASSOU lista de gemas, compatibilidade, adicionar, trocar, remover, novo grupo, grupo vazio, reabrir, desfazer e origem protegida.');
  Object.assign(steps, { added, removed, replaced, removedMain });
  const oracleText = execFileSync('py', ['-I', shared + 'prova-motor/run.py', ENGINE, root + 'app/tests/gems-engine-alone.lua', buildFile, chosen.id, strengthGem.id], { encoding: 'utf8', maxBuffer: 1 << 24 });
  const oracle = {}, oracleRequirements = {};
  for (const line of oracleText.split(/\r?\n/)) {
    const [tag, step, key, value, met] = line.split('\t');
    if (tag === 'RESULT') (oracle[step] ??= {})[key] = Number(value);
    if (tag === 'GEMREQ') (oracleRequirements[step] ??= {})[key] = { required: Number(value), met: met === 'true' };
  }
  for (const [step, result] of Object.entries(steps)) {
    for (const attr of result.gemRequirements.attributes) {
      assert.deepEqual({ required: attr.required, met: attr.met }, oracleRequirements[step][attr.name.slice(0, 3)], `${step}: requisito ${attr.name}`);
    }
    let count = 0;
    for (const stat of result.numbers) {
      if (stat.n === undefined) continue;
      const value = oracle[step][stat.id];
      const near = x => stat.decimals ? Math.abs(x - stat.n) <= .5001 * 10 ** -stat.decimals : [Math.trunc(x), Math.trunc(x + 1e-9 * Math.sign(x)), Math.round(x)].includes(stat.n);
      assert(value !== undefined && [value, value * 100, value * 100 - 100].some(near), `${step}: ${stat.id}`);
      count++;
    }
    assert(Math.abs(result.skill.raw - oracle[step][result.skill.average ? 'CombinedAvg' : 'CombinedDPS']) < 1e-6, `${step}: dano da habilidade selecionada`);
    console.log(`PASSOU ${step}: ${count} números iguais ao motor sozinho; dano ${result.skill.text}`);
  }
  console.log('PASSOU grupos, nível, qualidade, ativação, erros sem perda, origem protegida, reabertura e desfazer.');
} finally { python.kill(); }
