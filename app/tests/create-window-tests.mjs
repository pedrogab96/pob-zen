// "Criar item do zero" in the real window. usage: OFICINA_EXE=<exe> PORT=9333 node tests/create-window-tests.mjs build.xml captures-folder
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { openWindow } from './window.mjs';

const [file, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333));
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERRO', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
const text = s => w.run(`document.querySelector(${JSON.stringify(s)})?.innerText ?? ''`);
const idle = () => w.until("!document.querySelector('.state').textContent.includes('Calculando')");
const shot = name => w.shot(`${out}/${name}.png`);
const state = () => w.run("document.querySelector('.state').textContent");
await w.until("document.querySelectorAll('#mid .slot').length > 5"); await w.size(1360, 860); await idle(); await w.sleep(500);
const empty = await w.run("(document.querySelector('.slot.empty[data-slot=Gloves]') ?? document.querySelector('.slot.empty'))?.dataset.slot"); assert.ok(empty, 'a build de teste precisa de um espaço vazio');
const places = await w.run("[...document.querySelectorAll('.slot.empty')].map(s => s.dataset.slot)");
console.log('espaços vazios:', places.join(', '), '| usando', empty);
const slotSel = `.slot[data-slot=${JSON.stringify(empty)}]`;
await step('espaço vazio oferece Criar do zero', async () => { await w.click(slotSel); await w.until("[...document.querySelectorAll('#det button')].some(b => b.textContent.trim() === 'Criar do zero')"); await shot('1-espaco-vazio'); });
await step('escolher raridade e base', async () => {
  await w.click('#det button', 'Criar do zero'); await w.until("document.querySelector('#pickBase') && !document.querySelector('#pickBase').disabled", 'bases', 30000); await shot('2-criar');
  assert.equal(await w.run("document.querySelector('#det .seg [aria-pressed=true]').textContent"), 'Raro');
  await w.click('#pickBase'); await w.until("document.querySelectorAll('#pickBaseListlb [role=option]').length > 3"); await w.sleep(300); await shot('3-escolher-base');
  const n = await w.run("document.querySelectorAll('#pickBaseListlb [role=option]').length"); const first = await w.run("document.querySelector('#pickBaseListlb [role=option]').innerText.replace(/\\s+/g, ' ')");
  await w.click('#pickBaseListlb [role=option]'); return `${n} bases, escolhida: ${first}`;
});
await step('editor abre com o item novo e Equipar já vale', async () => {
  await w.until("document.querySelector('.ed-form')", 'editor', 30000); await idle(); await w.sleep(400);
  const head = (await text('#det header')).replace(/\s+/g, ' '); assert.ok(head.includes('Item novo'), head);
  assert.equal(await w.run("document.querySelector('#det [data-go]').disabled"), false, 'Equipar travado'); assert.equal(await state(), 'Sem alterações', 'a build não muda antes de equipar'); await shot('4-editor');
});
await step('adicionar um prefixo', async () => {
  await w.click('#det .add-line', '＋ Adicionar prefixo'); await w.until("document.querySelectorAll('#pickMod [role=option], #pickMod ~ .listbox [role=option]').length > 0 || document.querySelector('#pickModlb [role=option]')", 'lista'); await w.click('#pickModlb [role=option]'); await w.sleep(600); await idle();
  const rows = await w.run("document.querySelectorAll('.mods .mod').length"); assert.ok(rows >= 1, 'linhas ' + rows); await shot('5-com-prefixo');
});
await step('equipar: o espaço deixa de estar vazio e a mudança entra no histórico', async () => {
  await w.click('#det [data-go]'); await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'", 'mudou', 60000); await idle(); await w.sleep(500);
  assert.equal(await w.run(`document.querySelector(${JSON.stringify(slotSel)}).classList.contains('empty')`), false); const done = await text('#done'); assert.ok(done.includes('Criado e equipado'), done); await shot('6-equipado');
  assert.ok(await w.run("[...document.querySelectorAll('.buildbar button')].some(b => b.textContent.trim() === 'Desfazer' && !b.disabled)"));
});
await step('desfazer deixa o espaço vazio de novo', async () => {
  await w.click('.buildbar button', 'Desfazer'); await w.until("document.querySelector('.state').textContent === 'Sem alterações'", 'desfeito', 60000); await idle(); await w.sleep(400);
  assert.equal(await w.run(`document.querySelector(${JSON.stringify(slotSel)}).classList.contains('empty')`), true);
});
await step('cancelar na edição não muda a build', async () => {
  await w.click(slotSel); await w.click('#det button', 'Criar do zero'); await w.until("document.querySelector('#pickBase') && !document.querySelector('#pickBase').disabled"); await w.click('#det .seg button', 'Mágico'); await w.click('#pickBase'); await w.until("document.querySelector('#pickBaseListlb [role=option]')"); await w.click('#pickBaseListlb [role=option]');
  await w.until("document.querySelector('.ed-form')", 'editor', 30000); await idle(); await shot('7-magico'); await w.click('#det button', 'Cancelar'); await w.sleep(300); assert.equal(await state(), 'Sem alterações');
});
for (const [name, width, height] of [['1000', 1000, 640], ['400', 400, 700]]) await step('janela ' + name, async () => {
  await w.size(width, height); await w.sleep(300); const x = await w.run('document.documentElement.scrollWidth - innerWidth'); await shot(`20-janela-${name}`); assert.ok(x <= 1, 'rolagem lateral ' + x);
});
const bad = [...new Set(w.problems)].filter(p => !p.includes('favicon')); console.log('problemas no console:', bad); if (bad.length) process.exitCode = 1;
w.close(); process.exit(process.exitCode);
