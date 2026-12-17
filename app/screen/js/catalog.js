'use strict';
// Game reference data from poe2-toolkit. Build calculations always belong to PoB.
const Catalog = (() => {
  const pending = new Map();
  async function read(name) {
    if (!pending.has(name)) {
      pending.set(name, fetch(`catalog/${name}.json`).then(response => {
        if (!response.ok) throw new Error('Não consegui carregar o catálogo de itens e gemas.');
        return response.json();
      }).catch(error => { pending.delete(name); throw error; }));
    }
    return pending.get(name);
  }

  async function search(kind, text = '', { category, limit = 40 } = {}) {
    if (!['items', 'gems'].includes(kind)) throw new Error('Catálogo desconhecido.');
    const data = await read(kind);
    const query = text.trim().toLocaleLowerCase('en');
    const matches = Object.entries(data).filter(([id, entry]) => {
      const group = kind === 'items' ? entry.itemClass ?? entry.category : entry.kind;
      return (!category || category === group) &&
        `${id} ${entry.name ?? ''}`.toLocaleLowerCase('en').includes(query);
    });
    return { total: matches.length, entries: matches.slice(0, Math.max(1, Math.min(200, limit)))
      .map(([id, entry]) => ({ ...entry, id, name: entry.name ?? id })) };
  }

  async function gem(id) {
    const [gems, requirements, scaling] = await Promise.all([
      read('gems'), read('gem_requirements'), read('gem_scaling'),
    ]);
    return Object.hasOwn(gems, id) ? { ...gems[id], id,
      requirements: requirements[id] ?? null, scaling: scaling[id] ?? null } : null;
  }

  async function icon(reference) {
    if (!reference) return null;
    const icons = await read('icons');
    const key = (/\.dds$/i.test(reference) ? reference.replace(/\.dds$/i, '.png') : reference + '.png')
      .replaceAll('\\', '/').toLowerCase();
    return Object.hasOwn(icons, key) ? 'catalog/' + icons[key].split('/').map(encodeURIComponent).join('/') : null;
  }

  async function equipmentImage(item) {
    if (!item) return null;
    const items = await read('items');
    const parts = item.name?.split(/, (?=[^,]*$)/) ?? [];
    const unique = ['UNIQUE', 'RELIC'].includes(item.rarity);
    const names = unique ? [item.title, parts[0], item.name, item.baseName, parts[1]]
      : [item.baseName, parts[1], item.name];
    for (const name of names) {
      if (!name || !Object.hasOwn(items, name)) continue;
      const path = await icon(items[name].icon);
      if (path) return { path, source: name, baseImage: unique && items[name].rarity !== 'unique' };
    }
    return null;
  }

  // The final path component of the engine's "gameId" is the toolkit key. The engine's own id and the name are only fallbacks:
  // a support can carry another tier name here, and two different gems can share one name.
  async function buildGem(reference) {
    const gems = await read('gems');
    const key = [reference.gameId, reference.id].map(id => id?.split('/').pop()).find(id => id && Object.hasOwn(gems, id));
    const entry = (key && gems[key]) || Object.values(gems).find(g => g.name === reference.name);
    if (!entry) return null;
    return { ...entry, image: await icon(entry.icon), art: await icon(entry.itemArt) };
  }

  return {
    manifest: () => read('manifest'), search,
    item: async name => { const items = await read('items'); return Object.hasOwn(items, name) ? items[name] : null; },
    gem, icon, equipmentImage, buildGem,
    // Artwork of a rune (or soul core) by its name, null when the catalogue does not have it
    runeImage: async name => { const items = await read('items'); return Object.hasOwn(items, name) ? icon(items[name].icon) : null; },
  };
})();
