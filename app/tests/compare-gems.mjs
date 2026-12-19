// Old gem screen and new gem screen, same build, same changes, real windows, one after the other. Compares what is shown, the file saved, and the time.
// usage: OLD_EXE=<old package exe> OFICINA_EXE=<new package exe> node tests/compare-gems.mjs build.xml [rounds]   (works on copies of the file)
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openWindow } from './window.mjs';

const [source, rounds = '1'] = process.argv.slice(2), J = JSON.stringify, IDS = ['TotalEHP', 'EnergyShield', 'Life', 'Mana', 'Spirit', 'SpiritUnreserved', 'Str', 'Dex', 'Int'];
const dir = mkdtempSync(join(tmpdir(), 'cmpg-')), times = {}, note = (who, what, ms) => ((times[what] ??= {})[who] ??= []).push(ms);
// Acts and measures inside the page, so that both sides are measured the same way.
const timed = (w, find, cond, act = 'x.click()') => w.run(`new Promise((ok, no) => { const x = ${find}; if (!x) return no(new Error('nada para usar: ' + ${J(find)})); if (x.disabled) return no(new Error('desativado: ' + ${J(find)})); const t = performance.now(); ${act}; (function look() { if (${cond}) return ok(performance.now() - t); if (performance.now() - t > 60000) return no(new Error('esperei: ' + ${J(cond)})); setTimeout(look, 2); })(); })`);

// What to do, with gems the engine says that fit. Each change is made, read and undone; then some stay and the file is saved.
const PLAN = `(async () => {
  const groups = State.current.skillGroups, out = [], own = g => g.gems.filter(x => !x.readOnly), at = (g, x) => ({ g: g.index, i: x.index, id: x.id, name: x.name });
  const skills = groups.flatMap(g => own(g).filter(x => !x.support).map(x => [g, x])), supports = groups.flatMap(g => own(g).filter(x => x.support).map(x => [g, x]));
  for (const [g, x] of skills.slice(0, 5)) out.push({ do: 'level', ...at(g, x), level: x.level > 10 ? x.level - 3 : x.level + 3, quality: x.quality || 0 });
  for (const [g, x] of skills.slice(0, 2)) out.push({ do: 'quality', ...at(g, x), level: x.level, quality: 11 });
  for (const [g, x] of [skills[0], supports[1], supports.at(-1)].filter(Boolean)) out.push({ do: 'disable', ...at(g, x) });
  for (const [g, x] of [...supports.filter((_, i) => i % 7 === 2).slice(0, 3), skills.at(-1)].filter(Boolean)) out.push({ do: 'remove', ...at(g, x) });
  const main = groups.find(g => g.main && own(g).length) ?? skills[0][0], { list } = await Engine.request('gem_options', { group: main.index }, { quiet: true });
  const unique = x => list.filter(y => y.name === x.name).length === 1, fits = list.filter(x => x.support && x.fits && unique(x) && !main.gems.some(y => y.id === x.id)), pick = n => ({ id: fits[n].id, name: fits[n].name });
  const step = Math.floor(fits.length / 5), old = main.gems.find(x => x.support && !x.readOnly), skill = list.find(x => x.name === 'Fireball') ?? list.find(x => !x.support && unique(x));
  for (const n of [0, step, 2 * step]) out.push({ do: 'add', g: main.index, gems: [pick(n)] });
  if (old) out.push({ do: 'swap', ...at(main, old), gems: [pick(3 * step)] });
  out.push({ do: 'add', g: main.index, gems: [pick(1), pick(step + 1), pick(2 * step + 1)], many: true }, { do: 'new-skill', g: 0, gems: [{ id: skill.id, name: skill.name }] });
  return out; })()`;
const named = p => `${p.do} ${p.name ?? ''} ${(p.gems ?? []).map(x => x.name).join(' + ')} (group ${p.g})`;
const keep = plan => [...plan.filter(p => p.do === 'level').slice(0, 2), ...plan.filter(p => p.do === 'disable').slice(1, 2), ...plan.filter(p => p.many), ...plan.filter(p => p.do === 'swap'), ...plan.filter(p => p.do === 'new-skill')];

async function oldApp(n) {
  const file = join(dir, `old${n}.xml`); copyFileSync(source, file);
  const w = await openWindow(process.env.OLD_EXE, [file], +(process.env.PORT ?? 9333)), log = [];
  await w.until(`typeof State !== 'undefined' && State.current && document.querySelector('#damage')`); note('old', 'open build', performance.now() - w.started);
  // The engine answers one request at a time: after this answer nothing else is running.
  const quiet = () => w.run(`Engine.request('skill_damage', {}, { quiet: true }).then(r => { window.__dmg = r.skills; })`);
  const read = async () => { await quiet(); return w.run(`(() => { const c = State.current, v = {}; for (const r of c.numbers) if (${J(IDS)}.includes(r.id)) v[r.id] = r.text; const active = new Set(c.skillGroups.flatMap(g => g.gems.filter(x => !x.support && x.enabled).map(x => x.name)));
    return { skill: c.skill?.text, v, per: window.__dmg.filter(d => active.has(d.name)).map(d => d.text), warn: document.querySelector('#warningCount').textContent, req: c.gemRequirements?.attributes.map(a => [a.required, a.met]) ?? [],
      gems: c.skillGroups.flatMap(g => g.gems.map(x => [g.index + ':' + x.index, ...(x.readOnly || x.support ? [] : [x.level, x.quality || 0]), x.enabled])) }; })()`); };
  log.push(['start', await read()]);
  await quiet(); note('old', 'open the area', await timed(w, `document.querySelector('#tabGems')`, `document.querySelectorAll('#gemSkills [data-gem]').length`));
  const plan = await w.run(PLAN), done = 'State.history.length === window.__h + 1', entry = p => `document.querySelector('[data-gem-entry="${p.g}:${p.i}"]')`;
  const go = async p => {
    await w.run('window.__h = State.history.length'); await quiet();
    if (p.do === 'level' || p.do === 'quality') return timed(w, entry(p), done, `const f = x.querySelectorAll('.gem-inline-edit input'); f[0].value = ${p.level}; f[1].value = ${p.quality}; x.querySelector('.gem-inline-edit button').click()`);
    if (p.do === 'remove') return timed(w, `${entry(p)}.querySelector('.gem-remove')`, done);
    if (p.do === 'disable') { await w.run(`${entry(p)}.querySelector('.gem-details-link').click()`); return timed(w, `document.querySelector('#gemDetail [aria-label="Gema ativada"]')`, done); }
    const open = p.do === 'new-skill' ? `document.querySelector('.gem-new-skill')` : p.do === 'swap' ? `document.querySelector('[data-gem="${p.g}:${p.i}"]')` : `document.querySelector('[aria-label="Adicionar gema ao grupo ${p.g}"]')`;
    note('old', 'open the gems window', await timed(w, open, `document.querySelector('.gp-card')`)); let ms = 0;
    for (const [k, gem] of p.gems.entries()) {
      await w.run(`window.__h = State.history.length; [...document.querySelectorAll('.gp-card')].find(x => x.querySelector('.gp-name').textContent === ${J(gem.name)}).click()`); await quiet();
      ms += await timed(w, `document.querySelector('.gp-add')`, done); if (p.do !== 'swap') await w.until(`[...document.querySelectorAll('.gp-foot button')].at(-1)?.disabled === false`); if (!k) p.first = ms;
    }
    if (p.do !== 'swap') await w.run(`[...document.querySelectorAll('.gp-foot button')].at(-1).click()`);
    return ms;
  };
  const back = async p => { let ms; for (let i = 0; i < (p.gems?.length ?? 1); i++) { await w.run('window.__h = State.history.length'); await quiet(); ms = await timed(w, `document.querySelector('#undo')`, 'State.history.length === window.__h - 1'); } return ms; };
  for (const p of plan) { note('old', p.many ? 'add three' : p.do, await go(p)); log.push([named(p), await read()]); note('old', 'undo', await back(p)); log.push([named(p) + ' > undone', await read()]); }
  for (const p of keep(plan)) await go(p);
  log.push(['several changes', await read()]);
  await timed(w, `document.querySelector('#save')`, `State.savedXml === State.current.xml && document.querySelector('#notice').textContent.includes('salva')`);
  w.close(); return { log, plan, xml: readFileSync(file, 'utf8'), problems: w.problems };
}

async function newApp(n, plan) {
  const file = join(dir, `new${n}.xml`); copyFileSync(source, file);
  const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333)), log = [];
  await w.until(`document.querySelectorAll('#mid .slot').length > 5 && document.querySelector('#summary-panel').innerText.length > 50`); note('new', 'open build', performance.now() - w.started);
  await w.size(1920, 1080); await w.until(`![...document.querySelectorAll('#summary-panel .cap')].some(x => x.textContent === 'Calculando…')`);
  note('new', 'open the area', await timed(w, `[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Gemas')`, `document.querySelectorAll('#mid [data-k]').length`));
  const settled = () => w.until(`document.querySelector('.state').textContent !== 'Calculando…' && !document.querySelector('.gem-dmg.stale') && ![...document.querySelectorAll('#summary-panel .cap')].some(x => x.textContent === 'Calculando…')`);
  const read = async () => { await settled(); return w.run(`({ text: document.querySelector('#summary-panel').innerText, per: [...document.querySelectorAll('.gem-dmg b')].map(x => x.textContent), warn: document.querySelector('[role=tab]:last-child').textContent.replace(/\\D/g, ''),
    req: [...document.querySelectorAll('.reqs > span:not(.cap)')].map(x => [Number(x.querySelector('b').textContent.replace(/\\D/g, '')), !!x.querySelector('.better')]),
    gems: [...document.querySelectorAll('#mid [data-k]')].map(x => { const row = x.closest('.gem, .sup'); return [x.dataset.k, ...[...row.querySelectorAll('.lvq input')].map(i => Number(i.value)), !row.classList.contains('dis')]; }) })`); };
  log.push(['start', await read()]);
  const row = p => `document.querySelector('[data-k="${p.g}:${p.i}"]').closest('.gem, .sup')`, undoBtn = `[...document.querySelectorAll('.buildbar button')].find(b => b.textContent === 'Desfazer')`;
  // Every change makes a new version of the build: the undo button says which, and the state stops saying that it calculates.
  const before = () => w.run(`window.__t = ${undoBtn}.title`), done = `document.querySelector('.state').textContent === 'Mudanças não salvas' && ${undoBtn}.title && ${undoBtn}.title !== window.__t`;
  const type = (x, v) => `(i => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${J(String(v))}); i.dispatchEvent(new Event('input', { bubbles: true })); })(${x})`;
  const go = async p => {
    await settled(); await before();
    if (p.do === 'level' || p.do === 'quality') return timed(w, row(p), done, `${type(`x.querySelectorAll('.lvq input')[0]`, p.level)}; ${type(`x.querySelectorAll('.lvq input')[1]`, p.quality)}; x.querySelectorAll('.lvq input')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
    if (p.do === 'remove') return timed(w, `${row(p)}.querySelector('.gem-x')`, done);
    if (p.do !== 'add' && p.do !== 'new-skill') await w.run(`document.querySelector('[data-k="${p.g}:${p.i}"]').click()`);
    if (p.do === 'disable') { await w.sleep(30); return timed(w, `document.querySelector('#det .f-set .chk input')`, done); }
    if (p.do === 'swap') await w.sleep(30);
    const open = p.do === 'new-skill' ? `document.querySelector('#newSkill')` : p.do === 'swap' ? `document.querySelector('#swapBtn')` : `document.querySelector('[data-add="${p.g}"]')`;
    note('new', 'open the gems window', await timed(w, open, `document.querySelector('#gmList [role=option]')`));
    for (const gem of p.gems) {
      await w.run(type(`document.querySelector('#gmQ')`, gem.name));
      await w.until(`(() => { const en = document.querySelector('.gm-head .cap[lang=en]')?.textContent ?? document.querySelector('.gm-head h3')?.textContent; if (en === ${J(gem.name)}) return true; const next = document.querySelector('#gmList .cur')?.nextElementSibling ?? document.querySelector('#gmList [role=option]'); next?.click(); return false; })()`, 'achar ' + gem.name, 15000);
      if (p.many) await w.run(`document.querySelector('.gm-mark').click()`);
    }
    const t = await w.until(`document.querySelector('.gm-sim') && !document.querySelector('.gm-sim').innerText.includes('Calculando')`); note('new', 'preview (new only)', t);
    const ms = await timed(w, `document.querySelector('#gmAdd')`, done); if (p.do !== 'swap') { await w.until(`document.querySelector('.gm-said').textContent`); await w.run(`[...document.querySelectorAll('.gm-foot button')].find(b => /^(Concluir|Fechar)$/.test(b.textContent))?.click()`); } await w.until(`!document.querySelector('dialog.pick')`); return ms;
  };
  for (const p of plan) {
    try {
      note('new', p.many ? 'add three' : p.do, await go(p)); log.push([named(p), await read()]);
      note('new', 'undo', await timed(w, undoBtn, `document.querySelector('.state').textContent === 'Sem alterações'`)); log.push([named(p) + ' > undone', await read()]);
    } catch (e) { const text = 'ERRO ' + e.message.split('\n')[0], none = { text, per: [], req: [], gems: [] }; await w.shot(join(dir, 'erro.png')); console.log('capture', dir); log.push([named(p), none], ['', none]); w.close(); return { log, xml: '', problems: w.problems }; }
  }
  for (const p of keep(plan)) await go(p);
  log.push(['several changes', await read()]);
  await timed(w, `[...document.querySelectorAll('.buildbar button')].find(b => b.textContent === 'Salvar')`, `document.querySelector('.state').textContent === 'Salvo'`);
  w.close(); return { log, xml: readFileSync(file, 'utf8'), problems: w.problems };
}

const gone = w => new Promise(r => (w.exitCode !== null ? r() : setTimeout(r, 1500))); // the closed window lets go of the machine before the other side is measured
let bad = 0, checked = 0, values = 0;
for (let n = 0; n < Number(rounds); n++) {
  const a = await oldApp(n); await gone({ exitCode: null }); const b = await newApp(n, a.plan); await gone({ exitCode: null });
  for (const [i, [name, was]] of a.log.entries()) {
    const now = b.log[i]?.[1]; if (!now) { bad++; console.log('MISSING', name); continue; }
    const tokens = new Set(now.text.split(/[\s()]+/)), wrong = []; checked++;
    for (const [k, t] of [...(was.skill ? [['dano', was.skill]] : []), ...Object.entries(was.v)]) { values++; if (!tokens.has(t)) wrong.push(`${k} ${t}`); }
    for (const t of was.per) { values++; if (!now.per.includes(t)) wrong.push('skill damage ' + t); }
    const order = l => J([...l].sort((x, y) => (x[0] < y[0] ? -1 : 1))); values += was.gems.length + was.req.length;
    if (order(was.gems) !== order(now.gems)) wrong.push('gems, levels or qualities');
    if (J(was.req) !== J(now.req)) wrong.push(`requisitos ${J(was.req)} x ${J(now.req)}`);
    if (was.warn !== now.warn) wrong.push(`avisos ${was.warn} x ${now.warn}`);
    if (wrong.length) { bad++; console.log('DIFFERENT', name, wrong.join('; '), now.text.startsWith('ERROR') ? now.text : ''); }
  }
  const same = a.xml === b.xml; if (!same) bad++; console.log(`round ${n + 1}: ${a.plan.length} changes, each one undone, and ${keep(a.plan).length} kept; saved file ${same ? 'identical' : 'DIFFERENT (' + dir + ')'}`);
  const p = [...a.problems, ...b.problems].filter(x => !x.includes('favicon')); if (p.length) { bad++; console.log('problems', p); }
}
const mid = l => [...l].sort((x, y) => x - y)[l.length >> 1];
console.log(`${checked} readings, ${values} values, ${bad} differences`);
for (const [what, who] of Object.entries(times)) console.log(what.padEnd(24), Object.entries(who).map(([k, l]) => `${k}: mediana ${Math.round(mid(l))} ms, pior ${Math.round(Math.max(...l))} ms (${l.length}x)`).join('  |  '));
process.exit(bad ? 1 : 0);
