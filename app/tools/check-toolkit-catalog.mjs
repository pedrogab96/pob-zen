import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const screen = new URL('../screen/', import.meta.url);
const json = async name => JSON.parse(await readFile(new URL(`catalog/${name}.json`, screen), 'utf8'));
const [manifest, items, gems, icons] = await Promise.all(['manifest', 'items', 'gems', 'icons'].map(json));
assert.equal(Object.keys(items).length, manifest.items);
assert.equal(Object.keys(gems).length, manifest.gems);
for (const path of Object.values(icons)) {
  assert(!path.includes('..'));
  const bytes = await readFile(new URL(`catalog/${path}`, screen));
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', path);
}
const code = await readFile(new URL('js/catalog.js', screen), 'utf8');
const catalog = runInNewContext(code + '\nCatalog;', {
  fetch: async path => {
    try { const data = JSON.parse(await readFile(new URL(path, screen), 'utf8'));
      return { ok: true, json: async () => data };
    } catch { return { ok: false }; }
  },
});
assert.equal((await catalog.manifest()).patch, manifest.patch);
const iceNova = await catalog.gem('SkillGemIceNova');
assert.equal(iceNova.name, 'Ice Nova');
assert(iceNova.requirements && iceNova.scaling);
assert((await catalog.search('gems', 'Ice Nova')).entries.some(g => g.id === 'SkillGemIceNova'));
assert.equal(await catalog.gem('missing-gem'), null);
assert.equal(await catalog.item('__proto__'), null);
assert.equal(await catalog.icon('missing-icon.dds'), null);
const itemName = Object.keys(items)[0];
assert(await catalog.item(itemName));
assert((await catalog.search('items', itemName)).total > 0);
const rareImage = await catalog.equipmentImage({ name: 'Example Rare, Vaal Cuirass', baseName: 'Vaal Cuirass', rarity: 'RARE' });
assert(rareImage?.path && rareImage.source === 'Vaal Cuirass');
const uniqueImage = await catalog.equipmentImage({ name: 'Snakepit, Pearl Ring', baseName: 'Pearl Ring', title: 'Snakepit', rarity: 'UNIQUE' });
assert(uniqueImage?.path && uniqueImage.source === 'Snakepit' && !uniqueImage.baseImage);
assert.equal(await catalog.equipmentImage(null), null);
assert.equal(await catalog.equipmentImage({ name: 'missing-item', rarity: 'RARE' }), null);
const icon = await catalog.icon(iceNova.icon ?? iceNova.itemArt);
assert(icon);
await access(fileURLToPath(new URL(icon, screen)));
const missing = Object.entries(items).filter(([, item]) => item.icon &&
  !Object.hasOwn(icons, item.icon.replace(/\.dds$/i, '.png').toLowerCase())).map(([name]) => name);
console.log(JSON.stringify({ patch: manifest.patch, items: manifest.items, gems: manifest.gems,
  localImages: Object.keys(icons).length, missingItemImages: missing,
  checks: 'Counts, PNG files, search, item and gem lookup, level data, image lookup and absent entries passed.' }, null, 2));
