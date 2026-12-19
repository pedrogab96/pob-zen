// "Todos os números" and "Comparar" in the real window. A second engine gives the numbers to expect.
// usage: OFICINA_EXE=<package exe> PORT=9333 node tests/compare-window-tests.mjs build-copy.xml other-build.xml captures-folder
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { startEngine } from './bridge-client.mjs';
import { openWindow } from './window.mjs';

const [file, otherFile, out] = process.argv.slice(2), J = JSON.stringify; mkdirSync(out, { recursive: true });
const xml = readFileSync(file, 'utf8'), otherXml = readFileSync(otherFile, 'utf8');
const e = startEngine(process.env.OFICINA_EXE), mine = await e.request('open', { xml, name: 'x' }), other = await e.request('open', { xml: otherXml, name: 'KingPin' });
const hits = await e.request('open', { xml, name: 'x' }).then(() => e.request('passive_search', { text: 'a' })), target = hits.list.find(h => !h.allocated && h.path?.length && !h.needsAttribute && !h.ascendancy && h.type !== 'Ascendancy');
const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333));
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
const text = s => w.run(`document.querySelector(${J(s)})?.innerText ?? ''`), flat = async s => (await text(s)).replace(/\s*\n\s*/g, ' | ');
const idle = () => w.until("!document.querySelector('.state').textContent.includes('Calculando')");
const shot = name => w.shot(`${out}/${name}.png`);
const tab = async name => { await w.click('[role=tab]', name); await w.sleep(200); await idle(); };
const same = a => (a ?? '').replace(/\s+/g, ' ');
const undo = async () => { for (let i = 0; i < 6 && await w.run("document.querySelector('.state').textContent !== 'Sem alterações'"); i++) { await idle(); await w.until("document.querySelector('.state').textContent === 'Sem alterações' || [...document.querySelectorAll('.buildbar button')].find(b => b.textContent.trim() === 'Desfazer' && !b.disabled)", 'desfazer pronto', 20000); if (await w.run("document.querySelector('.state').textContent === 'Sem alterações'")) break; await w.click('.buildbar button', 'Desfazer'); await w.sleep(500); } await idle(); };

await step('numbers with no change', async () => {
  await w.until("document.querySelectorAll('#mid .slot').length > 5"); await w.size(1360, 860); await idle(); await tab('Todos os números'); await w.sleep(300);
  const t = await flat('.numbers'); assert.ok(t.includes('Ainda não mudou nada'), t.slice(0, 200)); assert.equal(await w.run("[...document.querySelectorAll('.numbers th')].some(h => h.textContent === 'Antes')"), false, 'Before column with no change');
  assert.ok(await w.run("document.querySelectorAll('.numbers table').length >= 3"), 'poucas tabelas'); await shot('1-numbers-no-change');
  const all = same(await text('.numbers')); assert.ok(all.includes(mine.skill.text), 'dano ' + mine.skill.text); return all.length + ' caracteres';
});
await step('change a passive and see the differences', async () => {
  await tab('Árvore'); await w.until("document.querySelector('.tree-map canvas') && !document.querySelector('.tree-map-wait')?.offsetParent", 'map', 60000);
  await w.click('input[type=search]'); await w.type(target.name.slice(0, 5)); await w.until("document.querySelector('.tree-count')?.textContent && !document.querySelector('.tree-count').textContent.includes('Procurando')", 'busca', 15000);
  await w.click('.tree-hit', target.name); await w.until("[...document.querySelectorAll('#det button')].some(b => /^Alocar/.test(b.textContent))", 'button', 20000);
  const want = await e.request('passive_allocate', { id: target.id, mode: 0 }); await e.request('open', { xml, name: 'x' });
  await w.click('#det button', 'Alocar'); await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'"); await idle(); await w.sleep(500);
  await tab('Todos os números'); await w.sleep(300);
  const t = same(await text('.numbers')); assert.ok(t.includes(target.name), 'change phrase without ' + target.name); assert.ok(/Antes/.test(t) && /Agora/.test(t) && /Diferença/.test(t), 'colunas');
  assert.ok(t.includes(want.skill.text) || t.includes(want.numbers.find(n => n.id === 'TotalEHP').text), 'numbers of the second engine'); await shot('2-numbers-with-change');
  const rows = await w.run("document.querySelectorAll('.numbers tbody tr').length"), changed = await w.run("document.querySelectorAll('.numbers tr.changed').length");
  assert.ok(changed > 0 && changed < rows, `changed rows ${changed} of ${rows}`);
  await w.click('.numbers input[type=checkbox]'); await w.sleep(200); const only = await w.run("document.querySelectorAll('.numbers tbody tr').length"); assert.equal(only, changed, 'only what changed');
  assert.equal(await w.run("document.querySelectorAll('.numbers tbody tr:not(.changed)').length"), 0); await shot('3-numbers-only-what-changed');
  const words = await w.run("[...document.querySelectorAll('.numbers td.dif.better small, .numbers td.dif.worse small')].every(s => /ganho|perda|melhora|piora/.test(s.textContent))"); assert.ok(words, 'colour without a word');
  await w.click('.numbers input[type=checkbox]'); return `${changed} de ${rows} linhas mudaram`;
});
await step('undo goes back to the clean state', async () => { await undo(); assert.equal(await w.run("document.querySelector('.state').textContent"), 'Sem alterações'); await tab('Todos os números'); assert.ok((await text('.numbers')).includes('Ainda não mudou nada')); });
await step('compare: opens the tab with the other build', async () => {
  assert.equal(await w.run("[...document.querySelectorAll('[role=tab]')].some(t => t.textContent.trim() === 'Comparar')"), false);
  assert.equal(await w.run("[...document.querySelectorAll('.buildbar button')].some(b => b.textContent.trim() === 'Comparar' && !b.disabled)"), true, 'Compare button');
  await w.run(`chrome.webview.dispatchEvent(new MessageEvent('message', { data: { type: 'file', path: null, name: 'KingPin', xml: ${J(otherXml)}, compare: true } }))`);
  await w.until("[...document.querySelectorAll('[role=tab]')].some(t => t.textContent.trim() === 'Comparar' && t.getAttribute('aria-selected') === 'true')", 'aba Comparar', 60000);
  await w.until("document.querySelector('.compare') && !document.querySelector('.tree-map-wait')?.offsetParent", 'map', 60000); await w.sleep(800); await idle(); await shot('4-compare');
  const top = same(await text('.cmp-top')); assert.ok(top.includes('KingPin') && top.includes('Esta:') && top.includes('Outra:'), top);
  const head = same(await text('.cmp-head')); assert.ok(head.includes(mine.skill.text) && head.includes(other.skill.text), `resumo ${head} esperado ${mine.skill.text} / ${other.skill.text}`);
  assert.equal(await w.run("document.querySelector('.state').textContent"), 'Sem alterações'); return head.slice(0, 160);
});
await step('compare: skills, equipment and numbers', async () => {
  assert.ok(await w.run("document.querySelectorAll('.cmp-skill-row').length > 0"), 'no skills');
  const gear = await w.run("document.querySelectorAll('#cGear ~ table tbody tr').length"); assert.ok(gear > 3, 'equipamento ' + gear);
  const nums = await w.run("document.querySelectorAll('#cNums ~ .numbers-grid table').length"); assert.ok(nums >= 3, 'number tables ' + nums);
  const b = same(await text('#cNums ~ .numbers-grid')); for (const n of [other.skill.text]) assert.ok(b.includes(n), 'falta ' + n); return `${gear} lugares, ${nums} tabelas`;
});
await step('compare: tree with the right difference', async () => {
  const nodes = x => { const active = +(x.match(/<Tree[^>]*\bactiveSpec="(\d+)"/)?.[1] ?? 1), specs = x.match(/<Spec\b[^>]*>/g) ?? []; return new Set((specs[active - 1]?.match(/\bnodes="([^"]*)"/)?.[1] ?? '').split(',').filter(Boolean)); }, a = nodes(mine.xml), b = nodes(other.xml);
  const onlyA = [...a].filter(x => !b.has(x)).length, onlyB = [...b].filter(x => !a.has(x)).length, both = [...a].filter(x => b.has(x)).length;
  const t = same(await text('#cTree').then(() => w.run("document.querySelector('#cTree').closest('section').innerText")));
  if (/versões diferentes/.test(t)) return 'trees of different versions: ' + t.slice(0, 100);
  assert.ok(t.includes(`${both} passivas em comum`), `in common ${both}: ${t.slice(0, 200)}`); assert.ok(t.includes(`${onlyA} passivas`) && t.includes(`${onlyB} passivas`), `only one: ${onlyA}/${onlyB}`);
  assert.equal(await w.run("document.querySelector('.cmp-map canvas') !== null"), true); const px = await w.run("(r => [Math.round(r.width), Math.round(r.height)])(document.querySelector('.cmp-map canvas').getBoundingClientRect())"); assert.ok(px[0] > 300 && px[1] > 200, 'map ' + px);
  await w.run("document.querySelector('.cmp-map').scrollIntoView()"); await w.sleep(300); await shot('5-compare-tree'); return `${both} in common, ${onlyA} only here, ${onlyB} only there, map ${px}`;
});
await step('compare: clicking the map does not change the build', async () => {
  if (!await w.run("!!document.querySelector('.cmp-map canvas')")) return 'no map (different versions)';
  await w.run("document.querySelector('.cmp-map canvas').focus()"); await w.key('Enter'); await w.click('.cmp-map canvas'); await w.sleep(400);
  assert.equal(await w.run("document.querySelector('.state').textContent"), 'Sem alterações');
});
await step('the open build stays the same in the Tree', async () => {
  await tab('Árvore'); await w.until("document.querySelector('.tree-map canvas') && !document.querySelector('.tree-map-wait')?.offsetParent", 'map', 60000); await w.sleep(400);
  const r = same(await text('#summary-panel')); assert.ok(r.includes(mine.skill.text), 'resumo mudou: ' + r.slice(0, 120)); await tab('Comparar');
});
for (const [name, width, height] of [['1920', 1920, 1080], ['1000', 1000, 640], ['800', 800, 640], ['400', 400, 700]]) await step('janela ' + name, async () => {
  await w.size(width, height); await w.sleep(300); const x = await w.run('document.documentElement.scrollWidth - innerWidth'); await shot(`20-window-${name}`); assert.ok(x <= 1, 'rolagem lateral ' + x);
});
await step('stop comparing', async () => {
  await w.size(1360, 860); await w.click('.compare button', 'Parar de comparar'); await w.sleep(400);
  assert.equal(await w.run("[...document.querySelectorAll('[role=tab]')].some(t => t.textContent.trim() === 'Comparar')"), false); assert.equal(await w.run("document.querySelector('[role=tab][aria-selected=true]').textContent.trim()"), 'Equipamento');
});
const bad = [...new Set(w.problems)].filter(p => !p.includes('favicon')); console.log('problems in the console:', bad); if (bad.length) process.exitCode = 1;
w.close(); e.close(); process.exit(process.exitCode);
