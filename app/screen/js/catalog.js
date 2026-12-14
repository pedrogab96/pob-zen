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

  return {
    manifest: () => read('manifest'), search,
    item: async name => { const items = await read('items'); return Object.hasOwn(items, name) ? items[name] : null; },
    gem, icon,
  };
})();
