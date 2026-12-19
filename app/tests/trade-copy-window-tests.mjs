// The trade site's "copy to the app" button: its item text must open the paste panel of Equipment (before anything is equipped).
// The browser button is simulated by sending the "tradeItemText" message the window sends. Nothing is sent to the internet.
// usage: OFICINA_EXE=<exe> PORT=9333 node tests/trade-copy-window-tests.mjs build.xml item.txt captures-folder
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { openWindow } from './window.mjs';

const [file, itemFile, out] = process.argv.slice(2), J = JSON.stringify; mkdirSync(out, { recursive: true });
const item = readFileSync(itemFile, 'utf8');
const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333));
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
const give = t => w.run(`chrome.webview.dispatchEvent(new MessageEvent('message', { data: ${J({ type: 'tradeItemText', text: t })} }))`);
await w.until("document.querySelectorAll('#mid .slot').length > 5"); await w.size(1360, 860); await w.sleep(800);
await step('the item from the trade site opens the paste panel', async () => {
  await w.click('[role=tab]', 'Trade'); await w.sleep(400);
  await give(item); await w.until("document.querySelector('#pTxt')", 'painel de colar', 15000);
  const typed = await w.run("document.querySelector('#pTxt').value"); assert.ok(typed.includes(item.split('\n')[1].trim()), 'the item name did not arrive'); // the headers may be put in Portuguese
  assert.equal(await w.run("document.querySelector('[role=tab][aria-selected=true]').textContent.trim().startsWith('Equipamento')"), true, 'went back to Equipment');
});
await step('the comparison shows and nothing was equipped yet', async () => {
  await w.until("document.querySelector('#det .acts, #det table, #det [aria-label=\"Onde equipar\"]') && !document.body.innerText.includes('Calculando')", 'comparison', 30000); await w.sleep(500);
  await w.shot(`${out}/50-copy-from-trade.png`);
  assert.ok(!(await w.run("document.querySelector('.state').textContent")).includes('Mudanças'), 'the build already changed');
});
w.close?.();
process.exit(process.exitCode ?? 0);
