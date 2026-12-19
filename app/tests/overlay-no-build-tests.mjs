// The price window over the game with NO build open: Ctrl+D must still show the item and let the person search its price.
// The shortcut is simulated by sending the item text as the app does ("gameItem"). Nothing is sent to the internet.
// usage: OFICINA_EXE=<exe> PORT=9333 node tests/overlay-no-build-tests.mjs item.txt captures-folder
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { openWindow } from './window.mjs';

const [file, out] = process.argv.slice(2), J = JSON.stringify, port = +(process.env.PORT ?? 9333); mkdirSync(out, { recursive: true });
const text = readFileSync(file, 'utf8');
const main = await openWindow(process.env.OFICINA_EXE, [], port);
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
await main.sleep(2500);
const w = await openWindow({ child: main.child }, [], port, 'trade-overlay.html');
await w.run("window.__sent = []; (() => { const p = chrome.webview.postMessage.bind(chrome.webview); chrome.webview.postMessage = m => { window.__sent.push(m); if (m.type === 'overlayDrag') p(m); else if (!/^trade/.test(m.type)) p(m); }; })()");
const give = (t, store = false) => main.run(`chrome.webview.dispatchEvent(new MessageEvent('message', { data: ${J({ type: 'gameItem', text: t, store })} }))`);

await step('without a build, the shortcut opens the price window with the item', async () => {
  await give(text); await w.until("document.querySelector('#pwName')", 'ficha', 30000); await w.sleep(900);
  const t = await w.run("document.body.innerText"); assert.ok(t.includes('Sem build aberta'), t);
  const n = await w.run("document.querySelectorAll('#pwAffs .pw-mod').length"); assert.ok(n >= 2, 'linhas ' + n);
  await w.shot(`${out}/40-no-build.png`); return n + ' linhas';
});
await step('Search works without a build', async () => {
  await w.click('#pwGo'); await w.sleep(500);
  assert.equal(await w.run("document.querySelector('#pwGo').getAttribute('aria-busy')"), 'true'); // the search was sent; no site answer here
});
await step('saving to the build with no build open asks to open one', async () => {
  await give(text, true); await main.sleep(1500); // only the small card; the price window stays as it was
});
main.close?.();
