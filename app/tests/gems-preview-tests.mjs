// The gem preview must show what really happens, and must not change the build. Several gems added together must equal the same gems added one by one.
// usage: OFICINA_EXE=<package exe> node tests/gems-preview-tests.mjs build.xml [more builds]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startEngine } from './bridge-client.mjs';
const times = { preview: [], change: [] };
const clock = async (what, promise) => { const t = performance.now(), r = await promise; times[what].push(performance.now() - t); return r; };
// "Spec:" rows belong to the list of all numbers of the open build and "Req" rows are left out on purpose: the preview has neither. The lost lists only come with "open".
const numbers = list => Object.fromEntries(list.filter(n => !/^(Spec:|Req)/.test(n.id)).map(n => [n.id, n.text])), state = s => ({ ...s, lostGems: 0, lostPassives: 0, gemSelection: 0 });
let cases = 0, bad = 0;
for (const file of process.argv.slice(2)) {
  const e = startEngine(), xml = readFileSync(file, 'utf8');
  try {
    const base = await e.request('open', { xml, name: 'x' }), damage = await e.request('skill_damage');
    const check = async (what, preview, command, data) => {
      cases++;
      const p = await clock('preview', e.request('gem_preview', preview));
      const still = await e.request('weapon_set', { set: base.weaponSet }); // answers the state without changing it
      const real = await clock('change', e.request(command, data)), after = await e.request('skill_damage');
      const wrong = [];
      const same = (name, a, b) => { try { assert.deepEqual(a, b); } catch { wrong.push(name + ' ' + JSON.stringify(Object.keys({ ...a, ...b }).filter(k => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k])).map(k => [k, a?.[k], b?.[k]])).slice(0, 400)); } };
      same('antes', numbers(p.before), numbers(base.numbers));
      same('depois', numbers(p.after), numbers(real.numbers));
      same('skills', p.skills, after.skills);
      if (p.damage) same('dano', { text: p.damage.after.text }, { text: real.skill?.text });
      same('build changed with the preview', state(still), state(base));
      if (wrong.length) { bad++; console.log('DIFFERENT', what, wrong.join(' | ')); }
      const back = await e.request('open', { xml: base.xml, name: 'x' });
      assert.equal(back.xml, base.xml); assert.equal(back.skill?.text, base.skill?.text);
      return real;
    };
    const pickSome = (list, n) => list.filter((_, i) => i % Math.max(1, Math.floor(list.length / n)) === 0).slice(0, n);
    for (const g of base.skillGroups) {
      const o = await e.request('gem_options', { group: g.index }), has = new Set(g.gems.map(x => x.id)), fits = o.list.filter(x => x.support && x.fits && !has.has(x.id)), skills = o.list.filter(x => !x.support && !x.unsupported && !has.has(x.id));
      const supports = pickSome(fits, g.main ? 4 : 1);
      for (const s of supports) await check(`${g.index} + ${s.name}`, { group: g.index, ids: [s.id] }, 'gem_add', { group: g.index, id: s.id });
      if (supports.length > 1) {
        const ids = [pickSome(skills, 3)[1].id, ...supports.map(s => s.id)], all = await check(`${g.index} + several`, { group: g.index, ids }, 'gem_add', { group: g.index, ids });
        let one; for (const id of ids) one = await e.request('gem_add', { group: g.index, id });
        assert.equal(all.xml, one.xml, 'together = one by one'); assert.deepEqual(all.gemSelection, one.gemSelection); assert.deepEqual(all.numbers, one.numbers);
        await e.request('open', { xml: base.xml, name: 'x' });
      }
      const i = g.gems.findIndex(x => x.support), j = g.gems.findIndex(x => !x.support && !x.readOnly);
      if (i >= 0 && fits[0]) await check(`${g.index} troca ${g.gems[i].name}`, { group: g.index, gem: i + 1, ids: [fits.at(-1).id] }, 'gem_replace', { group: g.index, gem: i + 1, id: fits.at(-1).id });
      if (j >= 0) { const to = skills[(g.index * 37) % skills.length]; await check(`${g.index} troca ${g.gems[j].name} por ${to.name}`, { group: g.index, gem: j + 1, ids: [to.id] }, 'gem_replace', { group: g.index, gem: j + 1, id: to.id }); }
    }
    const o = await e.request('gem_options', { group: 0 }), active = o.list.filter(x => !x.support), one = active.find(x => x.name === 'Fireball'), two = active.find(x => x.name === 'Discipline') ?? active[5];
    await check('new', { group: 0, ids: [one.id] }, 'gem_add', { group: 0, id: one.id });
    const made = await check('duas novas', { group: 0, ids: [one.id, two.id] }, 'gem_add', { group: 0, ids: [one.id, two.id] });
    assert.equal(made.skillGroups.length, base.skillGroups.length + 2);
    // A wrong gem in the middle: nothing enters.
    const support = o.list.find(x => x.support).id;
    for (const [command, data] of [['gem_add', { group: 0, ids: [one.id, support] }], ['gem_add', { group: 1, ids: [one.id, 'nada'] }], ['gem_preview', { group: 1, ids: [one.id, 'nada'] }], ['gem_preview', { group: 99, ids: [one.id] }], ['gem_preview', { group: 1, ids: [] }]]) await assert.rejects(e.request(command, data));
    const end = await e.request('weapon_set', { set: base.weaponSet }); assert.deepEqual(state(end), state(base)); assert.deepEqual(await e.request('skill_damage'), damage);
    console.log('ok', file.split(/[\\/]/).pop());
  } finally { e.close(); }
}
const mid = l => Math.round([...l].sort((a, b) => a - b)[l.length >> 1]);
console.log(`${cases} cases, ${bad} different; preview ${mid(times.preview)} ms (worst ${Math.round(Math.max(...times.preview))}), real change ${mid(times.change)} ms`);
process.exitCode = bad ? 1 : 0;
