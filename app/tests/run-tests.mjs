// Checks the app against the official engine running alone.
// usage: node tests/run-tests.mjs   (needs the dist built and the "py" launcher)
// The messages printed here are in Portuguese, because Pedro reads them; the code is in English.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startEngine } from './bridge-client.mjs';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const shared = here('../../../../Shared/poe2-app/');
const readText = p => fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
const labels = { base: 'base', item: 'item', passive: 'passiva', swap: 'troca', reopened: 'reaberta' };
let failures = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASSOU' : 'FALHOU'}  ${name} ${extra}`); if (!ok) failures++; };
const errorOf = promise => promise.then(() => null, e => e.message);

const buildFile = shared + 'builds-teste/Zencritic.xml', copyFile = path.join(os.tmpdir(), 'oficina-teste.xml');
const engine = startEngine();
const steps = { base: await engine.request('open', { xml: readText(buildFile), name: 'Zencritic' }) };
const gloves = steps.base.items.find(i => i.slot === 'Gloves').item.text;

// Errors must not change the build.
check('arquivo que não é build', /formato do Path of Building/.test(await errorOf(engine.request('open', { xml: '<a></a>', name: 'x' }))));
check('XML quebrado', !!(await errorOf(engine.request('open', { xml: readText(buildFile).slice(0, 5000), name: 'x' }))));
check('item sem sentido', /não reconheceu/.test(await errorOf(engine.request('item_text', { slot: 'Gloves', text: 'qualquer coisa' }))));
check('item no lugar errado', /não cabe/.test(await errorOf(engine.request('item_text', { slot: 'Helmet', text: gloves, newItem: true }))));

steps.item = await engine.request('item_text', { slot: 'Gloves', text: gloves + '\n+50 to maximum Energy Shield\n-20% to Fire Resistance' });
const found = (await engine.request('passive_search', { text: 'energise' })).list[0];
steps.passive = await engine.request('passive_allocate', { id: found.id, attribute: 'Strength' });
check('custo anunciado = pontos usados', found.cost === steps.passive.added && steps.passive.points[0][0] - steps.item.points[0][0] === found.cost, `${found.cost}`);
const tree = await engine.request('tree');
const inBuild = new Set(steps.passive.xml.match(/<Spec\s[^>]*? nodes="([^"]*)"/)[1].split(',').map(Number));
const allocated = tree.nodes.filter(n => n.allocated), nodeById = new Map(tree.nodes.map(n => [n.id, n]));
// Each link is [id, otherId, arc]; the arc (or nothing) is extra data, so only the two ids are compared here.
const linkPairs = new Set(tree.links.map(([a, b]) => [a, b].sort((x, y) => x - y).join()));
check('árvore: posição, alocadas e ligações', nodeById.size === 4914 && tree.total.nodes === 4914 && tree.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y))
  && allocated.length === inBuild.size && allocated.every(n => inBuild.has(n.id)) && linkPairs.size === tree.links.length && tree.links.every(([a, b]) => nodeById.has(a) && nodeById.has(b))
  && tree.roots.every(c => nodeById.get(c.id)?.type === 'ClassStart'), `${tree.total.nodes} nós, ${tree.total.links} ligações, ${allocated.length} alocadas`);
// Zencritic: one jewel with a radius, and Entwined Realities (Oracle) puts a Medium ring on each of the 5 allocated keystones.
const rings = tree.nodes.filter(n => n.jewelRing), ringsOf = type => rings.filter(n => n.type === type).map(n => Math.round(n.jewelRing.outer)).join();
check('árvore: círculos da joia e das keystones', ringsOf('Socket') === '1800' && ringsOf('Keystone') === '1380,1380,1380,1380,1380', `${rings.length} círculos`);
const nearNodes = tree.nodes.filter(n => n.cost > 0 && !n.ascendancy && n.cost < 6).slice(0, 5), costs = [];
for (const n of nearNodes) costs.push((await engine.request('passive_search', { text: n.name })).list.find(x => x.id === n.id)?.cost);
check('árvore: custo igual ao da busca', nearNodes.length === 5 && nearNodes.every((n, i) => costs[i] === undefined || costs[i] === n.cost) && costs.some(c => c !== undefined), costs.join(' '));
steps.swap = await engine.request('item_swap', { slot: 'Ring 2', id: 0 });
fs.writeFileSync(copyFile, steps.swap.xml);
steps.reopened = await engine.request('open', { xml: readText(copyFile), name: 'copia' });
check('cópia reaberta é igual à salva', steps.reopened.xml === steps.swap.xml);

const output = execFileSync('py', ['-I', shared + 'prova-motor/run.py', here('../../motores/v0.25.0'), here('engine-alone.lua'), buildFile, copyFile], { encoding: 'utf8', maxBuffer: 1 << 28 });
const engineOnly = {};
for (const line of output.split(/\r?\n/)) { const [tag, step, key, value] = line.split('\t'); if (tag === 'RESULT') (engineOnly[step] ??= {})[key] = Number(value); }
for (const step of Object.keys(steps)) {
  let count = 0; const wrong = [];
  for (const s of steps[step].numbers) {
    if (s.n === undefined) continue;
    const v = engineOnly[step][s.id]; count++;
    // Without decimal places the engine sometimes cuts the fraction (1.9 becomes 1) and sometimes rounds it.
    const near = x => s.decimals ? Math.abs(x - s.n) <= 0.5001 * 10 ** -s.decimals : [Math.trunc(x + 1e-9 * Math.sign(x)), Math.round(x)].includes(s.n);
    if (v === undefined || ![v, v * 100, v * 100 - 100].some(near)) wrong.push(`${s.id}: tela ${s.n}, motor ${v}`);
  }
  const damage = steps[step].skill.raw;
  check(`${labels[step]}: ${count} números iguais ao motor sozinho`, !wrong.length && Math.abs(damage - engineOnly[step].CombinedDPS) < 1e-6, `dano ${damage} ${wrong.join('; ')}`);
}

// Opening and saving without changes must not lose parts of the build. Two changes come from the engine itself:
// ModRange (item line marker without a variable value) and a repeated skill group in one item, which it merges into one.
for (const file of fs.readdirSync(shared + 'builds-teste').filter(f => f.endsWith('.xml'))) {
  const xml = readText(path.join(shared, 'builds-teste', file));
  const r = await engine.request('open', { xml, name: file });
  const countTags = t => { const c = {}; for (const [, tag] of t.matchAll(/<([A-Z]\w*)/g)) c[tag] = (c[tag] ?? 0) + 1; return c; };
  const before = countTags(xml), after = countTags(r.xml);
  const gems = t => new Set([...t.matchAll(/ nameSpec="([^"]*)"/g)].map(x => x[1]));
  const merged = before.Skill - after.Skill;
  const lost = Object.keys(before).filter(k => k !== 'ModRange' && (after[k] ?? 0) < before[k] - (k === 'Skill' || k === 'Gem' ? merged : 0)).map(k => `${k} ${before[k]}->${after[k] ?? 0}`);
  const nodeCount = t => [...t.matchAll(/<Spec\s[^>]*? nodes="([^"]*)"/g)].reduce((s, x) => s + x[1].split(',').length, 0);
  check(`${file}: nada se perde ao salvar`, !lost.length && [...gems(xml)].every(g => gems(r.xml).has(g)) && nodeCount(xml) === nodeCount(r.xml) + r.lostPassives.length, `${lost.join(', ')} | ${merged} grupos repetidos juntados | avisa passivas fora: ${r.lostPassives.join(', ') || 'nenhuma'} | ${r.skill.name} ${r.skill.text}`);
}
engine.close();
console.log(failures ? `${failures} falha(s)` : 'Tudo passou');
process.exit(failures ? 1 : 0);
