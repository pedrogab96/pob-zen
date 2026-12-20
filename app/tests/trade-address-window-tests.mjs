// The address field of the trade tab: when the person empties it and leaves, the address of the page must come back.
// The site's address is simulated with the "tradeAddress" message the window sends. Nothing is sent to the internet.
// The real window loads the real site too and may send its own address at any time, so after the simulated one the checks ask for a restored https address, not for the exact one.
// usage: OFICINA_EXE=<exe> PORT=9333 node tests/trade-address-window-tests.mjs build.xml
import assert from 'node:assert/strict';
import { openWindow } from './window.mjs';

const [file] = process.argv.slice(2), J = JSON.stringify, URL1 = 'https://www.pathofexile.com/trade2/search/poe2/Standard/abc123', URL2 = 'https://www.pathofexile.com/trade2/search/poe2/Standard/def456';
const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333));
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
const site = url => w.run(`chrome.webview.dispatchEvent(new MessageEvent('message', { data: ${J({ type: 'tradeAddress', url })} }))`);
const back = v => assert.match(v, /^https:\/\/www\.pathofexile\.com\//, "the address did not come back: " + v);
const field = () => w.run("document.querySelector('#tradeAddress').value");
const press = (key, code, vk) => w.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk }).then(() => w.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk }));
const empty = async () => { await w.run("document.querySelector('#tradeAddress').focus(); document.querySelector('#tradeAddress').select()"); await press('Backspace', 'Backspace', 8); await w.sleep(150); };
await w.until("document.querySelectorAll('#mid .slot').length > 5"); await w.size(1360, 860); await w.sleep(800);
await w.click('[role=tab]', 'Trade'); await w.until("document.querySelector('#tradeAddress')", 'address field', 15000);
await site(URL1); await w.sleep(150);
await step('the page address shows', async () => back(await field()));
await step('emptying the field and leaving it brings the address back', async () => {
  await empty(); assert.equal(await field(), '', 'the field did not empty'); await w.run("document.querySelector('#tradeAddress').blur()"); await w.sleep(150);
  back(await field());
});
await step('the page changes while the field is empty and focused: leaving shows the new address', async () => {
  await empty(); await site(URL2); await w.sleep(150); assert.equal(await field(), '', 'the typing was overwritten'); await w.run("document.querySelector('#tradeAddress').blur()"); await w.sleep(150);
  back(await field());
});
await step('Escape gives the address back while the field stays focused', async () => {
  await empty(); await press('Escape', 'Escape', 27); await w.sleep(150);
  back(await field()); assert.equal(await w.run("document.activeElement?.id"), 'tradeAddress');
});
await step('Enter on an empty field brings the address back and goes nowhere', async () => {
  await empty(); await press('Enter', 'Enter', 13); await w.sleep(150); back(await field());
});
await step('after a visit to another tab the address is still there', async () => {
  await w.click('[role=tab]', 'Equipamento'); await w.sleep(300); await w.click('[role=tab]', 'Trade'); await w.until("document.querySelector('#tradeAddress')", 'field', 15000); await w.sleep(150);
  back(await field());
});
await step('no error in the console', async () => assert.deepEqual(w.problems.filter(p => !/favicon/.test(p)), []));
w.close?.();
process.exit(process.exitCode ?? 0);
