// Splits the 27 MB table of gem effects into one small file per gem, with only what the screen shows. The screen loads one when it is needed.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const at = path => new URL(path, import.meta.url);
const all = JSON.parse(readFileSync(at('../../screen/catalog/gem_scaling.json'), 'utf8')), out = at('../public/gemas/');
const lines = list => (list ?? []).flatMap(s => s.text.split('\n'));
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
for (const [key, gem] of Object.entries(all)) {
  if (!/^[\w-]+$/.test(key)) throw new Error('nome de gema inesperado: ' + key);
  const levels = {};
  for (const l of gem.levels ?? []) {
    levels[l.level] = { lines: lines(l.stats), sets: (l.additionalStatSets ?? []).map(s => [s.label, lines(s.stats)]).filter(s => s[1].length),
      cost: l.costs?.map(c => c.text).join(', ') || undefined, time: l.castTime || undefined, spirit: l.reservation || undefined, quality: (l.qualityRange ?? []).flatMap(t => t.split('\n')) };
  }
  writeFileSync(new URL(key + '.json', out), JSON.stringify(levels));
}
