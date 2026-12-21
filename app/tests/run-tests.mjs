// Checks the app against the official engine running alone.
// usage: node tests/run-tests.mjs   (needs the dist built and the "py" launcher)
// The messages printed here are in Portuguese, because Pedro reads them; the code is in English.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startEngine } from './bridge-client.mjs';
import { ENGINE } from './engine-path.mjs';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const shared = here('../../../../Shared/poe2-app/');
const readText = p => fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
const labels = { base: 'base', item: 'item', passive: 'passiva', swap: 'troca', reopened: 'reaberta' };
let failures = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASSED' : 'FAILED'}  ${name} ${extra}`); if (!ok) failures++; };
const errorOf = promise => promise.then(() => null, e => e.message);

const buildFile = shared + 'builds-teste/Zencritic.xml', copyFile = path.join(os.tmpdir(), 'oficina-teste.xml');
const engine = startEngine();
const steps = { base: await engine.request('open', { xml: readText(buildFile), name: 'Zencritic' }) };
const gloves = steps.base.items.find(i => i.slot === 'Gloves').item.text;

// Errors must not change the build.
check('file that is not a build', /formato do Path of Building/.test(await errorOf(engine.request('open', { xml: '<a></a>', name: 'x' }))));
check('XML quebrado', !!(await errorOf(engine.request('open', { xml: readText(buildFile).slice(0, 5000), name: 'x' }))));
check('nonsense item', /Falta a linha Rarity/.test(await errorOf(engine.request('item_text', { slot: 'Gloves', text: 'qualquer coisa' }))));
check('item in Portuguese', /português/.test(await errorOf(engine.request('item_preview', { text: 'Classe do Item: Luvas\nRaridade: Raro\nAgouro Bruto\nLuvas de Couro' }))));
check('item without name and base', /Falta o nome e a base/.test(await errorOf(engine.request('item_preview', { text: 'Rarity: Rare\n--------\nItem Level: 80' }))));
check('item with unknown base', /não conhece a base "Luvas de Couro"/.test(await errorOf(engine.request('item_preview', { text: 'Rarity: Rare\nAgouro Bruto\nLuvas de Couro' }))));
check('item in the wrong place', /não cabe/.test(await errorOf(engine.request('item_text', { slot: 'Helmet', text: gloves, newItem: true }))));

steps.item = await engine.request('item_text', { slot: 'Gloves', text: gloves + '\n+50 to maximum Energy Shield\n-20% to Fire Resistance' });
const found = (await engine.request('passive_search', { text: 'energise' })).list[0];
steps.passive = await engine.request('passive_allocate', { id: found.id, attribute: 'Strength' });
check('custo anunciado = pontos usados', found.cost === steps.passive.added && steps.passive.points[0][0] - steps.item.points[0][0] === found.cost, `${found.cost}`);
const tree = await engine.request('tree');
const inBuild = new Set(steps.passive.xml.match(/<Spec\s[^>]*? nodes="([^"]*)"/)[1].split(',').map(Number));
const allocated = tree.nodes.filter(n => n.allocated), nodeById = new Map(tree.nodes.map(n => [n.id, n]));
// Each link is [id, otherId, arc]; the arc (or nothing) is extra data, so only the two ids are compared here.
const linkPairs = new Set(tree.links.map(([a, b]) => [a, b].sort((x, y) => x - y).join()));
check('tree: position, allocated and links', nodeById.size === 4914 && tree.total.nodes === 4914 && tree.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y))
  && allocated.length === inBuild.size && allocated.every(n => inBuild.has(n.id)) && linkPairs.size === tree.links.length && tree.links.every(([a, b]) => nodeById.has(a) && nodeById.has(b))
  && tree.roots.every(c => nodeById.get(c.id)?.type === 'ClassStart'), `${tree.total.nodes} nodes, ${tree.total.links} links, ${allocated.length} allocated`);
// Zencritic: one jewel with a radius, and Entwined Realities (Oracle) puts a Medium ring on each of the 5 allocated keystones.
const rings = tree.nodes.filter(n => n.jewelRing), ringsOf = type => rings.filter(n => n.type === type).map(n => Math.round(n.jewelRing.outer)).join();
const nearNodes = tree.nodes.filter(n => n.cost > 0 && !n.ascendancy && n.cost < 6).slice(0, 5), costs = [];
for (const n of nearNodes) costs.push((await engine.request('passive_search', { text: n.name })).list.find(x => x.id === n.id)?.cost);
check('tree: cost equal to the search', nearNodes.length === 5 && nearNodes.every((n, i) => costs[i] === undefined || costs[i] === n.cost) && costs.some(c => c !== undefined), costs.join(' '));
steps.swap = await engine.request('item_swap', { slot: 'Ring 2', id: 0 });
fs.writeFileSync(copyFile, steps.swap.xml);
steps.reopened = await engine.request('open', { xml: readText(copyFile), name: 'copia' });
check('reopened copy equals the saved one', steps.reopened.xml === steps.swap.xml);

const output = execFileSync('py', ['-I', shared + 'prova-motor/run.py', ENGINE, here('engine-alone.lua'), buildFile, copyFile], { encoding: 'utf8', maxBuffer: 1 << 28 });
const engineOnly = {};
for (const line of output.split(/\r?\n/)) { const [tag, step, key, value] = line.split('\t'); if (tag === 'RESULT') (engineOnly[step] ??= {})[key] = Number(value); }
// The sizes come from the engine's own table (they changed between versions): the jewel is Very Large, each keystone ring is Medium.
const ringSize = label => String(Math.round(engineOnly.rings[label]));
check('tree: circles of the jewel and keystones', ringsOf('Socket') === ringSize('Very Large') && ringsOf('Keystone') === Array(5).fill(ringSize('Medium')).join(), `${rings.length} circles: ${ringsOf('Socket')} | ${ringsOf('Keystone')}`);
for (const step of Object.keys(steps)) {
  let count = 0; const wrong = [];
  for (const s of steps[step].numbers) {
    if (s.n === undefined) continue;
    const v = engineOnly[step][s.id]; count++;
    // Without decimal places the engine sometimes cuts the fraction (1.9 becomes 1) and sometimes rounds it.
    const near = x => s.decimals ? Math.abs(x - s.n) <= 0.5001 * 10 ** -s.decimals : [Math.trunc(x + 1e-9 * Math.sign(x)), Math.round(x)].includes(s.n);
    if (v === undefined || ![v, v * 100, v * 100 - 100].some(near)) wrong.push(`${s.id}: screen ${s.n}, engine ${v}`);
  }
  const damage = steps[step].skill.raw;
  check(`${labels[step]}: ${count} numbers equal to the engine alone`, !wrong.length && Math.abs(damage - engineOnly[step].CombinedDPS) < 1e-6, `damage ${damage} ${wrong.join('; ')}`);
}

// Paste with preview: the ring fits two slots, so the engine asks which; the preview numbers are the ones of equipping for real.
const ring = steps.base.items.find(i => i.slot === 'Ring 1').item.text;
const ask = await engine.request('item_preview', { text: ring });
check('colar anel: pergunta onde', ask.slot === null || ask.slot === undefined && ask.slots.map(s => s.slot).join() === 'Ring 1,Ring 2' && !ask.after, ask.slots.map(s => s.slot).join());
const preview = await engine.request('item_preview', { text: ring, slot: 'Ring 2' });
const same = (list, numbers) => { const by = new Map(numbers.map(n => [n.id, n.text])); return list.filter(n => by.get(n.id) !== n.text).map(n => `${n.id} ${n.text}/${by.get(n.id)}`); };
check('preview: before = current build', !same(preview.before, steps.reopened.numbers).length && preview.damage.before.text === steps.reopened.skill.text, same(preview.before, steps.reopened.numbers).join('; '));
const pasted = await engine.request('item_paste', { text: ring, slot: 'Ring 2' });
// The compare calculator leaves out a few numbers of the full pass (e.g. Spec:EnergyShieldInc); those only show after equipping.
check('preview: after = equipped item', !same(preview.after, pasted.numbers).length && preview.after.length >= pasted.numbers.length - 2 && preview.damage.after.text === pasted.skill.text
  && pasted.items.find(i => i.slot === 'Ring 2').item.name === preview.item.name, `${preview.after.length} numbers, damage ${preview.damage.before.text} -> ${preview.damage.after.text} ${same(preview.after, pasted.numbers).join('; ')}`);
// Rune sockets: one entry per socket (rune name or "None"), and the rune lines carry the "rune" mark.
{
  const withSockets = pasted.items.filter(i => i.item?.sockets), filled = withSockets.filter(i => i.item.sockets.some(s => s.name !== 'None'));
  check('runes: items with sockets', withSockets.length > 0 && filled.length > 0, `${withSockets.length} items with sockets, ${filled.length} with a rune`);
  check('runes: marked rune lines', filled.every(i => i.item.lines.some(l => l.rune)) && withSockets.every(i => i.item.sockets.every(s => s.name === 'None' || s.unknown || s.lines.length > 0)),
    filled.map(i => i.slot).join(', '));
}
// Keeping the runes and the anointment of the item in the slot (PoB's "Copy Current"): the same item without them gets them back.
for (const slot of ['Gloves', 'Amulet']) {
  const now = pasted.items.find(i => i.slot === slot).item, texts = lines => lines.map(l => l.text).join(' | ');
  const bare = now.text.split('\n').filter(l => !/^(Rune|Sockets):|^\{(rune|enchant)\}/.test(l)).join('\n');
  const kept = await engine.request('item_preview', { text: bare, slot, keep: true }), plain = await engine.request('item_preview', { text: bare, slot });
  check(`paste keeping runes and anointing: ${slot}`, texts(kept.item.lines) === texts(now.lines) && plain.item.lines.length < now.lines.length, `${plain.item.lines.length} -> ${kept.item.lines.length} linhas`);
}

// Visual editor: each change goes through PoB's own item code, on a copy; the numbers shown are the ones of using it for real.
{
  const slot = 'Gloves', text = pasted.items.find(i => i.slot === slot).item.text;
  const edit = op => engine.request('item_edit', { slot, text: current.text, op });
  let current = await engine.request('item_edit', { slot, text });
  check('editor: opens without changing anything', current.damage.before.text === current.damage.after.text && !same(current.before, current.after).length && current.mods?.length > 0,
    `${current.mods?.length} possible mods, ${current.lines.length} lines`);
  // a line as the game copies it has fixed numbers: each one can be changed
  const fixed = current.lines.find(l => l.values && /maximum Energy Shield/.test(l.text));
  current = await edit({ values: { ...fixed.values, list: [60] } });
  check('editor: changes the number of the line', current.lines.some(l => l.text === '+60 to maximum Energy Shield') && !current.mods, `${fixed.text} -> +60`);
  // a modifier added from the engine's list comes with its range, like in PoB
  const mod = current.mods ?? (await engine.request('item_edit', { slot, text })).mods.find(m => /Lightning Resistance/.test(m.text) && /\(/.test(m.text));
  const before = current.lines.length;
  current = await edit({ add: mod.id });
  const added = current.lines.find(l => /Lightning Resistance/.test(l.text));
  check('editor: adiciona modificador', current.lines.length === before + 1 && added?.remove && added.range, `${mod.name} [${mod.text}]: ${added?.text} (${added?.range?.span})`);
  current = await edit({ range: { n: added.range.n, value: 1 } });
  const top = current.lines.find(l => l.range?.n === added.range.n);
  check('editor: value at the top of the range', top.range.value === 1 && top.text !== added.text, `${added.text} -> ${top.text}`);
  current = await edit({ remove: top.remove });
  check('editor: tira modificador', current.lines.length === before && !current.lines.some(l => /Lightning Resistance/.test(l.text)));
  current = await edit({ add: mod.id });
  if (current.quality != null) {
    current = await edit({ quality: 0 });
    check('editor: qualidade', current.quality === 0, current.lines.filter(l => !l.kind || l.kind === 'explicit').length + ' linhas');
  }
  if (current.sockets) {
    const other = current.runeOptions.find(o => o.name !== 'None' && o.name !== current.runes[0]);
    current = await edit({ rune: { i: 1, name: other.name } });
    check('editor: troca a runa', current.runes[0] === other.name && current.text.includes('Rune: ' + other.name), other.label);
  }
  for (const [op, why] of [[{ quality: 150 }, /qualidade/], [{ add: 'NaoExiste' }, /não serve/], [{ remove: 99 }, /inválido/], [{ values: { group: 'explicit', i: 1, list: [1, 2] } }, /inválido/], [{ rune: { i: 1, name: 'Nada' } }, /runa|inválido/]]) {
    check('editor recusa ' + JSON.stringify(op), why.test(await errorOf(edit(op))));
  }
  const used = await engine.request('item_text', { slot, text: current.text });
  check('editor: numbers = used item', !same(current.after, used.numbers).length && current.damage.after.text === used.skill.text && current.after.length >= used.numbers.length - 2,
    `damage ${current.damage.before.text} -> ${current.damage.after.text} ${same(current.after, used.numbers).join('; ')}`);
}

// Opening and saving without changes must not lose parts of the build. Two changes come from the engine itself:
// ModRange (item line marker without a variable value) and a repeated skill group in one item, which it merges into one.
// Engine 0.27 also moved the quest rewards from the Config tab to the passive tree, so the old "quest…" inputs are no longer written back.
for (const file of fs.readdirSync(shared + 'builds-teste').filter(f => f.endsWith('.xml'))) {
  const xml = readText(path.join(shared, 'builds-teste', file));
  const r = await engine.request('open', { xml, name: file });
  const countTags = t => { const c = {}; for (const [, tag] of t.matchAll(/<([A-Z]\w*)/g)) c[tag] = (c[tag] ?? 0) + 1; return c; };
  const before = countTags(xml.replace(/<Input\s[^>]*?name="quest[^"]*"[^>]*>/g, '')), after = countTags(r.xml);
  const gems = t => new Set([...t.matchAll(/ nameSpec="([^"]*)"/g)].map(x => x[1]));
  const merged = before.Skill - after.Skill;
  const lost = Object.keys(before).filter(k => k !== 'ModRange' && (after[k] ?? 0) < before[k] - (k === 'Skill' || k === 'Gem' ? merged : 0)).map(k => `${k} ${before[k]}->${after[k] ?? 0}`);
  const nodeCount = t => [...t.matchAll(/<Spec\s[^>]*? nodes="([^"]*)"/g)].reduce((s, x) => s + x[1].split(',').length, 0);
  check(`${file}: nothing is lost on saving`, !lost.length && [...gems(xml)].every(g => gems(r.xml).has(g) || r.lostGems.includes(g)) && nodeCount(xml) === nodeCount(r.xml) + r.lostPassives.length, `${lost.join(', ')} | ${merged} repeated groups joined | warns of passives left out: ${r.lostPassives.join(', ') || 'none'} | warns of gems left out: ${r.lostGems.join(', ') || 'none'} | ${r.skill.name} ${r.skill.text}`);
}
engine.close();
console.log(failures ? `${failures} falha(s)` : 'Tudo passou');
process.exit(failures ? 1 : 0);
