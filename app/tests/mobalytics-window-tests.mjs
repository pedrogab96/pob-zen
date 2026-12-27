// Imports a guide of mobalytics.gg in the app's real window. Uses the internet.
// The test window does not restore or remember builds (OFICINA_NO_RESTORE), so the person's last build stays as it is.
// usage: OFICINA_EXE=<package exe> [SHOT=png] node tests/mobalytics-window-tests.mjs [guide address]
import assert from 'node:assert/strict';
import { openWindow } from './window.mjs';

const address = process.argv[2] ?? 'https://mobalytics.gg/poe-2/builds/ice-shot-deadeye?weaponSet=set1&ws-ngf5-f7d82102-7e77-4a44-ad24-33b67e8ae7bf=activeVariantId%2C2';
const w = await openWindow(process.env.OFICINA_EXE);
const shot = async name => { if (process.env.SHOT) await w.shot(process.env.SHOT.replace('.png', name + '.png')); };
const text = selector => w.run(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(x => x.innerText.replace(/\\s+/g, ' ')).join(' | ')`);
try {
  await w.size(1360, 860);
  await w.until("[...document.querySelectorAll('button')].some(b => b.textContent === 'Importar do Mobalytics')");
  await w.click('button', 'Importar do Mobalytics');
  await w.until("document.activeElement?.id === 'mobaUrl'");
  await w.type(address);
  await w.click('dialog button', 'Buscar guia');
  await w.until("document.querySelector('#mobaVariant') || document.querySelector('dialog [role=alert]')", 'guide read', 60000);
  console.log('status:', await text('dialog p'));
  console.log('versions:', await text('#mobaVariant option'), '/ chosen:', await w.run("document.querySelector('#mobaVariant')?.selectedOptions[0].text"));
  await shot('-escolha');
  await w.click('dialog button', 'Importar');
  await w.until("[...document.querySelectorAll('dialog button')].some(b => b.textContent === 'Fechar') || document.querySelector('dialog [role=alert]')", 'import', 120000);
  console.log('result:', await text('dialog p, dialog li'));
  await shot('-resultado');
  await w.click('dialog button', 'Fechar');
  await w.sleep(2500);
  console.log('header:', (await text('header')).slice(0, 400));
  await shot('-build');
  for (const tab of ['Gemas', 'Árvore', 'Todos os números', 'Dano']) {
    await w.click('[role=tab]', tab);
    await w.sleep(tab === 'Dano' ? 9000 : 3000);
    await shot('-' + tab);
  }
  assert.deepEqual(w.problems, []);
  console.log('done');
} finally { w.close(); }
