// Checks the app against the official engine running alone.
// usage: node tests/run-tests.mjs   (needs the dist built and the "py" launcher)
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
const steps = { base: await engine.request('abrir', { xml: readText(buildFile), nome: 'Zencritic' }) };
const gloves = steps.base.itens.find(i => i.slot === 'Gloves').item.texto;

// Errors must not change the build.
check('arquivo que não é build', /formato do Path of Building/.test(await errorOf(engine.request('abrir', { xml: '<a></a>', nome: 'x' }))));
check('XML quebrado', !!(await errorOf(engine.request('abrir', { xml: readText(buildFile).slice(0, 5000), nome: 'x' }))));
check('item sem sentido', /não reconheceu/.test(await errorOf(engine.request('item_texto', { slot: 'Gloves', texto: 'qualquer coisa' }))));
check('item no lugar errado', /não cabe/.test(await errorOf(engine.request('item_texto', { slot: 'Helmet', texto: gloves, novo: true }))));

steps.item = await engine.request('item_texto', { slot: 'Gloves', texto: gloves + '\n+50 to maximum Energy Shield\n-20% to Fire Resistance' });
const found = (await engine.request('passiva_buscar', { texto: 'energise' })).lista[0];
steps.passive = await engine.request('passiva_alocar', { id: found.id, atributo: 1 });
check('custo anunciado = pontos usados', found.custo === steps.passive.alocadas && steps.passive.pontos[0][0] - steps.item.pontos[0][0] === found.custo, `${found.custo}`);
const tree = await engine.request('arvore');
const inBuild = new Set(steps.passive.xml.match(/<Spec\s[^>]*? nodes="([^"]*)"/)[1].split(',').map(Number));
const allocated = tree.nos.filter(n => n.alocada), nodeById = new Map(tree.nos.map(n => [n.id, n]));
const linkPairs = new Set(tree.ligacoes.map(p => [...p].sort((a, b) => a - b).join()));
check('árvore: posição, alocadas e ligações', nodeById.size === 4914 && tree.total.nos === 4914 && tree.nos.every(n => Number.isFinite(n.x) && Number.isFinite(n.y))
  && allocated.length === inBuild.size && allocated.every(n => inBuild.has(n.id)) && linkPairs.size === tree.ligacoes.length && tree.ligacoes.flat().every(id => nodeById.has(id))
  && tree.raiz.every(c => nodeById.get(c.id)?.tipo === 'ClassStart'), `${tree.total.nos} nós, ${tree.total.ligacoes} ligações, ${allocated.length} alocadas`);
const nearNodes = tree.nos.filter(n => n.custo > 0 && !n.ascendencia && n.custo < 6).slice(0, 5), costs = [];
for (const n of nearNodes) costs.push((await engine.request('passiva_buscar', { texto: n.nome })).lista.find(x => x.id === n.id)?.custo);
check('árvore: custo igual ao da busca', nearNodes.length === 5 && nearNodes.every((n, i) => costs[i] === undefined || costs[i] === n.custo) && costs.some(c => c !== undefined), costs.join(' '));
steps.swap = await engine.request('item_trocar', { slot: 'Ring 2', id: 0 });
fs.writeFileSync(copyFile, steps.swap.xml);
steps.reopened = await engine.request('abrir', { xml: readText(copyFile), nome: 'copia' });
check('cópia reaberta é igual à salva', steps.reopened.xml === steps.swap.xml);

const output = execFileSync('py', ['-I', shared + 'prova-motor/run.py', here('../../motores/v0.25.0'), here('engine-alone.lua'), buildFile, copyFile], { encoding: 'utf8', maxBuffer: 1 << 28 });
const engineOnly = {};
for (const line of output.split(/\r?\n/)) { const [tag, step, key, value] = line.split('\t'); if (tag === 'RESULT') (engineOnly[step] ??= {})[key] = Number(value); }
for (const step of Object.keys(steps)) {
  let count = 0; const wrong = [];
  for (const s of steps[step].numeros) {
    if (s.n === undefined) continue;
    const v = engineOnly[step][s.id]; count++;
    // Without decimal places the engine sometimes cuts the fraction (1.9 becomes 1) and sometimes rounds it.
    const near = x => s.casas ? Math.abs(x - s.n) <= 0.5001 * 10 ** -s.casas : [Math.trunc(x + 1e-9 * Math.sign(x)), Math.round(x)].includes(s.n);
    if (v === undefined || ![v, v * 100, v * 100 - 100].some(near)) wrong.push(`${s.id}: tela ${s.n}, motor ${v}`);
  }
  const damage = steps[step].skill.bruto;
  check(`${labels[step]}: ${count} números iguais ao motor sozinho`, !wrong.length && Math.abs(damage - engineOnly[step].CombinedDPS) < 1e-6, `dano ${damage} ${wrong.join('; ')}`);
}

// Opening and saving without changes must not lose parts of the build. Two changes come from the engine itself:
// ModRange (item line marker without a variable value) and a repeated skill group in one item, which it merges into one.
for (const file of fs.readdirSync(shared + 'builds-teste').filter(f => f.endsWith('.xml'))) {
  const xml = readText(path.join(shared, 'builds-teste', file));
  const r = await engine.request('abrir', { xml, nome: file });
  const countTags = t => { const c = {}; for (const [, tag] of t.matchAll(/<([A-Z]\w*)/g)) c[tag] = (c[tag] ?? 0) + 1; return c; };
  const before = countTags(xml), after = countTags(r.xml);
  const gems = t => new Set([...t.matchAll(/ nameSpec="([^"]*)"/g)].map(x => x[1]));
  const merged = before.Skill - after.Skill;
  const lost = Object.keys(before).filter(k => k !== 'ModRange' && (after[k] ?? 0) < before[k] - (k === 'Skill' || k === 'Gem' ? merged : 0)).map(k => `${k} ${before[k]}->${after[k] ?? 0}`);
  const nodeCount = t => [...t.matchAll(/<Spec\s[^>]*? nodes="([^"]*)"/g)].reduce((s, x) => s + x[1].split(',').length, 0);
  check(`${file}: nada se perde ao salvar`, !lost.length && [...gems(xml)].every(g => gems(r.xml).has(g)) && nodeCount(xml) === nodeCount(r.xml) + r.passivasPerdidas.length, `${lost.join(', ')} | ${merged} grupos repetidos juntados | avisa passivas fora: ${r.passivasPerdidas.join(', ') || 'nenhuma'} | ${r.skill.nome} ${r.skill.texto}`);
}
engine.close();
console.log(failures ? `${failures} falha(s)` : 'Tudo passou');
process.exit(failures ? 1 : 0);
