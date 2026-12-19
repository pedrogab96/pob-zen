// Final checks in the real window: 200% zoom (about 680x430 CSS pixels), landmarks and names (accessibility tree), and the tree without WebGL.
// usage: OFICINA_EXE=<exe> PORT=9333 [EXTRA_ARGS="--disable-gpu --disable-webgl"] node tests/final-checks-window-tests.mjs build.xml captures-folder
import { mkdirSync } from 'node:fs';
import { openWindow } from './window.mjs';
const [file, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333));
await w.until("document.querySelectorAll('#mid .slot').length > 5"); await w.size(1360, 860); await w.sleep(1000);
const tabs = await w.run("[...document.querySelectorAll('[role=tab]')].map(t => t.textContent.trim())");
console.log('abas:', tabs.join(' | '));
const mode = process.env.EXTRA_ARGS ? 'no-webgl' : 'normal';
for (const t of tabs) {
  if (/^trade/i.test(t)) continue;
  await w.click('[role=tab]', t).catch(e => console.log('ERROR clicking', t, e.message)); await w.sleep(2500);
  if (mode === 'no-webgl') {
    console.log(t, 'WebGL2:', await w.run("!!document.createElement('canvas').getContext('webgl2')"), '| aviso:', (await w.run("[...document.querySelectorAll('[role=alert],[role=status],.notice')].map(x => x.innerText.trim().slice(0, 140)).join(' // ')")) || '(none)');
    await w.shot(`${out}/no-webgl-${t.replace(/\W+/g, '-')}.png`); continue;
  }
  await w.size(680, 430); await w.sleep(700);
  const r = await w.run("({ w: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, over: [...document.querySelectorAll('body *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.scroll,[style*=overflow],canvas')).slice(0, 4).map(e => e.tagName + '.' + e.className) })");
  console.log(`zoom200 ${t}: width ${r.w}/${r.cw} ${r.w > r.cw ? 'HORIZONTAL SCROLL' : 'ok'} | off screen: ${r.over.join(', ') || '-'}`);
  await w.shot(`${out}/zoom200-${t.replace(/\W+/g, '-')}.png`); await w.size(1360, 860); await w.sleep(400);
}
if (mode === 'normal') {
  const ax = (await w.send('Accessibility.getFullAXTree')).nodes.filter(n => !n.ignored);
  const roles = {}; for (const n of ax) { const r = n.role?.value; roles[r] = (roles[r] ?? 0) + 1; }
  console.log('marcos:', ['banner', 'main', 'navigation', 'complementary', 'tablist', 'region'].map(k => `${k}=${roles[k] ?? 0}`).join(' '));
  const unnamed = ax.filter(n => ['button', 'link', 'textbox', 'combobox', 'checkbox', 'tab', 'slider', 'spinbutton'].includes(n.role?.value) && !(n.name?.value ?? '').trim());
  console.log('controls without a name:', unnamed.length, unnamed.slice(0, 6).map(n => n.role.value + '#' + n.backendDOMNodeId).join(', '));
  const imgs = await w.run("[...document.querySelectorAll('img')].filter(i => !i.hasAttribute('alt')).length");
  console.log('images without alt:', imgs);
  await w.key?.('Tab');
}
console.log('problems in the console:', JSON.stringify(w.problems));
w.close(); process.exit(0);
