// The whole path of the equipment screen, with real clicks and keys in the real window. Build file = a copy.
// usage: OFICINA_EXE=<package exe> node tests/equipment-window-tests.mjs build-copy.xml captures-folder
import assert from 'node:assert/strict';
import { openWindow } from './window.mjs';
import { startEngine } from './bridge-client.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
const file = process.argv[2], out = process.argv[3]; mkdirSync(out, { recursive: true });
const e = startEngine(), s0 = await e.request('open', { xml: readFileSync(file, 'utf8'), name: 'x' });
const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333));
const step = async (name, f) => { try { const r = await f(); console.log('ok ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n')[0]); await w.shot(`${out}/error-${name.replace(/\W+/g, '-')}.png`); } };
const text = s => w.run(`document.querySelector(${JSON.stringify(s)})?.innerText ?? ''`);
const big = () => w.run(`[...document.querySelectorAll('#summary-panel *')].filter(x => !x.children.length && /^[\\d.,]+$/.test(x.textContent.trim())).map(x => x.textContent.trim())`);
const slot = s => `#mid .slot[data-slot="${s}"]`;
const idle = () => w.until("!document.querySelector('.state').textContent.includes('Calculando') && !document.querySelector('#det [aria-busy=true]')");
await step('open', async () => { await w.until(`document.querySelectorAll('#mid .slot').length > 10`); await w.size(1920, 1080); await idle(); await w.sleep(1200); });
const start = await big();
await step('ficha', async () => { await w.click(slot('Weapon 1')); await w.until("document.querySelector('#dTitle').textContent.includes('Golem')"); await w.shot(`${out}/2-details.png`); return (await text('#det')).replaceAll('\n', ' | ').slice(0, 500); });
await step('trocar lista', async () => { await w.click('#det button', 'Trocar ou tirar'); await w.until("document.querySelector('#det .opts')"); await w.shot(`${out}/3-swap.png`); return (await text('#det')).replaceAll('\n', ' | ').slice(0, 300); });
const wp = s0.items.find(s => s.slot === 'Weapon 1'), other = wp.options.find(o => o.id !== wp.item.id);
await step('preview', async () => {
  await w.click(other ? '#det .opt' : '#det button', other ? undefined : 'Tirar e deixar');
  await w.until("document.querySelector('#det table')"); await w.shot(`${out}/4-preview.png`);
  assert.deepEqual(await big(), start, 'the preview touched the summary');
  const p = await e.request('item_swap_preview', { slot: 'Weapon 1', id: other?.id ?? 0 }), t = await text('#det table');
  if (p.damage) assert.ok(t.includes(p.damage.after.text), 'preview damage'); else assert.ok(p.minion && (await text('#det')).includes('dano de minion'), 'no damage: only valid for minion, with a notice'); return t.replaceAll('\n', ' ').slice(0, 260);
});
await step('equip', async () => {
  await w.click('#det [data-go]'); await w.until("document.querySelector('#done')"); await w.shot(`${out}/5-equipped.png`);
  const real = await e.request('item_swap', { slot: 'Weapon 1', id: other?.id ?? 0 });
  const now = await text('#summary-panel'); assert.ok(now.includes(real.skill.text) && now.includes(real.numbers.find(n => n.id === 'TotalEHP').text), 'resumo igual ao motor');
  assert.equal(await w.run('document.activeElement.dataset.slot'), 'Weapon 1'); return await text('#done');
});
await step('undo', async () => { await w.click('.buildbar button', 'Desfazer'); await w.until(`document.querySelector('#summary-panel').innerText.includes(${JSON.stringify(s0.skill.text)})`); await idle(); await w.sleep(100); assert.deepEqual(await big(), start); return await text('.state'); });
await step('editar', async () => { await w.click(slot('Helmet')); await w.click('#det button', 'Editar'); await w.until("document.querySelectorAll('#det .mod').length > 3"); await idle(); await w.shot(`${out}/6-edit.png`); return (await text('#det')).replaceAll('\n', ' | ').slice(0, 900); });
await step('edit: everything at maximum', async () => { await w.click('#edMax'); await w.sleep(60); await idle(); await w.shot(`${out}/7-maximum.png`); return (await text('#impact')).replaceAll('\n', ' '); });
await step('edit: take off, put back', async () => {
  const n = await w.run("document.querySelectorAll('#det .mod:not(.gone)').length"); await w.click('#det .mod-del'); await w.until("document.querySelector('#det .mod.gone')"); await idle();
  assert.equal(await w.run("document.querySelectorAll('#det .mod:not(.gone)').length"), n - 1); await w.shot(`${out}/8-taken-off.png`);
});
await step('editar: adicionar', async () => { await w.click('#det .add-line'); await w.until("document.querySelector('dialog.pick[open]')"); await w.type('mana'); await w.sleep(100); await w.shot(`${out}/9-add.png`); const opts = await w.run("document.querySelectorAll('.pick [role=option]').length"); await w.key('Enter'); await w.until("!document.querySelector('dialog.pick')"); await w.sleep(60); await idle(); return opts + ' options'; });
await step('edit: value out of range', async () => { await w.click('#det .boxes input'); await w.run("document.activeElement.select()"); await w.type('abc'); await w.key('Enter'); await w.until("document.querySelector('.box-err')"); await w.shot(`${out}/10-wrong-value.png`); await w.key('Escape'); return await w.run("document.querySelector('.box-err')?.textContent ?? 'cleared with Esc'"); });
await step('editar: qualidade', async () => { await w.click('#det [aria-label="Diminuir qualidade %"]'); await w.sleep(60); await idle(); return await w.run("[...document.querySelectorAll('.stepper')].map(x => x.innerText.replace(/\\n/g,' ') + x.querySelector('input').value).join(' ; ')"); });
await step('editar: sair e continuar', async () => { const before = await text('#impact'); await w.click(slot('Boots')); await w.click(slot('Helmet')); await w.click('#det button', 'Continuar edição'); await w.until("document.querySelector('#impact')"); await idle(); assert.equal(await text('#impact'), before); });
await step('edit: equip', async () => { await w.click('#det [data-go]'); await w.until("document.querySelector('#done')"); await w.shot(`${out}/11-edited.png`); return await text('#done'); });
await step('edit: undo', async () => { await w.click('#done button', 'Desfazer'); await w.until(`document.querySelector('#summary-panel').innerText.includes(${JSON.stringify(s0.skill.text)})`); await idle(); await w.sleep(100); assert.deepEqual(await big(), start); });
await step('take off the helmet and undo', async () => { await w.click(slot('Helmet')); await w.click('#det button', 'Trocar ou tirar'); await w.click('#det button', 'Tirar e deixar'); await w.until("document.querySelector('#det table')"); await w.click('#det [data-go]'); await w.until("document.querySelector('#done')"); const t = await text('#done'); await w.shot(`${out}/12-empty.png`); await w.click('#done button', 'Desfazer'); await w.until(`!document.querySelector('#mid .slot.empty[data-slot=Helmet]')`); await idle(); await w.sleep(100); assert.deepEqual(await big(), start); return t; });
const sample = readFileSync(new URL('./items-pt.txt', import.meta.url), 'utf8').replaceAll('\r\n', '\n').split('\n=====\n')[0];
await step('colar', async () => {
  await w.run(`(() => { const d = new DataTransfer(); d.setData('text/plain', ${JSON.stringify(sample)}); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })()`);
  await w.until("document.querySelector('#det table')"); await w.shot(`${out}/13-paste.png`); return (await text('#det .body')).replaceAll('\n', ' | ').slice(0, 300);
});
await step('paste: equip', async () => { await w.click('#det [data-go]'); await w.until("document.querySelector('#done')"); const t = await text('#done'); await w.click('#done button', 'Desfazer'); await w.until(`document.querySelector('#summary-panel').innerText.includes(${JSON.stringify(s0.skill.text)})`); await idle(); return t; });
await step('conjunto II e volta', async () => { await w.click('#sets button', 'II'); await w.until("document.querySelectorAll('#sets button')[1].getAttribute('aria-pressed') === 'true'"); await idle(); await w.shot(`${out}/14-set2.png`); const t = (await text('#mid')).split('\n').slice(0, 8).join(' | '); await w.click('#sets button', 'I'); await w.until("document.querySelectorAll('#sets button')[0].getAttribute('aria-pressed') === 'true'"); await idle(); await w.sleep(100); assert.deepEqual(await big(), start); return t; });
await step('empty slot', async () => { await w.click(slot('Flask 1')); await w.shot(`${out}/15-empty-slot.png`); return (await text('#det')).replaceAll('\n', ' | '); });
await step('avisos', async () => { await w.click('[role=tab]', 'Avisos'); await w.until("document.querySelector('.notices')"); await w.shot(`${out}/16-notices.png`); return (await text('.notices')).replaceAll('\n', ' | ').slice(0, 500); });
await step('area not rebuilt yet', async () => { await w.click('[role=tab]', 'Árvore'); await w.shot(`${out}/17-tree.png`); await w.click('[role=tab]', 'Equipamento'); });
await step('import wrong code', async () => { await w.click('.buildbar button', 'Mais'); await w.click('[role=menuitem]', 'Importar código'); await w.until("document.querySelector('dialog[open]')"); await w.type('wrong code'); await w.click('dialog button', 'Abrir build'); await w.until("document.querySelector('#codeErr').textContent"); await w.shot(`${out}/18-code.png`); const t = await text('#codeErr'); await w.key('Escape'); await w.until("!document.querySelector('dialog')"); return t; });
await step('teclado', async () => {
  await w.run("document.activeElement.blur(); document.querySelector('.buildbar button:not(:disabled)').focus()"); const path = [];
  for (let i = 0; i < 12; i++) { await w.key('Tab'); path.push(await w.run("(x => (x.getAttribute('aria-label') || x.textContent.trim()).slice(0, 24) + (getComputedStyle(x).outlineStyle === 'none' && getComputedStyle(x).boxShadow === 'none' ? ' [NO FOCUS VISÍVEL]' : ''))(document.activeElement)")); } return path.join(' > ');
});
for (const [name, width, height] of [['1366', 1366, 768], ['1000', 1000, 640], ['800', 800, 640], ['400', 400, 700]]) await step('janela ' + name, async () => { await w.size(width, height); await w.run('scrollTo(0,0)'); await w.sleep(80); if (await w.run("document.querySelector('#back')?.offsetParent != null")) await w.click('#back'); await w.click(slot('Body Armour')); await w.sleep(150); await w.shot(`${out}/j-${name}.png`); const x = await w.run('document.documentElement.scrollWidth - innerWidth'); if (width < 860) await w.click('#back'); return 'sobra lateral ' + x; });
console.log('problems:', [...new Set(w.problems)].filter(p => !p.includes('favicon')));
w.close(); e.close(); process.exit(process.exitCode);
