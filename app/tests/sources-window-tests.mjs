// The "Dano" page in the app's real window: pick a skill, see each item, buff, support and passive with its icon,
// and check that the build stays as it was.
// usage: OFICINA_EXE=<package exe> [SHOT=png] node tests/sources-window-tests.mjs build-copy.xml
import assert from 'node:assert/strict';
import { openWindow } from './window.mjs';

const w = await openWindow(process.env.OFICINA_EXE, [process.argv[2]]);
const step = async (name, fn) => { await fn(); console.log('ok', name); };
const skills = "[...document.querySelectorAll('.damage .skills button')].map(b => b.innerText.replace(/\\s+/g, ' '))";
const done = "document.querySelectorAll('.damage section li').length > 0";
const rows = "[...document.querySelectorAll('.damage section')].map(s => s.getAttribute('aria-label') + ': ' + s.querySelectorAll('li').length + ', sem ícone ' + [...s.querySelectorAll('li')].filter(l => !l.querySelector('img, .tree-ico:not(.noart)')).length)";
try {
  await w.size(1360, 860);
  await w.until("[...document.querySelectorAll('[role=tab]')].some(t => t.textContent === 'Dano')");
  await step('the page lists the skills and where the first one comes from', async () => {
    await w.click('[role=tab]', 'Dano'); await w.until(done, 60000); await w.sleep(2500);
    console.log(await w.run(skills)); console.log(await w.run(rows));
    assert.equal(await w.run("new Set([...document.querySelectorAll('.damage .skills button')].map(b => b.offsetWidth + 'x' + b.offsetHeight)).size"), 1, 'skill cards of one size');
    if (process.env.SHOT) await w.shot(process.env.SHOT);
  });
  await step('the jewel is listed, however little it adds', async () => {
    assert.equal(await w.run("[...document.querySelectorAll('.damage section li')].some(l => l.innerText.includes('Joia'))"), true);
    console.log(await w.run("[...document.querySelectorAll('.damage section li')].filter(l => l.innerText.includes('Joia')).map(l => l.innerText.replace(/\\s+/g, ' '))"));
  });
  await step('the weapon shows its number', async () => {
    const text = await w.run("[...document.querySelectorAll('.damage section li')].find(l => l.innerText.includes('Arma'))?.innerText.replace(/\\s+/g, ' ')");
    assert.match(text, /\+[\d.]+/); console.log(text);
  });
  await step('another skill can be picked', async () => {
    await w.click('.damage .skills button', 'Snipe'); await w.sleep(100); await w.until(done, 60000);
    assert.equal(await w.run("document.querySelector('.damage [aria-pressed=true]').innerText.includes('Snipe')"), true);
    console.log(await w.run(rows));
  });
  await step('the build did not change', async () => assert.equal(await w.run("document.querySelector('.state').textContent"), 'Sem alterações'));
  await step('a narrow window has no sideways scroll', async () => {
    await w.size(520, 760); await w.sleep(400);
    assert.equal(await w.run("document.querySelector('.damage').scrollWidth <= document.querySelector('.damage').clientWidth"), true);
    if (process.env.SHOT) await w.shot(process.env.SHOT.replace('.png', '-estreita.png'));
  });
  assert.deepEqual(w.problems, []);
  console.log('all passed');
} finally { w.close(); }
