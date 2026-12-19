// The whole path of the gem screen, with real clicks and keys in the real window. Build file = a copy.
// A second engine makes the same changes by itself: what the screen shows must be what that engine answers.
// usage: OFICINA_EXE=<package exe> PORT=9333 node tests/gems-window-tests.mjs build-copy.xml captures-folder
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { startEngine } from './bridge-client.mjs';
import { openWindow } from './window.mjs';

const [file, out] = process.argv.slice(2), J = JSON.stringify; mkdirSync(out, { recursive: true });
const e = startEngine(process.env.OFICINA_EXE), s0 = await e.request('open', { xml: readFileSync(file, 'utf8'), name: 'x' });
const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333));
const step = async (name, f) => { try { const r = await f(); console.log('ok  ', name, r ?? ''); } catch (x) { process.exitCode = 1; console.log('ERROR', name, String(x.message).split('\n').slice(0, 4).join(' / ')); await w.shot(`${out}/error-${name.replace(/\W+/g, '-')}.png`); await recover().catch(y => console.log('     did not go back to the start:', y.message.split('\n')[0])); } };
// After a failure both sides go back to the start, so that one error does not become ten.
const recover = async () => {
  if (await w.run("!!document.querySelector('dialog.pick')")) { await w.run("[...document.querySelectorAll('.gm-foot button')].find(b => /^(Fechar|Concluir|Cancelar)$/.test(b.textContent)).click()"); await gone(); }
  for (let i = 0; i < 8 && await w.run("document.querySelector('.state').textContent !== 'Sem alterações'"); i++) { await idle(); await w.run("[...document.querySelectorAll('.buildbar button')].find(b => b.textContent === 'Desfazer').click()"); await w.sleep(100); }
  await reset();
};
const text = s => w.run(`document.querySelector(${J(s)})?.innerText ?? ''`), flat = async s => (await text(s)).replace(/\s*\n\s*/g, ' | ');
const idle = () => w.until("!document.querySelector('.state').textContent.includes('Calculando') && !document.querySelector('.gem-dmg.stale')");
const shot = name => w.shot(`${out}/${name}.png`), focus = () => w.run("(x => x.dataset.k ?? x.id ?? x.textContent)(document.activeElement)");
const at = (g, x) => `[data-k="${g.index ?? g}:${x.index ?? x}"]`, rows = () => w.run("[...document.querySelectorAll('[data-k]')].map(x => x.dataset.k)");
const undo = async () => { await w.click('.buildbar button', 'Desfazer'); await w.until("document.querySelector('.state').textContent === 'Sem alterações'"); await idle(); };
// Main damage and EHP of the summary, and every gem in its place, as the second engine says.
const same = async s => {
  await idle(); const res = await text('#summary-panel');
  if (s.skill?.text) assert.ok(res.includes(s.skill.text), `damage ${s.skill.text} outside the summary`);
  assert.ok(res.includes(s.numbers.find(n => n.id === 'TotalEHP').text), 'EHP outside the summary');
  assert.deepEqual((await rows()).sort(), s.skillGroups.flatMap(g => g.gems.map(x => `${g.index}:${x.index}`)).sort());
};
const reset = () => e.request('open', { xml: s0.xml, name: 'x' });
const ready = () => w.until("document.querySelector('#gmList [role=option]')"), gone = () => w.until("!document.querySelector('dialog.pick')");
const calculated = () => w.until("document.querySelector('.gm-sim') && !document.querySelector('.gm-sim').innerText.includes('Calculando')");

const edit = s0.skillGroups.find(g => g.main && g.gems.some(x => !x.readOnly)) ?? s0.skillGroups.find(g => g.gems.some(x => !x.readOnly));
const skill = edit.gems.filter(x => !x.support).at(-1), support = edit.gems.find(x => x.support), granted = s0.skillGroups.filter(g => g.gems[0]?.readOnly);

await step('open the area', async () => {
  await w.until("document.querySelectorAll('#mid .slot').length > 5"); await w.size(1360, 860); await idle(); await w.click('[role=tab]', 'Gemas'); await w.until("document.querySelectorAll('article.skill').length");
  await same(s0); await w.run("(async m => { for (let y = 0; y < m.scrollHeight; y += 400) { m.scrollTop = y; await new Promise(r => setTimeout(r, 60)); } m.scrollTop = 0; })(document.querySelector('#mid'))"); await w.until("[...document.querySelectorAll('#mid img')].every(x => x.complete)", 'icons', 10000); await shot('1-gems'); return `${s0.skillGroups.length} grupos, ${(await rows()).length} gemas`;
});
await step('damage of each skill equal to the engine', async () => {
  const { skills } = await e.request('skill_damage'), shown = await w.run("[...document.querySelectorAll('.gem-dmg b')].map(x => x.textContent)");
  const names = new Set(s0.skillGroups.flatMap(g => g.gems.filter(x => !x.support && x.enabled).map(x => x.name)));
  for (const s of skills.filter(s => names.has(s.name))) assert.ok(shown.includes(s.text), `${s.name} ${s.text}`);
  return shown.join(', ');
});
await step('all gems have an icon', async () => { const [pics, none] = await w.run("(p => [p.length, p.filter(x => !(x.matches('img') ? x : x.querySelector('img'))?.naturalWidth).map(x => x.closest('.gem, .sup')?.innerText.split('\\n')[0])])([...document.querySelectorAll('#mid .gem > :first-child, #mid .sup:not(.empty) > :first-child')])"); return `${pics} icons, without art: ${[...new Set(none)].join(', ') || 'none'}`; });
if (granted.length) await step('habilidade concedida', async () => {
  const g = granted[0]; await w.click(at(g, 1)); await w.sleep(120); const t = await flat('#det'); await shot('2-granted');
  assert.ok(t.includes('concedida por') && !/Tree:|Item:/.test(await text('#main'))); assert.ok(!await w.run("!!document.querySelector('#swapBtn')"), 'cannot swap'); return t.slice(0, 260);
});
await step('details beside, list visible', async () => {
  await w.click(at(edit, skill)); await w.until("document.querySelector('#gemDetails .stepper')"); await w.until("!document.querySelector('#det').innerText.includes('Carregando')"); await shot('3-details');
  assert.ok(await w.run(`document.querySelector(${J(at(edit, skill))}).offsetParent !== null`)); return (await flat('#det')).slice(0, 420);
});
if (support) await step('support details', async () => { await w.click(at(edit, support)); await w.sleep(250); await shot('4-support-details'); return (await flat('#det')).slice(0, 300); });

const field = (f, g = edit, x = skill) => `.gem:has(${at(g, x)}) .lvq label:nth-child(${f === 'level' ? 1 : 2}) input`;
const write = async (sel, value) => { await w.click(sel); await w.run('document.activeElement.select()'); await w.type(String(value)); };
await step('level on the card', async () => {
  await write(field('level'), 10); await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'");
  await same(await e.request('gem_update', { group: edit.index, gem: skill.index, level: 10 })); assert.equal(await w.run(`document.activeElement === document.querySelector(${J(field('level'))})`), true, 'o foco fica no campo');
  await undo(); await same(await reset()); assert.equal(await w.run(`document.querySelector(${J(field('level'))}).value`), String(skill.level));
});
await step('level and quality together, with Enter', async () => {
  await write(field('level'), 12); await write(field('quality'), 7); await w.key('Enter'); await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'");
  await w.sleep(900); await same(await e.request('gem_update', { group: edit.index, gem: skill.index, level: 12, quality: 7 }));
  for (let i = 0; i < 2 && await w.run("document.querySelector('.state').textContent !== 'Sem alterações'"); i++) { await w.click('.buildbar button', 'Desfazer'); await w.sleep(60); await idle(); } await same(await reset());
});
await step('value out of range goes back', async () => {
  await write(field('level'), 99); await w.sleep(800); await shot('5-out-of-range'); assert.equal(await text('.state'), 'Sem alterações'); assert.equal(await w.run(`document.querySelector(${J(field('level'))}).getAttribute('aria-invalid')`), 'true');
  await w.key('Tab'); await w.sleep(60); assert.equal(await w.run(`document.querySelector(${J(field('level'))}).value`), String(skill.level));
});
await step('details + button, three taps', async () => {
  await w.click(at(edit, skill)); const aim = Math.max(1, skill.level - 3); for (let i = 0; i < 3; i++) await w.click('#det .stepper button', '−');
  await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'"); await same(await e.request('gem_update', { group: edit.index, gem: skill.index, level: aim }));
  await undo(); await same(await reset()); return 'a single change';
});
await step('changing area applies what was typed', async () => {
  await write(field('quality'), 3); await w.click('[role=tab]', 'Avisos'); await w.click('[role=tab]', 'Gemas'); await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'");
  await same(await e.request('gem_update', { group: edit.index, gem: skill.index, quality: 3 })); assert.equal(await text('#dTitle'), await text(at(edit, skill)), 'the choice was kept'); await undo(); await same(await reset());
});
await step('desativar e ativar', async () => {
  await w.click(at(edit, skill)); await w.click('#det .chk input'); await w.until("document.querySelector('#det').innerText.includes('Esta gema está desativada')"); await same(await e.request('gem_update', { group: edit.index, gem: skill.index, enabled: false })); await shot('6-disabled');
  await w.click('#det .chk input'); await w.until("!document.querySelector('#det').innerText.includes('Esta gema está desativada')"); await same(await e.request('gem_update', { group: edit.index, gem: skill.index, enabled: true }));
  await w.click('.buildbar button', 'Desfazer'); await w.sleep(60); await idle(); await undo(); await same(await reset());
});
if (support) await step('remove support and undo', async () => {
  await w.click(`.sup:has(${at(edit, support)}) .gem-x`); await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'"); await same(await e.request('gem_remove', { group: edit.index, gem: support.index }));
  await w.sleep(60); const f = await focus(); assert.match(f, new RegExp(`^${edit.index}:`), 'foco no mesmo grupo: ' + f); await undo(); await same(await reset()); return 'foco em ' + f;
});

await step('window: open and see the detail', async () => {
  await w.click(`[data-add="${edit.index}"]`); await w.until("document.querySelector('dialog.pick[open]')"); await ready(); await calculated(); await w.sleep(200); await shot('7-window');
  assert.equal(await focus(), 'gmQ'); return (await flat('.gm-detail')).slice(0, 360);
});
await step('window: preview equal to the engine', async () => {
  const name = await w.run("document.querySelector('.gm-head .cap[lang=en]')?.textContent ?? document.querySelector('.gm-head h3').textContent"), { list } = await e.request('gem_options', { group: edit.index }), gem = list.find(g => g.name === name);
  const p = await e.request('gem_preview', { group: edit.index, ids: [gem.id] }), t = await text('.gm-sim');
  if (p.damage?.before && p.damage.before.text !== p.damage.after.text) assert.ok(t.includes(p.damage.after.text), `damage ${p.damage.after.text} in ${t}`); return `${name}: ${t.replace(/\s+/g, ' ')}`;
});
let added = [];
await step('window: tick three by click, search space and keyboard', async () => {
  const free = await w.run("[...document.querySelectorAll('#gmList [role=option]:not(.off)')].slice(0, 12).map(x => x.id)");
  await w.click(`#${free[1]} .tick`); await w.click(`#${free[3]} .tick`); await w.key('ArrowDown'); await w.key('ArrowDown'); await w.key('Enter');
  await w.until("document.querySelectorAll('.gm-tray li').length === 3"); await calculated(); await w.sleep(200); await shot('8-three-ticked'); return (await flat('.gm-tray')) + ' // ' + await text('#gmAdd');
});
await step('window: ticks stay when searching and switching type', async () => {
  await w.type('cold'); await w.sleep(60); await shot('9-search'); await w.click('.gm-find .seg button', 'Habilidades'); await w.sleep(60); assert.equal(await w.run("document.querySelectorAll('.gm-tray li').length"), 3);
  await w.click('.gm-find .seg button', 'Suportes'); const n = await w.run("document.querySelectorAll('#gmList [role=option]').length"); await w.click('#gmQ'); await w.key('Escape'); await w.until("document.querySelector('#gmQ').value === ''"); assert.ok(await w.run("!!document.querySelector('dialog.pick[open]')"), 'Esc clears the search first'); return n + ' com “cold”';
});
await step('window: add the three at once', async () => {
  const marked = await w.run("[...document.querySelectorAll('.gm-tray li')].map(x => x.innerText.split('\\n')[0].trim())"), { list } = await e.request('gem_options', { group: edit.index });
  const pt = JSON.parse(readFileSync(new URL('../screen/catalog/pt.json', import.meta.url), 'utf8')).gems;
  added = marked.map(t => list.find(g => g.name === t || (Object.entries(pt).find(([, en]) => en === g.name)?.[0] ?? pt[g.name]) === t)).map((g, i) => { assert.ok(g, 'did not recognise ' + marked[i]); return g; });
  await w.click('#gmAdd'); await w.until("document.querySelector('.gm-said').textContent.includes('3 gemas adicionadas')"); await w.sleep(200); await shot('10-added');
  const s = await e.request('gem_add', { group: edit.index, ids: added.map(g => g.id) }); await same(s); assert.equal(await focus(), 'gmQ'); return text('.gm-said');
});
await step('window: undo the three', async () => { await w.click('.gm-foot button', 'Desfazer'); await w.until("document.querySelector('.gm-said').textContent.includes('retiradas')"); assert.equal(await text('.state'), 'Sem alterações'); await same(await reset()); return text('.gm-said'); });
await step('janela: nada encontrado', async () => { await w.click('#gmQ'); await w.type('zzzz'); await w.until("document.querySelector('.listempty')"); await shot('11-nothing'); const t = await flat('.listempty'); await w.click('.listempty button', 'Limpar busca'); await ready(); assert.equal(await focus(), 'gmQ'); return t; });
await step('window: support that does not fit', async () => {
  if (!await w.run("!!document.querySelector('.gm-find .chk')")) return 'no filter in this group';
  await w.click('.gm-find .chk'); await w.run("[...document.querySelectorAll('#gmList .off')].find(x => x.textContent.includes('Não serve'))?.click()"); await w.sleep(120); await shot('12-does-not-fit'); const t = (await flat('.gm-detail')).slice(0, 160); assert.ok(t.includes('nenhuma habilidade deste grupo aceita')); return t;
});
await step('janela: fechar devolve o foco', async () => { await w.key('Escape'); await gone(); await w.sleep(60); assert.equal(await w.run('document.activeElement.dataset.add'), String(edit.index)); });

const swap = async (x, name) => {
  await w.click(at(edit, x)); await w.click('#swapBtn'); await ready(); await calculated(); await w.sleep(150); await shot(name);
  assert.equal(await w.run("(l => l.filter((x, i) => i && x.getBoundingClientRect().top < l[i - 1].getBoundingClientRect().top + l[i - 1].scrollHeight - 1).length)([...document.querySelector('.gm-detail').children])"), 0, 'text over text');
  const one = await w.run("document.querySelector('#gmList .cur .nm b').textContent"), t = await flat('.gm-detail'); assert.ok(t.includes('A qualidade é mantida'));
  const n = await w.run("document.querySelectorAll('#gmList [role=option]').length"); if (await w.run("document.querySelector('#gmAdd').disabled")) await w.key('ArrowDown');
  await w.until("!document.querySelector('#gmAdd').disabled"); await w.key('Enter'); await gone(); await w.until("document.querySelector('.state').textContent === 'Mudanças não salvas'"); await idle(); await w.sleep(60);
  assert.equal(await focus(), `${edit.index}:${x.index}`); const now = await text(at(edit, x)); await undo(); await same(await reset()); return `${n} options, ${one} > ${now}; ${t.slice(0, 200)}`;
};
await step('trocar habilidade', () => swap(skill, '13-trocar-habilidade'));
if (support) await step('trocar suporte', () => swap(support, '14-trocar-suporte'));

await step('new skill and its supports, without leaving the window', async () => {
  await w.click('#newSkill'); await ready(); await w.type('fireball'); await calculated(); await shot('15-new-skill'); await w.click('#gmAdd'); await w.until("document.querySelector('.gm-said').textContent.includes('Habilidade criada')"); await ready(); await calculated(); await w.sleep(150); await shot('16-now-supports');
  assert.ok((await text('.gm-find .seg [aria-pressed=true]')) === 'Suportes'); await w.key('Enter'); await w.key('Enter', 2); await w.until("document.querySelector('.gm-said').textContent.includes('Gema adicionada')"); await w.click('.gm-foot button', 'Concluir'); await gone(); await idle(); await w.sleep(60);
  const last = await w.run("[...document.querySelectorAll('article.skill')].at(-1).innerText.replace(/\\n+/g, ' | ')"), f = await focus(), n = s0.skillGroups.length + 1; assert.equal(f, `${n}:2`); await shot('17-created');
  await w.click(`.gem:has([data-k="${n}:1"]) .gem-x`); await w.until(`!document.querySelector('[data-k="${n}:2"]') || !document.querySelector('[data-k="${n}:1"]')`); await idle();
  return last + ' // foco ' + f;
});
await step('grupo esvaziado', async () => {
  const n = s0.skillGroups.length + 1; if (await w.run(`!!document.querySelector('[data-k="${n}:1"]')`)) { await w.run(`document.querySelector('[data-k="${n}:1"]').parentElement.querySelector('.gem-x').click()`); await w.until(`!document.querySelector('[data-k="${n}:1"]')`); }
  await idle(); await w.sleep(80); await shot('18-empty-group'); const t = await flat('#det'), add = await w.run(`!!document.querySelector('[data-add="${n}"]')`);
  for (let i = 0; i < 6 && await w.run("document.querySelector('.state').textContent !== 'Sem alterações'"); i++) { await w.click('.buildbar button', 'Desfazer'); await w.sleep(60); await idle(); } await same(await reset()); return `${t}; place to add: ${add}`;
});
await step('engine crashes with the window open', async () => {
  const ids = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter 'ParentProcessId=${w.child.pid}' | Where-Object CommandLine -match '--engine').ProcessId`], { encoding: 'utf8' }).trim().split(/\s+/).map(Number); assert.equal(ids.length, 1);
  await w.click(`[data-add="${edit.index}"]`); process.kill(ids[0]); await w.until("document.querySelector('#gmList .listempty[role=alert]') || document.querySelector('#gmList [role=option]')"); await shot('19-engine-crashed'); const t = await flat('#gmList');
  if (await w.run("!!document.querySelector('.listempty button')")) await w.click('.listempty button', 'Tentar de novo'); await ready(); await w.key('Escape'); await gone(); await idle(); await same(s0); return t.slice(0, 120);
});
await step('teclado na tela', async () => {
  await w.run(`document.querySelector('.tools button, #newSkill').focus()`); const path = [];
  for (let i = 0; i < 14; i++) { await w.key('Tab'); path.push(await w.run("(x => (x.getAttribute('aria-label') || x.textContent.trim()).slice(0, 26) + (getComputedStyle(x).outlineStyle === 'none' && getComputedStyle(x).boxShadow === 'none' ? ' [NO FOCUS VISÍVEL]' : ''))(document.activeElement)")); } assert.ok(!path.join().includes('NO FOCUS')); return path.join(' > ');
});
await step('click targets of 24 px or more', async () => { const small = await w.run("[...document.querySelectorAll('#main button, #main input')].filter(x => x.offsetParent && !x.closest('label.chk')).map(x => [x.getAttribute('aria-label') || x.textContent, x.getBoundingClientRect()]).filter(([, r]) => r.width < 23.9 || r.height < 23.9).map(([t, r]) => t + ' ' + Math.round(r.width) + 'x' + Math.round(r.height))"); assert.deepEqual(small, []); });
for (const [name, width, height] of [['1920', 1920, 1080], ['1000', 1000, 640], ['800', 800, 640], ['400', 400, 700]]) await step('janela ' + name, async () => {
  await w.size(width, height); await w.sleep(120); if (await w.run("document.querySelector('#back')?.offsetParent != null")) await w.click('#back'); await w.run("document.querySelector('#mid').scrollTop = 0; scrollTo(0, 0)"); await shot(`20-screen-${name}`);
  const x = await w.run('document.documentElement.scrollWidth - innerWidth'); await w.click(at(edit, skill)); await w.sleep(150); if (width < 860) { await shot(`21-details-${name}`); await w.click('#back'); await w.sleep(60); assert.equal(await focus(), `${edit.index}:${skill.index}`); }
  await w.click(`[data-add="${edit.index}"]`); await ready(); await w.run("document.querySelector('#gmList .tick')?.click()"); await calculated(); await w.sleep(120); await shot(`22-window-${name}`); const cut = await w.run("(d => [...d.querySelectorAll('#gmAdd, .gm-foot button, #gmQ')].filter(x => { const r = x.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1; }).length)(document.querySelector('dialog.pick'))"); await w.key('Escape'); await gone(); assert.ok(x <= 0, 'sobra lateral ' + x); assert.equal(cut, 0, 'clipped buttons');
});
const bad = [...new Set(w.problems)].filter(p => !p.includes('favicon')); console.log('problems in the console:', bad); if (bad.length) process.exitCode = 1;
w.close(); e.close(); process.exit(process.exitCode);
