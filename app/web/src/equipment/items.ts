import type { BuildState, Item, ItemName, Rarity, Slot } from '../bridge/types';
import { equipmentImage } from '../common/catalog';
import type { Names, Said } from '../common/names';
import { slotName } from '../common/texts';

export const RARITY: Record<Rarity, string> = { NORMAL: 'Normal', MAGIC: 'Mágico', RARE: 'Raro', UNIQUE: 'Único', RELIC: 'Relíquia' };
export const rarityClass = (r: Rarity) => (r === 'RELIC' ? 'unique' : r.toLowerCase());
export const isUnique = (i: { rarity: Rarity }) => i.rarity === 'UNIQUE' || i.rarity === 'RELIC';

// Place of each body slot in the inventory drawing. The weapon of sets II and III uses the same place.
export const AREAS: Record<string, string> = {
  'Weapon 1': 'w1', 'Weapon 2': 'w2', Helmet: 'helm', 'Body Armour': 'body', Amulet: 'amu', 'Ring 1': 'r1', 'Ring 2': 'r2', Gloves: 'glv', Belt: 'belt', Boots: 'boots',
};
export const plain = (slot: string) => slot.replace(/ (Swap|Set 3)$/, '');
export const placeName = (s: { slot: string; label: string }) => slotName(plain(s.label));
export const findSlot = (b: BuildState, slot: string | null) => b.items.find(s => s.slot === slot);

// Title and base shown for an item. A rare name is invented by the game, so it has no translation.
export function titles(item: Omit<ItemName, 'id'>, names: Names): { title: Said; base: Said | null } {
  const base = names.base(item.baseName);
  if (isUnique(item)) return { title: names.unique(item.title || item.name.split(', ')[0]!), base };
  if (item.rarity === 'RARE') return { title: { text: item.title || item.name.split(', ')[0]!, en: false }, base };
  return item.rarity === 'MAGIC' ? { title: { text: item.name, en: true }, base } : { title: base, base: null };
}
export const artKey = (i: Omit<ItemName, 'id'>) => JSON.stringify([i.rarity, i.title, i.name, i.baseName]);
export async function artOf(key: string) {
  const [rarity, title, name, baseName] = JSON.parse(key) as [Rarity, string, string, string];
  return (await equipmentImage({ rarity, title, name, baseName }))?.path ?? null;
}
export const requirements = (i: Item) => {
  const r = i.requires ?? {};
  return [r.level && `nível ${r.level}`, r.str && `${r.str} de Força`, r.dex && `${r.dex} de Destreza`, r.int && `${r.int} de Inteligência`].filter(Boolean).join(', ');
};
export const runesOf = (i?: Item | null) => (Array.isArray(i?.sockets) ? i.sockets : []);
export const bodySlots = (b: BuildState): Slot[] => b.items.filter(s => AREAS[plain(s.slot)]);
