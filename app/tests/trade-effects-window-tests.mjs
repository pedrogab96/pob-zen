// The effect text on each listing of the trade site: "Dano +3,1% · EHP +8%" written on the row, with the build open.
// It searches the real trade site (needs internet), so it only reads: nothing is bought, sent or saved.
// usage: OFICINA_EXE=<exe> PORT=9333 node tests/trade-effects-window-tests.mjs build.xml captures-folder
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { openWindow } from './window.mjs';

const [file, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const port = +(process.env.PORT ?? 9333);
const w = await openWindow(process.env.OFICINA_EXE, [file], port);
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
await w.until("document.querySelectorAll('#mid .slot').length > 5"); await w.size(1360, 860); await w.sleep(800);
await step('the Trade tab opens the site', async () => {
  await w.click('[role=tab]', 'Trade'); await w.until("document.querySelector('[role=tab][aria-selected=true]').textContent.trim().startsWith('Trade')", 'Trade tab', 20000);
  const started = Date.now();
  for (;;) { // the site is another page of the same browser: find it by its address
    const pages = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json());
    if (pages.some(p => p.type === 'page' && p.url.includes('pathofexile.com/trade2/search'))) break;
    assert.ok(Date.now() - started < 40000, 'the site did not open'); await w.sleep(500);
  }
});
await step('every listing on the screen gets an effect line', async () => {
  // The site reloads itself while it starts, so each reading opens a new connection to it.
  // Like a person on the site: clear the filters, pick a common item and press Search (one search only: the site limits requests).
  const page = await openWindow({ child: w.child }, [], port, 'pathofexile.com/trade2/search');
  await page.until("document.querySelector('button.search-btn') && document.querySelector('button.clear-btn')", 'the site form', 60000); await page.sleep(1500);
  await page.run("document.querySelector('button.clear-btn').click()"); await page.sleep(800);
  await page.run("(() => { const i = [...document.querySelectorAll('input')].find(i => /search items|pesquisar itens|buscar itens/i.test(i.placeholder)); i.focus(); i.click(); })()");
  await page.type(process.env.TRADE_ITEM ?? 'Sapphire Ring');
  await page.until("[...document.querySelectorAll('.multiselect__element')].some(x => /^(Sapphire Ring|Anel de Safira)$/.test(x.innerText.trim()))", 'the suggestion', 15000);
  const at = await page.run("(() => { const e = [...document.querySelectorAll('.multiselect__element')].find(x => /^(Sapphire Ring|Anel de Safira)$/.test(x.innerText.trim())); const r = e.getBoundingClientRect(); return { x: r.x + 10, y: r.y + r.height / 2 }; })()");
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  await page.sleep(800); await page.run("document.querySelector('button.search-btn').click()"); page.close();
  const read = async code => { const p = await openWindow({ child: w.child }, [], port, 'pathofexile.com/trade2/search'); try { return await p.run(code); } finally { p.close(); } };
  const state = "(() => { const rows = [...document.querySelectorAll('.resultset .row[data-id]')]; return { rows: rows.length, texts: rows.map(r => r.querySelector('.oficina-effect')?.textContent ?? null) }; })()";
  const started = Date.now(); let now = { rows: 0, texts: [] };
  while (Date.now() - started < 150000) {
    now = await read(state).catch(() => now);
    if (now.rows > 0 && now.texts.every(t => t && !t.startsWith('Calculando'))) break;
    await w.sleep(1000);
  }
  console.log('     rows:', now.rows, 'seconds until the last text:', ((Date.now() - started) / 1000).toFixed(1)); now.texts.forEach(t => console.log('     -', t));
  assert.ok(now.rows > 0, 'the site showed no listing'); assert.ok(now.texts.every(t => t && !t.startsWith('Calculando')), 'some row has no answer');
  const shot = await openWindow({ child: w.child }, [], port, 'pathofexile.com/trade2/search'); await shot.shot(`${out}/trade-effects.png`); shot.close();
});
await step('no errors in the console', async () => assert.deepEqual(w.problems.filter(p => !/favicon\.ico/.test(p)), [], 'console errors'));
w.close?.();
process.exit(process.exitCode ?? 0);
