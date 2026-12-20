// After an update the app opens again with the build that was open. It uses the app's real remembered-build files, so they are backed up and put back.
// usage: OFICINA_EXE=<old package exe> PORT=9370 node tests/update-restore-window-tests.mjs <build.xml> captures-folder
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openWindow } from './window.mjs';

const [file, out] = process.argv.slice(2), exe = process.env.OFICINA_EXE, port = +(process.env.PORT ?? 9370); mkdirSync(out, { recursive: true });
const data = join(process.env.LOCALAPPDATA, 'OficinaDeBuilds'), names = ['last-build.txt', 'last-build.xml', 'last-build.xml.name'], bak = join(process.env.TEMP, 'oficina-restore-bak');
mkdirSync(bak, { recursive: true }); mkdirSync(data, { recursive: true });
const had = names.filter(n => existsSync(join(data, n))); for (const n of had) copyFileSync(join(data, n), join(bak, n));
const putBack = () => { for (const n of names) rmSync(join(data, n), { force: true }); for (const n of had) copyFileSync(join(bak, n), join(data, n)); rmSync(bak, { recursive: true, force: true }); };
const name = w => w.run("document.querySelector('.buildbar h1')?.textContent");
try {
  process.env.OFICINA_RESTORE = '1';
  const seeded = process.env.SEED === '1'; if (seeded) { for (const n of names) rmSync(join(data, n), { force: true }); writeFileSync(join(data, 'last-build.txt'), file); } // as a session that opened it from the dialog would leave it
  const w = await openWindow(exe, seeded ? [] : [file], port);
  await w.until("document.querySelector('.buildbar h1') && document.querySelector('.buildbar h1').textContent !== 'POB Zen'", 'build aberta', 60000);
  const before = await name(w); console.log('build aberta antes:', before);
  await w.until("document.querySelector('.update-notice')", 'faixa', 30000); await w.sleep(2000);
  await w.click('.update-notice button', 'Atualizar');
  await w.until("document.querySelector('.update-notice')?.innerText.includes('pronta')", 'pronta', 240000); await w.click('.update-notice button', 'Reiniciar e atualizar');
  let again; for (let i = 0; i < 120 && !again; i++) { await new Promise(r => setTimeout(r, 2000)); again = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(t => t.type === 'page' && t.url.includes('index.html')), () => null); }
  assert.ok(again, 'o app não voltou');
  const w2 = await openWindow({ child: { kill() {} } }, [], port);
  await w2.until("document.querySelector('.buildbar')", 'tela', 30000);
  await w2.until("document.querySelector('.buildbar h1') && document.querySelector('.buildbar h1').textContent !== 'POB Zen'", 'build reaberta', 60000);
  const after = await name(w2), state = await w2.run("document.querySelector('.state')?.textContent"); await w2.sleep(1500); await w2.shot(`${out}/restore-after.png`);
  console.log('build depois:', after, '| estado:', state); assert.equal(after, before); assert.deepEqual(w2.problems.filter(p => !/favicon/.test(p)), []); w2.close();
  console.log('TUDO OK');
} catch (x) { process.exitCode = 1; console.log('ERROR', x.message); } finally { putBack(); }
