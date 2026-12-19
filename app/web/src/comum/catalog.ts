// Game reference data (names and artwork). Build calculations always belong to the engine.
import type { ItemName } from '../bridge/types';

const pending = new Map<string, Promise<unknown>>();
export function readCatalog<T>(name: string): Promise<T> {
  let reading = pending.get(name);
  if (!reading) {
    reading = fetch(`/catalog/${name}.json`).then(response => {
      if (!response.ok) throw new Error('Não consegui carregar o catálogo de itens e gemas.');
      return response.json() as Promise<unknown>;
    }).catch((error: unknown) => { pending.delete(name); throw error; });
    pending.set(name, reading);
  }
  return reading as Promise<T>;
}

interface Entry { icon?: string; rarity?: string; itemClass?: string }
type Items = Record<string, Entry>;
const own = <T,>(map: Record<string, T>, key: string | undefined | null): T | undefined => (key && Object.hasOwn(map, key) ? map[key] : undefined);

function iconIn(icons: Record<string, string>, reference?: string): string | null {
  if (!reference) return null;
  const key = (/\.dds$/i.test(reference) ? reference.replace(/\.dds$/i, '.png') : reference + '.png').replaceAll('\\', '/').toLowerCase();
  const file = own(icons, key);
  return file ? '/catalog/' + file.split('/').map(encodeURIComponent).join('/') : null;
}
const icon = async (reference?: string) => (reference ? iconIn(await readCatalog<Record<string, string>>('icons'), reference) : null);

export const itemClass = async (baseName: string) => own(await readCatalog<Items>('items'), baseName)?.itemClass;

export interface ItemImage { path: string; baseImage: boolean }
export async function equipmentImage(item: Omit<ItemName, 'id'>): Promise<ItemImage | null> {
  const items = await readCatalog<Items>('items');
  const parts = item.name?.split(/, (?=[^,]*$)/) ?? [];
  const unique = item.rarity === 'UNIQUE' || item.rarity === 'RELIC';
  const names = unique ? [item.title, parts[0], item.name, item.baseName, parts[1]] : [item.baseName, parts[1], item.name];
  for (const name of names) {
    const entry = own(items, name);
    const path = entry && await icon(entry.icon);
    // An unique without its own art shows the art of its base, and says so.
    if (path) return { path, baseImage: unique && entry.rarity !== 'unique' };
  }
  return null;
}
export async function runeImage(name: string): Promise<string | null> {
  return icon(own(await readCatalog<Items>('items'), name)?.icon);
}

export type GemKind = 'support' | 'active' | 'spirit';
export interface GemRef { id?: string | null; gameId?: string | null; name: string; support?: boolean }
export interface GemInfo { key: string | null; kind: GemKind; tags: string[]; description?: string; icon: string | null; art: string | null }
interface GemEntry extends Entry { name?: string; kind?: string; tags?: string[]; description?: string; itemArt?: string }
export type GemBook = (gem: GemRef) => GemInfo;
// Looks a gem up as the engine names it: last part of its game id, then its engine id, then its name.
export async function readGems(): Promise<GemBook> {
  const [gems, icons] = await Promise.all([readCatalog<Record<string, GemEntry>>('gems'), readCatalog<Record<string, string>>('icons')]);
  const byName = new Map<string, string>(), known = new Map<string, GemInfo>();
  for (const [key, g] of Object.entries(gems)) if (g.name && !byName.has(g.name)) byName.set(g.name, key);
  return gem => {
    const memo = `${gem.gameId}|${gem.id}|${gem.name}|${!!gem.support}`, had = known.get(memo);
    if (had) return had;
    const key = [gem.gameId, gem.id].map(id => id?.split('/').pop()).find(id => id && Object.hasOwn(gems, id)) ?? byName.get(gem.name) ?? null, g = key ? gems[key] : undefined;
    const small = iconIn(icons, g?.icon) ?? iconIn(icons, g?.itemArt), large = /BlankGem/i.test(g?.itemArt ?? '') ? null : iconIn(icons, g?.itemArt);
    const info: GemInfo = { key, kind: gem.support ?? g?.kind === 'support' ? 'support' : g?.kind === 'spirit' ? 'spirit' : 'active', tags: g?.tags ?? [], description: g?.description || undefined, icon: small, art: large ?? small };
    known.set(memo, info);
    return info;
  };
}
export const gemImage = async (name: string): Promise<string | null> => (await readGems())({ name }).icon;
