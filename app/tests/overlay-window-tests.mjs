// The price window over the game, in the real window. The shortcut is simulated by sending the item text as the app does ("gameItem");
// the trade site's answers are made-up listings, so the test proves the wiring, not the real website. Nothing is sent to the internet.
// usage: OFICINA_EXE=<exe> PORT=9333 node tests/overlay-window-tests.mjs build.xml captures-folder
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { startEngine } from './bridge-client.mjs';
import { openWindow } from './window.mjs';

const [file, out] = process.argv.slice(2), J = JSON.stringify, port = +(process.env.PORT ?? 9333); mkdirSync(out, { recursive: true });
const e = startEngine(process.env.OFICINA_EXE), s0 = await e.request('open', { xml: readFileSync(file, 'utf8'), name: 'x' });
const worn = s0.items.filter(s => s.item), rare = worn.find(s => s.item.rarity === 'RARE' && s.item.lines.length >= 4)?.item, unique = worn.find(s => s.item.rarity === 'UNIQUE')?.item;
assert.ok(rare, 'the build needs a rare item'); console.log('raro:', rare.name, '| unique:', unique?.name ?? '(none)');
const main = await openWindow(process.env.OFICINA_EXE, [file], port);
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
await main.until("document.querySelectorAll('#mid .slot').length > 10"); await main.size(1360, 860); await main.sleep(800);
const w = await openWindow({ child: main.child }, [], port, 'trade-overlay.html');
await w.run("window.__sent = []; (() => { const p = chrome.webview.postMessage.bind(chrome.webview); chrome.webview.postMessage = m => { window.__sent.push(m); if (m.type === 'overlayDrag') p(m); else if (!/^trade/.test(m.type)) p(m); }; })()");
const shot = name => w.shot(`${out}/${name}.png`);
const sent = async type => JSON.parse(await w.run('JSON.stringify(window.__sent)')).filter(m => m.type === type);
const answer = async body => { const k = (await sent('tradeSearch')).at(-1).key; await w.run(`chrome.webview.dispatchEvent(new MessageEvent('message', { data: ${J({ type: 'tradeResult', key: k, ...body })} }))`); };
const give = text => main.run(`chrome.webview.dispatchEvent(new MessageEvent('message', { data: ${J({ type: 'gameItem', text, store: false })} }))`);
const listing = (amount, currency, ilvl, account, minutes) => ({ amount, currency, ilvl, account, character: null, indexed: new Date(Date.now() - minutes * 60000).toISOString() });
const ROWS = [listing(1, 'exalted', 81, 'conta-exemplo-1', 12), listing(1.5, 'exalted', 82, 'conta-exemplo-2', 120), listing(3, 'exalted', 80, 'conta-exemplo-3', 300), listing(0.2, 'divine', 84, 'conta-exemplo-4', 1500), listing(2, 'greater-chaos-orb', 83, 'conta-exemplo-5', 4300)];

await step('before the item, the window explains what to do', async () => { const t = await w.run("document.body.innerText"); assert.ok(t.includes('Ctrl+D'), t); });
await step('the shortcut opens the window with the rare item', async () => {
  await give(rare.text); await w.until("document.querySelector('#pwName')", 'ficha', 30000); await w.sleep(900);
  const t = await w.run("document.querySelector('#pwAffs').innerText"); assert.ok(t.includes('Raridade do item'), t);
  const n = await w.run("document.querySelectorAll('#pwAffs .pw-mod').length"); assert.ok(n >= 3, 'linhas ' + n);
  assert.equal(await w.run("document.querySelector('select[aria-label=\"Raridade na busca\"]').value"), 'rare'); await shot('1-rare');
  return n + ' linhas';
});
await step('clicking the text removes and restores the line; the field accepts a number', async () => {
  const first = "#pwAffs .pw-mod:nth-of-type(1)";
  const before = await w.run("document.querySelectorAll('#pwAffs .pw-mod.off').length");
  await w.click('#pwAffs .pw-mod .pw-t'); await w.sleep(100);
  assert.equal(await w.run("document.querySelectorAll('#pwAffs .pw-mod.off').length"), before + 1);
  await w.click('#pwAffs .pw-mod .pw-t'); await w.sleep(100);
  assert.equal(await w.run("document.querySelectorAll('#pwAffs .pw-mod.off').length"), before);
  await w.run("document.querySelector('#pwAffs .pw-mod .pw-t input').click()"); await w.sleep(100); // off
  await w.run("(() => { const i = document.querySelector('#pwAffs .pw-mod .pw-in input'); i.focus(); })()");
  await w.type('7'); await w.sleep(150);
  assert.equal(await w.run("document.querySelectorAll('#pwAffs .pw-mod.off').length"), before, 'digitar liga a linha');
  assert.ok((await w.run("document.querySelector('#pwAffs .pw-mod .pw-in input').value")).endsWith('7'));
  await shot('2-field-edited');
});
await step('Broad lowers the minimums by 10%', async () => {
  const vals = () => w.run("[...document.querySelectorAll('#pwAffs .pw-mod:not(.off) .pw-in input:first-child')].map(i => i.value).join()");
  await w.click('.pw-mode label', 'Preço rápido'); await w.sleep(100); const fast = await vals();
  await w.click('.pw-mode label', 'Amplo'); await w.sleep(100); const wide = await vals(); assert.notEqual(fast, wide, 'equal minimums'); await shot('3-broad'); await w.click('.pw-mode label', 'Preço rápido');
});
await step('Pesquisar manda a busca certa e mostra "Buscando"', async () => {
  await w.click('#pwGo'); await w.sleep(300);
  const s = (await sent('tradeSearch')).at(-1); assert.equal(s.rarityOption, 'rare'); assert.ok(s.filters.length >= 2, J(s.filters)); assert.equal(s.baseName, rare.baseName);
  assert.ok(await w.run("document.querySelector('#pwOut').innerText.includes('Buscando')")); assert.ok(await w.run("document.querySelector('#pwGo').disabled")); await shot('4-searching');
  return `${s.filters.length} filtros, useBase=${s.useBase}, categoria=${s.category}`;
});
await step('results in the table, with currency and time', async () => {
  await answer({ listings: ROWS, total: 37, league: 'Liga de exemplo', missing: [] }); await w.until("document.querySelector('#pwOut table')"); await w.sleep(300);
  const t = await w.run("document.querySelector('#pwOut').innerText"); assert.ok(t.includes('conta-exemplo-1') && t.includes('há 12 min') && t.includes('há 2 h'), t);
  assert.equal(await w.run("document.querySelector('#pwCount').textContent"), '5/37'); assert.equal(await w.run("document.querySelectorAll('#pwOut img').length"), 5); await shot('5-results');
});
await step('changing a filter after the result turns the button into Search; currency searches again', async () => {
  await w.click('#pwAffs .pw-mod .pw-t'); await w.sleep(150);
  assert.ok(await w.run("document.querySelector('#pwGo').classList.contains('ask')")); assert.ok((await w.run("document.querySelector('#pwFrom').textContent")).includes('mudaram')); await shot('6-filter-changed');
  const before = (await sent('tradeSearch')).length;
  await w.run("(() => { const s = document.querySelector('select[aria-label=Moeda]'); s.value = 'divine'; s.dispatchEvent(new Event('change', { bubbles: true })); })()"); await w.sleep(300);
  const all = await sent('tradeSearch'); assert.equal(all.length, before + 1); assert.equal(all.at(-1).currencyOption, 'divine');
});
await step('missing lines, no ads and error', async () => {
  await answer({ listings: ROWS.slice(0, 2), total: 2, league: 'Liga de exemplo', missing: ['Linha que o site não conhece'] }); await w.sleep(300);
  assert.ok((await w.run("document.querySelector('#pwOut').innerText")).includes('Linha que o site não conhece')); await shot('7-missing-lines');
  await w.click('#pwGo'); await w.sleep(200); await answer({ listings: [], total: 0, league: 'Liga de exemplo', missing: [] }); await w.sleep(300);
  assert.ok((await w.run("document.querySelector('#pwOut').innerText")).includes('Nenhum anúncio')); await shot('8-no-ads');
  await w.click('#pwGo'); await w.sleep(200); await answer({ listings: [], total: 0, error: 'Confira a internet e tente de novo.' }); await w.sleep(300);
  assert.ok((await w.run("document.querySelector('#pwOut').innerText")).includes('Não consegui')); assert.ok(await w.run("document.querySelector('#pwGo').classList.contains('ask')")); await shot('9-error');
});
if (unique) await step('unique item: name and base always together', async () => {
  await give(unique.text); await w.until("document.querySelector('#pwName.unique')", 'único', 30000); await w.sleep(900);
  assert.equal(await w.run("document.querySelectorAll('#pwName button').length"), 0); assert.equal(await w.run("document.querySelectorAll('#pwName span').length"), 2); await shot('10-unique');
});
await step('narrow window without sideways scroll', async () => { await w.size(400, 900); await w.sleep(400); const x = await w.run('document.documentElement.scrollWidth - innerWidth'); await shot('20-window-400'); assert.ok(x <= 1, 'rolagem ' + x); await w.size(576, 900); });
await step('weapon: quality and DPS enter the search, and equal affixes are summed with both tiers', async () => {
  const bow = ['Item Class: Bows', 'Rarity: Rare', 'Agouro Bruto', 'Artillery Bow', '--------', 'Quality: +2% (augmented)', '--------', 'Requires: Level 45, 64 (unmet) Dex', '--------', 'Item Level: 48', '--------', '124% increased Physical Damage', 'Adds 1 to 18 Lightning Damage', '22% increased Physical Damage', '+24 to Accuracy Rating', '10% increased Attack Speed'].join('\n');
  await give(bow); await w.until("document.querySelector('#pwName')?.innerText.includes('Artillery')", 'arco', 30000); await w.sleep(900);
  const t = await w.run("document.querySelector('#pwAffs').innerText");
  for (const x of ['Qualidade: +2%', 'DPS:', 'DPS físico:', 'DPS elemental:', 'Chance de golpe crítico:', 'Ataques por segundo:', '146% increased Physical Damage', 'P4+P7', 'MODIFICÁVEL']) assert.ok(t.includes(x), x + ' / ' + t);
  assert.ok(!t.includes('124% increased'), 'the summed line cannot appear separately');
  assert.equal(await w.run("document.querySelectorAll('#pwAffs .pw-mod').length"), 4);
  await w.run("[...document.querySelectorAll('#pwAffs .aff')].find(a => a.innerText.includes('DPS físico')).querySelector('input[type=checkbox]').click()"); await w.sleep(100);
  await w.click('#pwGo'); await w.sleep(300);
  const s = (await sent('tradeSearch')).at(-1); assert.ok(s.weapon?.pdps?.min > 0, J(s.weapon)); assert.equal(s.filters.find(f => /Physical/.test(f.text)).min, 146);
  assert.equal(s.corrupted, undefined, 'starts off: accepts any item'); assert.equal(await w.run("document.querySelector('#pwState').getAttribute('aria-pressed')"), 'false');
  const mid = async sel => JSON.parse(await w.run(`JSON.stringify((r => [r.left + r.width / 2, r.width])(document.querySelector('${sel}').getBoundingClientRect()))`));
  const [nameMid] = await mid('#pwName'), [effectMid] = await mid('#pwSheet .pw-effect'); assert.ok(Math.abs(nameMid - effectMid) < 2, 'o texto de efeito fica sob o nome: ' + nameMid + ' / ' + effectMid);
  await w.click('#pwState'); await w.sleep(100); assert.equal(await w.run("document.querySelector('#pwState').getAttribute('aria-pressed')"), 'true');
  await answer({ listings: [], total: 0, league: 'Liga de exemplo', missing: [] }); await w.sleep(200);
  await w.click('#pwGo'); await w.sleep(300); assert.equal((await sent('tradeSearch')).at(-1).corrupted, false, 'on, only modifiable items enter the search');
  await shot('11-weapon');
});
await step('Esc and the close button ask to close', async () => { await w.key('Escape'); await w.click('.pw-bar button'); await w.sleep(200); const c = await sent('overlayClose'); assert.equal(c.length, 2); });
const bad = [...new Set([...main.problems, ...w.problems])].filter(p => !p.includes('favicon')); console.log('problems in the console:', bad); if (bad.length) process.exitCode = 1;
w.close(); main.close(); e.close(); process.exit(process.exitCode);
