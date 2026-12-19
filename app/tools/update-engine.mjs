// Tries a new official engine version before the app uses it. Never runs inside the app.
//   node tools/update-engine.mjs v0.26.0         downloads it once, builds a test package, runs the 4 engine tests
//                                                 and compares the numbers of the test builds with the current engine
//   node tools/update-engine.mjs v0.26.0 --use   the same, then switches the app to it, only if every test passed
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startEngine } from '../tests/bridge-client.mjs';

const app = fileURLToPath(new URL('../', import.meta.url));
const engines = fileURLToPath(new URL('../../motores/', import.meta.url));
const testBuilds = fileURLToPath(new URL('../../../../Shared/poe2-app/builds-teste/', import.meta.url));
const current = readFileSync(app + 'engine-version.txt', 'utf8').trim();
const [next, flag] = process.argv.slice(2);
if (!/^v\d+\.\d+\.\d+$/.test(next ?? '')) throw new Error('Give the version, e.g.: node tools/update-engine.mjs v0.26.0');
if (next === current) throw new Error(`The app already uses engine ${next}.`);

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true, ...opts });
  return { ok: r.status === 0, out: (r.stdout ?? '') + (r.stderr ?? '') };
};
const mustRun = (what, cmd, args, opts) => { const r = run(cmd, args, opts); if (!r.ok) throw new Error(`${what} falhou:\n${r.out}`); return r; };
const packageOf = version => version === current ? 'OficinaDeBuilds' : `motor-${version}`;
const exeOf = version => `${app}dist/${packageOf(version)}/OficinaDeBuilds.exe`;

// 1. Official code only (same files as the engine proof), once per version.
const folder = engines + next;
if (!existsSync(folder + '/src/Launch.lua')) {
  console.log(`Downloading engine ${next} from the official repository…`);
  mustRun('Downloading the engine', 'git', ['-c', 'core.autocrlf=false', 'clone', '-q', '--depth', '1', '--branch', next, '--filter=blob:none', '--no-checkout',
    'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git', folder]);
  mustRun('Setting up the engine', 'git', ['-C', folder, 'config', 'core.autocrlf', 'false']);
  mustRun('Choosing the engine files', 'git', ['-C', folder, 'sparse-checkout', 'set', '--no-cone', '/src/**/*.lua', '/src/*.lua', '/src/**/*.json',
    '/src/**/*.bin', '/src/**/*.zip', '/src/**/*.part*', '/runtime/lua/**', '/runtime/*.dll', '/LICENSE.md']);
  mustRun('Copying the engine files', 'git', ['-C', folder, 'checkout', '-q']);
}

// 2. A separate test package, so the app's own package stays on the current engine.
const buildPackage = version => mustRun(`Building the package with ${version}`, 'powershell',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', app + 'build-package.ps1', '-Engine', version, '-Out', packageOf(version)]);
console.log('Building the test package…');
buildPackage(next);

// 3. The 4 engine tests against the new version.
const testNames = ['run-tests', 'gems-tests', 'weapon-sets-tests', 'character-import-tests'];
const tests = testNames.map(name => {
  const r = run('node', [`${name}.mjs`], { cwd: app + 'tests', env: { ...process.env, OFICINA_ENGINE: next, OFICINA_EXE: exeOf(next) } });
  const passed = r.ok && !/FALHOU/.test(r.out);
  console.log(`${passed ? 'PASSED' : 'FAILED'}  ${name}`);
  if (!passed) console.log(r.out.split('\n').filter(l => /FALHOU|Error|erro/i.test(l)).slice(0, 15).join('\n'));
  return passed;
});

// 4. Before and after on each test build: damage and every number that changed. Saved as JSON (the app's screen) and Markdown.
const format = n => n === undefined ? '—' : n.toLocaleString('pt-BR');
const result = { current, next, tests: tests.map((passed, i) => ({ name: testNames[i], passed })), allPassed: tests.every(Boolean), builds: [] };
const before = startEngine(exeOf(current)), after = startEngine(exeOf(next));
for (const file of readdirSync(testBuilds).filter(f => f.endsWith('.xml'))) {
  const xml = readFileSync(testBuilds + file, 'utf8').replaceAll('\r\n', '\n'), name = file.replace(/\.xml$/, '');
  const [a, b] = await Promise.all([before, after].map(e => e.request('open', { xml, name }).catch(e => ({ error: e.message }))));
  if (a.error || b.error) { result.builds.push({ name, error: [a.error, b.error].filter(Boolean).join(' ') }); continue; }
  const byId = list => new Map(list.filter(s => s.n !== undefined).map(s => [s.id, s]));
  const old = byId(a.numbers), now = byId(b.numbers), changed = [];
  for (const id of new Set([...old.keys(), ...now.keys()])) {
    const x = old.get(id), y = now.get(id);
    if (x?.n !== y?.n) changed.push({ label: (x ?? y).label ?? id, before: x?.n, after: y?.n });
  }
  const lost = b.lostGems.filter(g => !a.lostGems.includes(g)).map(g => `The gem ${g} leaves the build.`);
  result.builds.push({ name, skill: a.skill?.name, damage: { before: a.skill?.n, after: b.skill?.n }, warnings: [...lost, ...b.warnings.filter(w => !a.warnings.includes(w))], changed });
}
before.close(); after.close();
const lines = [`# Engine ${current} → ${next}`, '', ...result.tests.map(t => `- ${t.passed ? 'Passou' : 'Falhou'}: ${t.name}`), ''];
for (const b of result.builds) {
  lines.push(`## ${b.name}`, '');
  if (b.error) { lines.push(`Did not open: ${b.error}`, ''); continue; }
  lines.push(`Damage (${b.skill ?? 'main skill'}): ${format(b.damage.before)} → ${format(b.damage.after)}`, '');
  if (b.warnings.length) lines.push(`Avisos novos: ${b.warnings.join(' / ')}`, '');
  lines.push(b.changed.length ? ['| Number | Before | After |', '|---|---|---|', ...b.changed.map(c => `| ${c.label} | ${format(c.before)} | ${format(c.after)} |`)].join('\n') : 'No other number changed.', '');
}
mkdirSync(app + 'runs', { recursive: true });
const report = `${app}runs/engine-${current}-to-${next}`;
writeFileSync(report + '.md', lines.join('\n'));
writeFileSync(report + '.json', JSON.stringify(result));
console.log(`Comparison: ${report}.md`);
console.log(`REPORT ${report}.json`);

// 5. Switch only on request and only when everything passed. The engine goes next to the app's own as "engine-next":
// the app swaps it in when it starts, because a running app holds the engine's files.
if (flag === '--use') {
  if (!result.allPassed) throw new Error('Not swapped: a test failed.');
  const staged = `${app}dist/OficinaDeBuilds/engine-next`;
  // robocopy answers 0 to 7 when it copied well.
  const copy = spawnSync('robocopy', [`${app}dist/${packageOf(next)}/engine`, staged, '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'], { encoding: 'utf8', windowsHide: true });
  if (copy.status === null || copy.status >= 8 || !existsSync(staged + '/version.txt')) throw new Error(`Could not copy the new engine:\n${copy.stdout}${copy.stderr}`);
  writeFileSync(app + 'engine-version.txt', next + '\n');
  console.log(`Done: engine ${next} enters when the app is opened again.`);
}
