// "Atualizar do jogo" in the real window. The website's answer is simulated (made-up character): it proves the wiring, not the real website.
// usage: OFICINA_EXE=<exe> PORT=9333 node tests/update-window-tests.mjs monk-build.xml captures-folder
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startEngine } from './bridge-client.mjs';
import { openWindow } from './window.mjs';

const [file, out] = process.argv.slice(2), J = JSON.stringify; mkdirSync(out, { recursive: true });
const src = readFileSync(file, 'utf8'), nodes = src.match(/<Spec [^>]*? nodes="([^"]*)"/)[1].split(',').map(Number);
const character = n => ({ name: 'Teste', class: 'Acolyte of Chayula', level: 90, league: 'Standard', equipment: [], jewels: [], skills: [], passives: { hashes: nodes.slice(0, n), specialisations: {}, jewel_data: {}, skill_overrides: {}, quest_stats: [], alternate_ascendancy: 0 } });
const e = startEngine(process.env.OFICINA_EXE);
const first = await e.request('character_import', { character: JSON.stringify(character(nodes.length)), name: 'Teste', who: 'Teste' });
const fewer = await e.request('character_import', { character: JSON.stringify(character(Math.floor(nodes.length * 0.7))), name: 'Teste', who: 'Teste' });
assert.ok(first.importHash); assert.notDeepEqual(first.points, fewer.points);
const dir = join(tmpdir(), 'update-test'); mkdirSync(dir, { recursive: true }); const path = join(dir, 'Teste.xml'); writeFileSync(path, first.xml);
const w = await openWindow(process.env.OFICINA_EXE, [path], +(process.env.PORT ?? 9333));
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
const idle = () => w.until("!document.querySelector('.state').textContent.includes('Calculando')");
const shot = name => w.shot(`${out}/${name}.png`);
const items = () => w.run("[...document.querySelectorAll('[role=menuitem]')].map(b => b.textContent.trim())");
const menu = async () => { await w.click('.buildbar button', 'Mais'); await w.sleep(150); };
const sent = () => w.run('JSON.stringify(window.__sent)');
const points = () => w.run("document.querySelector('#summary-panel, .state')?.textContent && document.body.innerText.match(/\\d+\\s*\\/\\s*\\d+/g)?.slice(0,3).join(' ')");
await w.until("document.querySelector('#who')?.textContent === 'Teste'", 'build aberta'); await w.size(1360, 860); await idle(); await w.sleep(500);
await w.run("window.__sent = []; (() => { const p = chrome.webview.postMessage.bind(chrome.webview); chrome.webview.postMessage = m => { window.__sent.push(m); if (m.type !== 'poeUpdate') p(m); }; })()");
await step('the item shows only in a game build', async () => { await menu(); const l = await items(); assert.ok(l.includes('Atualizar do jogo'), l.join()); await shot('1-menu-update'); await w.key('Escape'); });
await step('pede o personagem ao site e mostra o aviso', async () => {
  await menu(); await w.click('[role=menuitem]', 'Atualizar do jogo'); await w.sleep(300);
  const s = JSON.parse(await sent()); assert.ok(s.some(m => m.type === 'poeUpdate' && m.hash === first.importHash), 'mensagem ' + J(s));
  const n = await w.run("document.querySelector('.app-notice')?.innerText ?? ''"); assert.ok(n.includes('Buscando o personagem'), n); await shot('2-searching');
});
await step('site answer swaps the build and Undo goes back', async () => {
  await w.run(`chrome.webview.dispatchEvent(new MessageEvent('message', { data: { type: 'poeUpdated', who: 'Teste', character: ${J(JSON.stringify(character(Math.floor(nodes.length * 0.7))))} } }))`);
  await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'", 'mudou', 60000); await idle(); await w.sleep(500);
  const n = await w.run("document.querySelector('.app-notice')?.innerText ?? ''"); assert.ok(n.includes('atualizada'), n);
  assert.ok(await w.run("[...document.querySelectorAll('.buildbar button')].some(b => b.textContent.trim() === 'Desfazer' && !b.disabled && b.title.includes('atualizada do jogo'))"), 'Desfazer');
  await shot('3-updated');
  await w.click('.buildbar button', 'Desfazer'); await w.until("document.querySelector('.state').textContent === 'Sem alterações'", 'desfeito', 60000); await idle(); await shot('4-undone');
});
await step('site error does not change the build', async () => {
  await menu(); await w.click('[role=menuitem]', 'Atualizar do jogo'); await w.sleep(200);
  await w.run("chrome.webview.dispatchEvent(new MessageEvent('message', { data: { type: 'poeError', text: 'Não consegui falar com o site do jogo. Veja a internet e tente de novo.' } }))"); await w.sleep(300);
  const n = await w.run("document.querySelector('.app-notice')?.innerText ?? ''"); assert.ok(n.includes('Não consegui falar'), n);
  assert.equal(await w.run("document.querySelector('.state').textContent"), 'Sem alterações'); await shot('5-error');
});
await step('narrow window without sideways scroll', async () => { await w.size(400, 700); await w.sleep(300); const x = await w.run('document.documentElement.scrollWidth - innerWidth'); await shot('20-window-400'); assert.ok(x <= 1, 'rolagem ' + x); });
const bad = [...new Set(w.problems)].filter(p => !p.includes('favicon')); console.log('problems in the console:', bad); if (bad.length) process.exitCode = 1;
w.close(); e.close(); process.exit(process.exitCode);
