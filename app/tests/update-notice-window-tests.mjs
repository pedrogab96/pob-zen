// The "new version" notice in the real window, and the whole update: download, swap of the files and the new start.
// It needs a package built with an older version than the newest GitHub release (see the release skill), and it downloads that release.
// usage: OFICINA_EXE=<old package exe> PORT=9340 node tests/update-notice-window-tests.mjs captures-folder
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openWindow } from './window.mjs';

const out = process.argv[2], exe = process.env.OFICINA_EXE, port = +(process.env.PORT ?? 9340); mkdirSync(out, { recursive: true });
const folder = dirname(exe), version = () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${join(folder, 'OficinaDeBuilds.dll')}').VersionInfo.FileVersion`]).toString().trim();
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); } };
const before = version(); console.log('versão antes:', before);
let w = await openWindow(exe, [], port);
await step('notice appears by itself', async () => {
  await w.until("document.querySelector('.update-notice')", 'faixa', 30000);
  const t = await w.run("document.querySelector('.update-notice').innerText.replace(/\\s+/g, ' ')"); assert.match(t, /Nova versão \d+\.\d+\.\d+ disponível/); await w.size(1360, 860); await w.sleep(200); await w.shot(`${out}/1-notice.png`); return t;
});
await step('notice is inside the window, not covered', async () => {
  const r = await w.run("(() => { const b = document.querySelector('.update-notice').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: innerHeight, left: b.left, right: b.right, w: innerWidth, hidden: document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2)?.closest('.update-notice') == null }; })()");
  assert.ok(r.top >= 0 && r.bottom <= r.h && r.left >= 0 && r.right <= r.w, JSON.stringify(r)); assert.equal(r.hidden, false, 'covered'); return JSON.stringify(r);
});
await step('notice stays on one line, with a Ver novidades button', async () => {
  const h = await w.run("document.querySelector('.update-notice').getBoundingClientRect().height"); assert.ok(h < 60, 'faixa com mais de uma linha: ' + h + ' px');
  assert.equal(await w.run("document.querySelector('.update-notice button[aria-expanded]')?.getAttribute('aria-expanded')"), 'false');
});
await step('Ver novidades opens the whole list, Esc closes it and the focus returns', async () => {
  await w.click('.update-notice button', 'Ver novidades'); await w.sleep(200);
  const items = await w.run("[...document.querySelectorAll('.update-notes li')].map(l => l.textContent)"); assert.ok(items.length >= 2, 'poucos itens: ' + items.length);
  assert.equal(await w.run("document.querySelector('.update-notice button[aria-expanded]').getAttribute('aria-expanded')"), 'true'); await w.shot(`${out}/1b-notes.png`);
  const r = await w.run("(() => { const b = document.querySelector('.update-notes').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: innerHeight }; })()"); assert.ok(r.top >= 0 && r.bottom <= r.h, JSON.stringify(r));
  await w.key('Escape'); await w.sleep(200);
  assert.equal(await w.run("!!document.querySelector('.update-notes')"), false, 'painel não fechou'); assert.equal(await w.run("document.activeElement?.textContent.trim()"), 'Ver novidades', 'foco não voltou'); return items.length + ' itens';
});
await step('keyboard reaches Atualizar and focus is visible', async () => {
  await w.run("document.body.focus()");
  let hit = false; for (let i = 0; i < 40 && !hit; i++) { await w.key('Tab'); hit = await w.run("document.activeElement?.textContent.trim() === 'Atualizar'"); }
  assert.ok(hit, 'Tab não chegou'); const o = await w.run("(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.boxShadow; })()"); await w.shot(`${out}/2-focus.png`); return o;
});
await step('narrow window (400 px) has no sideways scroll', async () => {
  await w.size(400, 800); await w.sleep(300); await w.shot(`${out}/3-narrow.png`);
  const r = await w.run("({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth, n: document.querySelector('.update-notice').getBoundingClientRect().right })");
  assert.ok(r.s <= r.c, JSON.stringify(r)); await w.size(1360, 860); return JSON.stringify(r);
});
await step('Depois hides it', async () => {
  await w.click('.update-notice button', 'Depois'); await w.sleep(200); assert.equal(await w.run("!!document.querySelector('.update-notice')"), false);
});
await step('no console errors so far', async () => { assert.deepEqual(w.problems.filter(p => !/favicon/.test(p)), []); });
// The notice only comes once per start, so start again for the install.
w.close(); await new Promise(r => setTimeout(r, 1500));
w = await openWindow(exe, [], port + 1);
await step('install: progress, close, swap, new start', async () => {
  await w.until("document.querySelector('.update-notice')", 'faixa', 30000);
  await w.click('.update-notice button', 'Atualizar');
  const seen = []; let last = '', ready = false;
  for (let i = 0; i < 2000; i++) { const t = await Promise.race([w.run("document.querySelector('.update-notice')?.innerText.replace(/\\s+/g, ' ') ?? ''"), new Promise(r => setTimeout(() => r(null), 4000))]).catch(() => null); if (t === null || t.includes('pronta')) { if (t) ready = true; break; } const m = /(Baixando|Instalando) a versão [\d.]+… (\d+)%/.exec(t); if (m && m[0] !== last) { last = m[0]; seen.push(m[1][0] + m[2]); } if (i === 2) await w.shot(`${out}/4-downloading.png`).catch(() => {}); await w.sleep(250); }
  assert.ok(ready, 'nunca ficou pronta');
  await w.sleep(8000); // the app must stay open until the button is pressed
  const still = await w.run("document.querySelector('.update-notice')?.innerText.replace(/\\s+/g, ' ')"); assert.match(still, /pronta/, 'a janela mudou sozinha: ' + still); await w.shot(`${out}/4b-ready.png`);
  console.log('   faixa depois de 8 s:', still);
  await w.click('.update-notice button', 'Reiniciar e atualizar');
  console.log('   progresso visto:', seen.join(' '));
  const pct = seen.map(s => +s.slice(1)); assert.ok(seen.some(s => s[0] === 'I'), 'nunca mostrou Instalando'); assert.ok(Math.max(...pct) >= 95, 'barra parou em ' + Math.max(...pct)); assert.deepEqual(pct, [...pct].sort((x, y) => x - y), 'barra voltou atrás');
});
// The swap starts the app again with the same debugging port, so attach to it.
await step('the app came back, in the new version, with no notice', async () => {
  let again; for (let i = 0; i < 120 && !again; i++) { await new Promise(r => setTimeout(r, 2000)); again = await fetch(`http://127.0.0.1:${port + 1}/json`).then(r => r.json()).then(l => l.find(t => t.type === 'page' && t.url.includes('index.html')), () => null); }
  assert.ok(again, 'o app não voltou'); const w2 = await openWindow({ child: { kill() {} } }, [], port + 1); await w2.until("document.querySelector('.buildbar')", 'tela', 30000); await w2.sleep(4000);
  const has = await w2.run("!!document.querySelector('.update-notice')"); await w2.shot(`${out}/5-after.png`); const after = version(); console.log('   versão depois:', after);
  assert.notEqual(after, before, 'versão não mudou'); assert.equal(has, false, 'faixa ainda aparece'); assert.deepEqual(w2.problems.filter(p => !/favicon/.test(p)), []); w2.close();
});
console.log(process.exitCode ? 'FALHOU' : 'TUDO OK');
