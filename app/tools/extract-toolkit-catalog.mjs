// Extract once during development; the installed app reads only local files.
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { resolve, dirname, join, relative, isAbsolute } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const toolkit = resolve(process.argv[2] ?? join(app, '../../../Shared/poe2-app/poe2-toolkit'));
const output = resolve(process.argv[3] ?? join(app, 'screen/catalog'));
const load = name => import(pathToFileURL(join(toolkit, `packages/poe2-${name}/dist/index.js`)));
const { createCdnSource } = await load('ggpk');
const { buildItems, buildItemIcons } = await load('item-extractor');
const { buildGems, buildGemIcons } = await load('gem-extractor');
const config = JSON.parse(await readFile(join(toolkit, '.ggpk-extract/config.json'), 'utf8'));
const source = await createCdnSource({
  patch: config.patch,
  tablesDir: join(toolkit, '.ggpk-extract/tables/English'),
  cacheDir: join(toolkit, '.ggpk-extract/.cache'),
});
await mkdir(output, { recursive: true });
const save = async (name, data) => {
  const target = join(output, name);
  await writeFile(target + '.tmp', JSON.stringify(data));
  await rename(target + '.tmp', target);
};
console.log(`Reading toolkit tables for patch ${config.patch}`);
const items = await buildItems(source);
const gems = await buildGems(source);
if (!Object.keys(items).length || !Object.keys(gems.gems).length) throw new Error('Empty catalog');
await save('items.json', items);
await save('gems.json', gems.gems);
await save('gem_requirements.json', gems.requirements);
await save('gem_scaling.json', gems.scaling);
await save('gem_tooltip_art.json', gems.tooltipArt);
console.log(`Data: ${Object.keys(items).length} items, ${Object.keys(gems.gems).length} gems`);
const reports = {};
const paths = {};
for (const [kind, build, data] of [['items', buildItemIcons, items], ['gems', buildGemIcons, gems]]) {
  console.log(`Decoding ${kind} images`);
  const bundle = await build(source, data);
  for (const [name, bytes] of Object.entries(bundle.icons)) {
    const target = resolve(output, 'icons', name);
    const local = relative(resolve(output, 'icons'), target);
    if (local.startsWith('..') || isAbsolute(local)) throw new Error('Invalid icon path');
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
    paths[name.toLowerCase()] = `icons/${name.replaceAll('\\', '/')}`;
  }
  reports[kind] = bundle.report;
  console.log(`${kind}: ${JSON.stringify(bundle.report)}`);
}
await save('icons.json', paths);
await save('manifest.json', {
  source: 'poe2-toolkit', patch: config.patch, extractedAt: new Date().toISOString(),
  items: Object.keys(items).length, gems: Object.keys(gems.gems).length, icons: reports,
  packages: Object.fromEntries(await Promise.all(['item-extractor', 'gem-extractor'].map(async name =>
    [name, JSON.parse(await readFile(join(toolkit, `packages/poe2-${name}/package.json`), 'utf8')).version]))),
});
console.log(`Catalog ready: ${output}`);
