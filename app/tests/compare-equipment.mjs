// Old screen and new screen, same build, same swaps, real windows, one after the other. Compares what is shown, the file saved, and the time.
// usage: OLD_EXE=<old package exe> OFICINA_EXE=<new package exe> node tests/compare-equipment.mjs build.xml [rounds]   (works on copies of the file)
import { openWindow } from './window.mjs';
import { copyFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [source, rounds = '1'] = process.argv.slice(2), IDS = ['TotalEHP', 'EnergyShield', 'Life', 'Mana', 'Spirit', 'SpiritUnreserved', 'Str', 'Dex', 'Int'];
const dir = mkdtempSync(join(tmpdir(), 'cmp-')), times = {}, note = (who, what, ms) => ((times[what] ??= {})[who] ??= []).push(ms);
const J = JSON.stringify;
// Clicks and measures inside the page, so that both sides are measured the same way.
const timed = (w, find, cond) => w.run(`new Promise((ok, no) => { const x = ${find}; if (!x) return no(new Error('nada para clicar: ' + ${J(find)})); if (x.disabled) return no(new Error('desativado: ' + ${J(find)})); const t = performance.now(); x.click(); (function look() { if (${cond}) return ok(performance.now() - t); if (performance.now() - t > 60000) return no(new Error('esperei: ' + ${J(cond)})); setTimeout(look, 2); })(); })`);

async function oldApp(n) {
  const file = join(dir, `old${n}.xml`); copyFileSync(source, file);
  const w = await openWindow(process.env.OLD_EXE, [file], +(process.env.PORT ?? 9333)), log = [];
  await w.until(`typeof State !== 'undefined' && State.current && document.querySelector('#damage')`); note('antiga', 'abrir', performance.now() - w.started);
  const read = () => w.run(`(() => { const c = State.current, v = {}; (document.querySelector('#attributes').innerText + ' ' + document.querySelector('#defense').innerText).match(/[+−-]?[0-9][0-9.,]*%?|imune|sem limite/gi).forEach((t, i) => { v['tela' + i] = t; }); for (const r of c.numbers) if (${J(IDS)}.includes(r.id)) v[r.id] = r.text; return { damage: document.querySelector('#damage').innerText, skill: c.skill?.text, v, warn: document.querySelector('#warningCount').textContent }; })()`);
  log.push(['início', await read()]);
  const plan = await w.run(`State.current.items.filter(e => document.querySelector('.equipment-slot[data-slot="' + CSS.escape(e.slot) + '"]') && (e.item || e.options.length)).flatMap(e => { const o = e.options.findIndex(o => o.id !== e.item?.id); return [...(o >= 0 ? [{ slot: e.slot, n: o, name: e.options[o].name }] : []), ...(e.item ? [{ slot: e.slot, n: -1, name: 'vazio' }] : [])]; })`);
  const go = async p => {
    await w.run(`document.querySelector('.equipment-slot[data-slot="${p.slot}"]').click()`);
    const find = p.n < 0 ? `[...document.querySelectorAll('button')].find(b => b.textContent === 'Tirar e deixar vazio')` : `document.querySelectorAll('.item-option')[0] && [...document.querySelectorAll('.item-option')].find(b => b.textContent.includes(${J(p.name)}))`;
    if (!await w.run(`!!(${find})`)) await w.run(`document.querySelector('#mode-swap').click()`);
    return timed(w, find, 'State.history.length === window.__h + 1');
  };
  for (const p of plan) {
    await w.run('window.__h = State.history.length'); note('antiga', 'equipar', await go(p)); log.push([`${p.slot} > ${p.name}`, await read()]);
    note('antiga', 'desfazer', await timed(w, `document.querySelector('#undo')`, 'State.history.length === window.__h')); log.push([`${p.slot} > desfeito`, await read()]);
  }
  const kept = plan.filter(p => p.n >= 0).slice(0, 3).concat(plan.filter(p => p.n < 0).slice(-1));
  for (const p of kept) { await w.run('window.__h = State.history.length'); await go(p); }
  log.push(['várias trocas', await read()]);
  await timed(w, `document.querySelector('#save')`, `State.savedXml === State.current.xml && document.querySelector('#notice').textContent.includes('salva')`);
  w.close(); return { log, plan, kept, xml: readFileSync(file, 'utf8'), problems: w.problems };
}
async function newApp(n, plan, kept) {
  const file = join(dir, `new${n}.xml`); copyFileSync(source, file);
  const w = await openWindow(process.env.OFICINA_EXE, [file], +(process.env.PORT ?? 9333)), log = [];
  await w.until(`document.querySelectorAll('#mid .slot').length > 5 && document.querySelector('#res').innerText.length > 50`); note('nova', 'abrir', performance.now() - w.started);
  await w.size(1920, 1080);
  const read = () => w.run(`({ text: document.querySelector('#res').innerText, warn: document.querySelector('[role=tab]:last-child').textContent.replace(/\\D/g, '') })`);
  const clean = `document.querySelector('.state').textContent !== 'Calculando…'`, undoBtn = `[...document.querySelectorAll('.buildbar button')].find(b => b.textContent === 'Desfazer')`;
  log.push(['início', await read()]);
  const btn = t => `[...document.querySelectorAll('#det button')].find(b => b.textContent.trim().startsWith(${J(t)}))`;
  const go = async p => {
    await w.run(`document.querySelector('#mid .slot[data-slot="${p.slot}"]').click()`); await w.sleep(20);
    if (!await w.run(`!!document.querySelector('#det .opts')`)) { for (const t of ['Trocar ou tirar', 'Escolher da build']) if (await w.run(`!!${btn(t)}`)) { await w.run(`${btn(t)}.click()`); break; } await w.sleep(20); }
    const find = p.n < 0 ? btn('Tirar e deixar') : `document.querySelector('#det .opt')`;
    const a = await timed(w, find, `document.querySelector('#det table') && !document.querySelector('#det [data-go]').disabled`);
    const b = await timed(w, `document.querySelector('#det [data-go]')`, `document.querySelector('#done') && ${clean}`);
    return [a, b];
  };
  for (const p of plan) {
    try {
      const [a, b] = await go(p); note('nova', 'prévia', a); note('nova', 'equipar', b); log.push([`${p.slot} > ${p.name}`, await read()]);
      if (n) await w.until(`![...document.querySelectorAll('#res .cap')].some(x => x.textContent === 'Calculando…')`);
      note('nova', n ? 'desfazer' : 'desfazer logo em seguida', await timed(w, undoBtn, `document.querySelector('.state').textContent === 'Sem alterações'`)); log.push([`${p.slot} > desfeito`, await read()]);
    } catch (e) { log.push([`${p.slot} > ${p.name}`, { text: 'ERRO ' + e.message.split('\n')[0] }]); log.push(['', { text: 'ERRO' }]); }
  }
  for (const p of kept) await go(p);
  log.push(['várias trocas', await read()]);
  await timed(w, `[...document.querySelectorAll('.buildbar button')].find(b => b.textContent === 'Salvar')`, `document.querySelector('.state').textContent === 'Salvo'`);
  w.close(); return { log, xml: readFileSync(file, 'utf8'), problems: w.problems };
}

let bad = 0, checked = 0, values = 0;
for (let n = 0; n < Number(rounds); n++) {
  const a = await oldApp(n); await new Promise(r => setTimeout(r, 1500));
  const b = await newApp(n, a.plan, a.kept); await new Promise(r => setTimeout(r, 1500));
  a.log.forEach(([name, was], i) => {
    const now = b.log[i][1], tokens = new Set(now.text.split(/[\s()]+/)); checked++;
    const missing = [...(was.skill ? [['dano', was.skill]] : []), ...Object.entries(was.v)].filter(([, t]) => { values++; return !tokens.has(t) && !(t === 'sem limite' && now.text.includes(t)); });
    if (missing.length || was.warn !== now.warn) { bad++; console.log('DIFERENTE', name, J(missing), `avisos ${was.warn} x ${now.warn}`, now.text.startsWith('ERRO') ? now.text : ''); }
  });
  const same = a.xml === b.xml; console.log(`rodada ${n + 1}: ${a.plan.length} trocas, avisos no início ${a.log[0][1].warn} x ${b.log[0][1].warn}, arquivo salvo ${same ? 'idêntico' : 'DIFERENTE'}`); if (!same) bad++;
  const p = [...a.problems, ...b.problems].filter(x => !x.includes('favicon')); if (p.length) console.log('problemas', p);
}
const mid = l => [...l].sort((x, y) => x - y)[l.length >> 1];
console.log(`${checked} leituras, ${values} valores, ${bad} diferenças`);
for (const [what, who] of Object.entries(times)) console.log(what.padEnd(24), Object.entries(who).map(([k, l]) => `${k}: mediana ${Math.round(mid(l))} ms, pior ${Math.round(Math.max(...l))} ms (${l.length}x)`).join('  |  '));
process.exit(bad ? 1 : 0);
