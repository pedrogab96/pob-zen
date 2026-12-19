// Import of a character (the answer of the game's website) through the engine's own importer. Tests source files directly.
// The character here is made up from the passives of a copy of a test build: it proves the wiring, not the real answer of the website.
// Does not compile, launch the app, use the network, or touch original builds.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ENGINE } from './engine-path.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url));
const shared = fileURLToPath(new URL('../../../../Shared/poe2-app/', import.meta.url));
const python = spawn('py', ['-I', shared + 'prova-motor/run.py', ENGINE, root + 'app/bridge/bridge.lua'], { windowsHide: true });
const pending = new Map();
let serial = 0;
createInterface({ input: python.stdout }).on('line', line => {
  if (!line.startsWith('@@')) return;
  const reply = JSON.parse(line.slice(2)), entry = pending.get(reply.n);
  if (entry) { pending.delete(reply.n); clearTimeout(entry.timer); reply.error ? entry.reject(new Error(reply.error)) : entry.resolve(reply.ok); }
});
python.stderr.on('data', data => process.stderr.write(data));
function request(command, values = {}) {
  return new Promise((resolve, reject) => {
    const n = ++serial;
    const timer = setTimeout(() => { pending.delete(n); reject(new Error('Tempo esgotado')); }, 60000);
    pending.set(n, { resolve, reject, timer });
    python.stdin.write(JSON.stringify({ n, command, ...values }) + '\n');
  });
}
try {
  const xml = readFileSync(shared + 'builds-importadas/Monk-Chayula-1_0.xml', 'utf8');
  const spec = xml.match(/<Spec [^>]*? nodes="([^"]*)"/)[1].split(',').map(Number);
  const character = { name: 'Teste', class: 'Acolyte of Chayula', level: 90, league: 'Standard', equipment: [], jewels: [], skills: [],
    passives: { hashes: spec, specialisations: {}, jewel_data: {}, skill_overrides: {}, quest_stats: [], alternate_ascendancy: 0 } };

  const r = await request('character_import', { character: JSON.stringify(character), name: 'Teste', who: 'Teste' });
  assert.equal(r.class, 'Monk');
  assert.equal(r.ascendancy, 'Acolyte of Chayula');
  assert.equal(r.level, 90);
  assert.ok(r.points[0][0] > 50, 'allocated passives: ' + r.points[0]);
  const reopened = await request('open', { xml: r.xml, name: 'Teste' });
  assert.deepEqual(reopened.points, r.points);
  // The character is remembered the way Path of Building does (SHA-1 of the name), so the build can be updated from the game later.
  const hash = createHash('sha1').update('Teste').digest('hex');
  assert.equal(r.importHash, hash);
  assert.equal(reopened.importHash, hash, 'the hash returns on saving and reopening');
  assert.match(r.xml, new RegExp('lastCharacterHash="' + hash + '"'));
  console.log('PASSED  character imported:', r.class, r.ascendancy, 'level', r.level, 'pontos', r.points.map(p => p.join('/')).join(' '));

  await assert.rejects(request('character_import', { character: 'this is not json', name: 'x', who: 'x' }), /Não consegui importar/);
  const after = await request('open', { xml: r.xml, name: 'Teste' });
  assert.deepEqual(after.points, r.points);
  console.log('PASSED  invalid character gives an error and the previous build stays');
} finally { python.kill(); }
