// "Criar item do zero" in the real window. usage: OFICINA_EXE=<exe> PORT=9333 node tests/create-window-tests.mjs build.xml captures-folder
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { openWindow } from './window.mjs';

const [file, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333));
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
const text = s => w.run(`document.querySelector(${JSON.stringify(s)})?.innerText ?? ''`);
const idle = () => w.until("!document.querySelector('.state').textContent.includes('Calculando')");
const shot = name => w.shot(`${out}/${name}.png`);
const state = () => w.run("document.querySelector('.state').textContent");
await w.until("document.querySelectorAll('#mid .slot').length > 5"); await w.size(1360, 860); await idle(); await w.sleep(500);
// Flasks, charms and jewels have no bases to make from nothing (no rare version), so only the other empty places can be used.
const empty = await w.run("(document.querySelector('.slot.empty[data-slot=Gloves]') ?? [...document.querySelectorAll('.slot.empty')].find(s => !/^(Flask|Charm|Jewel)/.test(s.dataset.slot)))?.dataset.slot");
assert.ok(empty, 'the test build needs an empty place that takes a base (not a flask, charm or jewel): take the gloves off the build and try again');
const places = await w.run("[...document.querySelectorAll('.slot.empty')].map(s => s.dataset.slot)");
console.log('empty slots:', places.join(', '), '| usando', empty);
const slotSel = `.slot[data-slot=${JSON.stringify(empty)}]`;
await step('empty slot offers Create from scratch', async () => { await w.click(slotSel); await w.until("[...document.querySelectorAll('#det button')].some(b => b.textContent.trim() === 'Criar do zero')"); await shot('1-empty-slot'); });
await step('choose rarity and base', async () => {
  await w.click('#det button', 'Criar do zero'); await w.until("document.querySelector('#pickBase') && !document.querySelector('#pickBase').disabled", 'bases', 30000); await shot('2-create');
  assert.equal(await w.run("document.querySelector('#det .seg [aria-pressed=true]').textContent"), 'Raro');
  await w.click('#pickBase'); await w.until("document.querySelectorAll('#pickBaseListlb [role=option]').length > 3"); await w.sleep(300); await shot('3-choose-base');
  const n = await w.run("document.querySelectorAll('#pickBaseListlb [role=option]').length"); const first = await w.run("document.querySelector('#pickBaseListlb [role=option]').innerText.replace(/\\s+/g, ' ')");
  await w.click('#pickBaseListlb [role=option]'); return `${n} bases, escolhida: ${first}`;
});
await step('editor opens with the new item and Equip is already valid', async () => {
  await w.until("document.querySelector('.ed-form')", 'editor', 30000); await idle(); await w.sleep(400);
  const head = (await text('#det header')).replace(/\s+/g, ' '); assert.ok(head.includes('Item novo'), head);
  assert.equal(await w.run("document.querySelector('#det [data-go]').disabled"), false, 'Equip blocked'); assert.equal(await state(), 'Sem alterações', 'the build does not change before equipping'); await shot('4-editor');
});
await step('add a prefix', async () => {
  await w.click('#det .add-line', '＋ Adicionar prefixo'); await w.until("document.querySelectorAll('#pickMod [role=option], #pickMod ~ .listbox [role=option]').length > 0 || document.querySelector('#pickModlb [role=option]')", 'lista'); await w.click('#pickModlb [role=option]'); await w.sleep(600); await idle();
  const rows = await w.run("document.querySelectorAll('.mods .mod').length"); assert.ok(rows >= 1, 'linhas ' + rows); await shot('5-with-prefix');
});
await step('equip: the slot is no longer empty and the change enters the history', async () => {
  await w.click('#det [data-go]'); await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'", 'changed', 60000); await idle(); await w.sleep(500);
  assert.equal(await w.run(`document.querySelector(${JSON.stringify(slotSel)}).classList.contains('empty')`), false); const done = await text('#done'); assert.ok(done.includes('Criado e equipado'), done); await shot('6-equipped');
  assert.ok(await w.run("[...document.querySelectorAll('.buildbar button')].some(b => b.textContent.trim() === 'Desfazer' && !b.disabled)"));
});
await step('undo leaves the slot empty again', async () => {
  await w.click('.buildbar button', 'Desfazer'); await w.until("document.querySelector('.state').textContent === 'Sem alterações'", 'desfeito', 60000); await idle(); await w.sleep(400);
  assert.equal(await w.run(`document.querySelector(${JSON.stringify(slotSel)}).classList.contains('empty')`), true);
});
await step('cancelling the edit does not change the build', async () => {
  await w.click(slotSel); await w.click('#det button', 'Criar do zero'); await w.until("document.querySelector('#pickBase') && !document.querySelector('#pickBase').disabled"); await w.click('#det .seg button', 'Mágico'); await w.click('#pickBase'); await w.until("document.querySelector('#pickBaseListlb [role=option]')"); await w.click('#pickBaseListlb [role=option]');
  await w.until("document.querySelector('.ed-form')", 'editor', 30000); await idle(); await shot('7-magic'); await w.click('#det button', 'Cancelar'); await w.sleep(300); assert.equal(await state(), 'Sem alterações');
});
for (const [name, width, height] of [['1000', 1000, 640], ['400', 400, 700]]) await step('janela ' + name, async () => {
  await w.size(width, height); await w.sleep(300); const x = await w.run('document.documentElement.scrollWidth - innerWidth'); await shot(`20-window-${name}`); assert.ok(x <= 1, 'rolagem lateral ' + x);
});
const bad = [...new Set(w.problems)].filter(p => !p.includes('favicon')); console.log('problems in the console:', bad); if (bad.length) process.exitCode = 1;
w.close(); process.exit(process.exitCode);
