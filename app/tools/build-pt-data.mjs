// Builds screen/catalog/pt.json (Portuguese item text -> English) from the data of Exiled Exchange 2 (MIT).
// Usage: node tools/build-pt-data.mjs <Exiled-Exchange-2 folder>
import fs from 'node:fs';

const source = process.argv[2];
if (!source) throw new Error('Give the Exiled Exchange 2 folder.');
const read = name => fs.readFileSync(`${source}/renderer/public/data/pt/${name}.ndjson`, 'utf8').split('\n').filter(Boolean).map(JSON.parse);

const names = { ITEM: {}, UNIQUE: {}, GEM: {} };
for (const i of read('items')) if (names[i.namespace] && i.name) names[i.namespace][i.name] ??= i.refName;

// Portuguese wording -> [English line, negate, value]. When two English lines share a wording, the shortest is the plain one
// (the longer ones are variants such as "... in Map").
const stats = new Map();
for (const stat of read('stats').flatMap(e => e.stats ?? [e])) for (const m of stat.matchers ?? []) {
  const key = m.string.trim(), old = stats.get(key);
  if (!old || stat.ref.length < old[0].length) stats.set(key, [stat.ref, m.negate ? 1 : 0, m.value ?? null]);
}
const out = { items: names.ITEM, uniques: names.UNIQUE, gems: names.GEM, stats: [...stats].map(([pt, v]) => [pt, ...v]) };
fs.writeFileSync(new URL('../screen/catalog/pt.json', import.meta.url), JSON.stringify(out));
console.log(`bases ${Object.keys(out.items).length}, uniques ${Object.keys(out.uniques).length}, gems ${Object.keys(out.gems).length}, phrases ${out.stats.length}`);
