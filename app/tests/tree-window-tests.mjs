// The tree screen in the real window: map drawn, search, details, allocate with path, remove, attribute dialog, cancel, keyboard, undo.
// A second engine makes the same changes: the numbers on screen must be the ones it answers.
// usage: OFICINA_EXE=<package exe> PORT=9333 node tests/tree-window-tests.mjs build-copy.xml captures-folder
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { startEngine } from './bridge-client.mjs';
import { openWindow } from './window.mjs';

const [file, out] = process.argv.slice(2), J = JSON.stringify; mkdirSync(out, { recursive: true });
const e = startEngine(process.env.OFICINA_EXE), s0 = await e.request('open', { xml: readFileSync(file, 'utf8'), name: 'x' });
const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333));
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); await recover().catch(() => {}); } };
const text = s => w.run(`document.querySelector(${J(s)})?.innerText ?? ''`), flat = async s => (await text(s)).replace(/\s*\n\s*/g, ' | ');
const idle = () => w.until("!document.querySelector('.state').textContent.includes('Calculando')");
const shot = name => w.shot(`${out}/${name}.png`);
const recover = async () => {
  await w.key('Escape'); if (await w.run("!!document.querySelector('dialog[open]')")) await w.run("document.querySelector('dialog[open]').close()");
  for (let i = 0; i < 6 && await w.run("document.querySelector('.state').textContent !== 'Sem alterações'"); i++) { await idle(); await w.click('.buildbar button', 'Desfazer'); await w.sleep(150); }
};
const undo = async () => { for (let i = 0; i < 6 && await w.run("document.querySelector('.state').textContent !== 'Sem alterações'"); i++) { await idle(); await w.until("document.querySelector('.state').textContent === 'Sem alterações' || [...document.querySelectorAll('.buildbar button')].find(b => b.textContent.trim() === 'Desfazer' && !b.disabled)", 'desfazer pronto', 20000).catch(async x => { throw new Error(x.message + ' ' + await w.run("JSON.stringify([document.querySelector('.state').textContent, [...document.querySelectorAll('.buildbar button')].map(b => b.textContent + b.disabled)])")); }); if (await w.run("document.querySelector('.state').textContent === 'Sem alterações'")) break; await w.click('.buildbar button', 'Desfazer'); await w.sleep(400); } await idle(); };
const dirty = () => w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'");
// The first passive found by the second engine that costs a point and has no attribute choice.
const hits = await e.request('passive_search', { text: 'a' }), plain = hits.list.filter(h => !h.allocated && h.path?.length && !h.needsAttribute && h.type !== 'Ascendancy' && !h.ascendancy);
let attr = hits.list.find(h => !h.allocated && h.needsAttribute && h.path);
for (const t of ['attribute', 'strength', 'dexterity', 'intelligence', 'any']) if (!attr) attr = (await e.request('passive_search', { text: t })).list.find(h => !h.allocated && h.needsAttribute && h.path);
const target = plain[0]; console.log('alvo', target.name, '| atributo', attr?.name);
const search = async t => { await w.click('input[type=search]'); await w.run('document.activeElement.select()'); await w.type(t); await w.until("document.querySelector('.tree-count')?.textContent && !document.querySelector('.tree-count').textContent.includes('Procurando')", 'busca', 15000); };
const res = async () => (await text('#summary-panel')).replace(/\s+/g, ' ');

await step('open the tree', async () => {
  await w.until("document.querySelectorAll('#mid .slot').length > 5"); await w.size(1360, 860); await idle(); await w.click('[role=tab]', 'Árvore');
  await w.until("document.querySelector('.tree-map canvas') && !document.querySelector('.tree-map-wait')?.offsetParent", 'map', 60000); await w.sleep(500); await shot('1-tree');
  const px = await w.run("(c => { const r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })(document.querySelector('.tree-map canvas'))"); assert.ok(px[0] > 300 && px[1] > 200, 'map has no size ' + px);
  assert.equal(await w.run("!!document.querySelector('.tree-map-wait')?.offsetParent"), false); return px.join('x');
});
await step('pontos e modos', async () => {
  const t = await flat('.tree-pts'); assert.ok(/Normais/.test(t) && /Armas 1/.test(t) && /Ascend/.test(t), t);
  const used = s0.points?.[0]; assert.ok(t.includes(`${used[0]} de ${used[1]}`), t + ' esperado ' + used); return t;
});
await step('nothing over the map', async () => assert.equal(await w.run("(m => [...document.querySelectorAll('#mid .tree-pts, #mid .tree-bar, #det, .search')].some(x => { const a = x.getBoundingClientRect(), b = m.getBoundingClientRect(); return a.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }))(document.querySelector('.tree-map'))"), false));
await step('busca vazia', async () => { await search('zz'); await w.click('input[type=search]'); await w.key('Escape'); return await flat('.search'); });
await step('busca por nome', async () => { await search(target.name.slice(0, 5)); const t = await flat('.tree-list'); assert.ok(t.includes(target.name), 'missing ' + target.name); await shot('2-search'); return t.slice(0, 160); });
await step('escolher resultado mostra a ficha', async () => {
  await w.click('.tree-hit', target.name); await w.until("document.querySelector('#det').innerText.includes('Se alocar') || document.querySelector('#det').innerText.includes('Custo')", 'ficha', 20000);
  await w.until("!document.querySelector('#det').innerText.includes('Calculando')", 'simulation', 30000); await shot('3-details'); return (await flat('#det')).slice(0, 300);
});
await step('allocate with the path', async () => {
  const want = await e.request('passive_allocate', { id: target.id, mode: 0 });
  await w.click('#det button', 'Alocar'); await dirty(); await idle(); await w.sleep(300); await shot('4-allocated');
  const r = await res(); assert.ok(r.includes(want.numbers.find(n => n.id === 'TotalEHP').text), 'EHP different'); if (want.skill?.text) assert.ok(r.includes(want.skill.text), 'damage different');
  const pts = await flat('.tree-pts'); assert.ok(pts.includes(`${want.points[0][0]} de ${want.points[0][1]}`), pts);
  await undo(); await e.request('open', { xml: s0.xml, name: 'x' }); return pts;
});
await step('remover', async () => {
  await w.click('#det button', 'Alocar'); await dirty(); await idle(); await w.sleep(200);
  await w.until("[...document.querySelectorAll('#det button')].some(b => /^Remover/.test(b.textContent))", 'remove button', 15000);
  await w.click('#det button', 'Remover'); await w.sleep(300); await idle(); await shot('5-removed');
  for (let i = 0; i < 4 && await w.run("document.querySelector('.state').textContent !== 'Sem alterações'"); i++) { await undo(); }
});
if (attr) await step('attribute: open and cancel', async () => {
  await search(attr.name.slice(0, 6)); await w.click('.tree-hit', attr.name); await w.until("document.querySelector('#det').innerText.includes(" + J(attr.name) + ")", 'ficha', 20000);
  await w.until("[...document.querySelectorAll('#det button')].some(b => /^Escolher atributo/.test(b.textContent))", 'button', 20000); const before = await res(); await w.click('#det button', 'Escolher atributo'); await w.until("document.querySelector('dialog[open]')"); await shot('6-attribute');
  const t = await flat('dialog[open]'); assert.ok(/Força|Destreza|Inteligência|Strength|Dexterity|Intelligence/.test(t), t);
  await w.key('Escape'); await w.until("!document.querySelector('dialog[open]')"); await w.sleep(200); assert.equal(await w.run("document.querySelector('.state').textContent"), 'Sem alterações'); assert.equal(await res(), before); return t.slice(0, 160);
});
if (attr) await step('atributo: escolher', async () => {
  await w.click('#det button', 'Escolher atributo'); await w.until("document.querySelector('dialog[open]')"); await w.click('dialog[open] button.attr-op'); await dirty(); await idle(); await w.sleep(300);
  await undo(); await e.request('open', { xml: s0.xml, name: 'x' });
});
await step('keyboard on the map', async () => {
  await w.run("document.querySelector('.tree-map canvas').focus()"); const z = () => w.run("document.querySelector('.tree-map canvas').width");
  await w.key('+'); await w.key('-'); await w.key('0'); await w.key('ArrowLeft'); await w.key('ArrowLeft', 8); await w.key('Escape'); assert.equal(await w.run("document.querySelector('.state').textContent"), 'Sem alterações'); return await z();
});
await step('undo from the keyboard', async () => {
  await search(target.name.slice(0, 5)); await w.click('.tree-hit', target.name); await w.until("[...document.querySelectorAll('#det button')].some(b => /^Alocar/.test(b.textContent))", 'button', 20000);
  await w.click('#det button', 'Alocar'); await dirty(); await idle(); await w.sleep(2500); await w.run("document.querySelector('.tree-map canvas').focus()"); for (const type of ['rawKeyDown', 'keyUp']) await w.send('Input.dispatchKeyEvent', { type, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 }); await w.until("document.querySelector('.state').textContent === 'Sem alterações'", 'desfeito', 30000);
});
for (const [name, width, height] of [['1920', 1920, 1080], ['1000', 1000, 640], ['800', 800, 640], ['400', 400, 700]]) await step('janela ' + name, async () => {
  await w.size(width, height); await w.sleep(250); const x = await w.run('document.documentElement.scrollWidth - innerWidth'); await shot(`20-window-${name}`); assert.ok(x <= 1, 'rolagem lateral ' + x);
});
const bad = [...new Set(w.problems)].filter(p => !p.includes('favicon')); console.log('problems in the console:', bad); if (bad.length) process.exitCode = 1;
w.close(); e.close(); process.exit(process.exitCode);
