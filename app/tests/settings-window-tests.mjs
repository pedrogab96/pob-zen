// The settings screen in the app's real window: record a shortcut, refuse the bad ones, keep it in the file and restore the defaults.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openWindow } from './window.mjs';

const exe = process.env.OFICINA_EXE ?? 'dist/OficinaDeBuilds/OficinaDeBuilds.exe';
const file = join(process.env.LOCALAPPDATA, 'OficinaDeBuilds', 'shortcuts.json');
const before = existsSync(file) ? readFileSync(file) : null; // the person's own choice comes back at the end
rmSync(file, { force: true });

const w = await openWindow(exe);
const step = async (name, fn) => { await fn(); console.log('ok', name); };
const row = i => `document.querySelectorAll('.settings li')[${i}]`;
const press = async (code, key, windowsVirtualKeyCode, modifiers) => {
  for (const type of ['keyDown', 'keyUp']) await w.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode, modifiers });
};
const record = async i => { await w.run(`${row(i)}.querySelector('button').focus()`); await w.key('Enter'); await w.until(`${row(i)}.querySelector('kbd').classList.contains('recording')`); };
const ALT = 1, CTRL = 2, SHIFT = 8;
try {
  await step('the tab opens with no build and shows the defaults', async () => {
    await w.until("[...document.querySelectorAll('[role=tab]')].some(t => t.textContent === 'Configurações')");
    await w.click('[role=tab]', 'Configurações');
    await w.until("document.querySelectorAll('.settings li').length === 3");
    assert.deepEqual(await w.run("[...document.querySelectorAll('.settings kbd')].map(x => x.textContent)"), ['Ctrl+D', 'Ctrl+Alt+D', 'Ctrl+Shift+F']);
  });
  await step('a new combination is recorded and written to the file', async () => {
    await record(2); await press('KeyG', 'G', 71, CTRL | SHIFT);
    await w.until(`${row(2)}.querySelector('kbd').textContent === 'Ctrl+Shift+G'`);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).screen.key, 71);
  });
  await step('a combination already used is refused and nothing changes', async () => {
    await record(1); await press('KeyD', 'd', 68, CTRL);
    await w.until(`${row(1)}.querySelector('[role=alert]').textContent.includes('já é o atalho')`);
    assert.equal(await w.run(`${row(1)}.querySelector('kbd').textContent`), 'Ctrl+Alt+D');
  });
  await step('a letter alone and Ctrl+C are refused', async () => {
    await record(0); await press('KeyQ', 'q', 81, 0);
    await w.until(`${row(0)}.querySelector('[role=alert]').textContent.includes('Junte Ctrl ou Alt')`);
    await record(0); await press('KeyC', 'c', 67, CTRL);
    await w.until(`${row(0)}.querySelector('[role=alert]').textContent.includes('copiar o item')`);
  });
  await step('Esc gives up recording', async () => {
    await record(0); await w.key('Escape');
    await w.until(`${row(0)}.querySelector('kbd').textContent === 'Ctrl+D'`);
  });
  await step('a function key alone is accepted', async () => {
    await record(0); await press('F6', 'F6', 117, 0);
    await w.until(`${row(0)}.querySelector('kbd').textContent === 'F6'`);
  });
  if (process.env.SHOT) await w.shot(process.env.SHOT);
  await step('restoring brings the defaults back', async () => {
    await w.click('.settings button', 'Restaurar padrão');
    await w.until(`${row(0)}.querySelector('kbd').textContent === 'Ctrl+D' && ${row(2)}.querySelector('kbd').textContent === 'Ctrl+Shift+F'`);
  });
  await step('a narrow window has no sideways scroll', async () => {
    await w.size(520, 700); await w.sleep(200);
    assert.equal(await w.run("document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth"), true);
    if (process.env.SHOT) await w.shot(process.env.SHOT.replace('.png', '-estreita.png'));
  });
  await step('the saved choice is there after closing and opening again', async () => {
    await w.size(1200, 760); await record(1); await press('KeyG', 'g', 71, CTRL | ALT);
    await w.until(`${row(1)}.querySelector('kbd').textContent === 'Ctrl+Alt+G'`);
    w.close(); await w.sleep(1500);
    const again = await openWindow(exe, [], 9334);
    try {
      await again.until("[...document.querySelectorAll('[role=tab]')].some(t => t.textContent === 'Configurações')");
      await again.click('[role=tab]', 'Configurações');
      await again.until("document.querySelectorAll('.settings kbd')[1]?.textContent === 'Ctrl+Alt+G'");
    } finally { again.close(); }
  });
  assert.deepEqual(w.problems, []);
  console.log('all passed');
} finally {
  w.close();
  if (before) writeFileSync(file, before); else rmSync(file, { force: true });
}
