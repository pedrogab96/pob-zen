// Search of an item on the game's trade site. The window builds the link; the page opens inside the app, in the Trade tab.
import { host } from '../bridge/host';
import type { Item } from '../bridge/types';
import { itemClass } from '../common/catalog';
import { startTradeEffects } from './effects';

// The item class of the catalogue -> the category of the trade site, for a search that takes any base of the same kind
const CATEGORY: Record<string, string> = { Claw: 'weapon.claw', Dagger: 'weapon.dagger', 'One Hand Sword': 'weapon.onesword', 'One Hand Axe': 'weapon.oneaxe', 'One Hand Mace': 'weapon.onemace', Spear: 'weapon.spear', Flail: 'weapon.flail', 'Two Hand Sword': 'weapon.twosword', 'Two Hand Axe': 'weapon.twoaxe', 'Two Hand Mace': 'weapon.twomace', Warstaff: 'weapon.warstaff', Talisman: 'weapon.talisman', Bow: 'weapon.bow', Crossbow: 'weapon.crossbow', Wand: 'weapon.wand', Sceptre: 'weapon.sceptre', Staff: 'weapon.staff', Helmet: 'armour.helmet', 'Body Armour': 'armour.chest', Gloves: 'armour.gloves', Boots: 'armour.boots', Quiver: 'armour.quiver', TowerShield: 'armour.towershield', Targe: 'armour.targe', CrestShield: 'armour.crestshield', Focus: 'armour.focus', Buckler: 'armour.buckler', Amulet: 'accessory.amulet', Belt: 'accessory.belt', Ring: 'accessory.ring', Jewel: 'jewel', LifeFlask: 'flask.life', ManaFlask: 'flask.mana', UtilityFlask: 'flask.charm' };
const valueOf = (text: string) => { const m = /-?\d+(?:\.\d+)?/.exec(text.replace(/\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/g, '')); return m ? Number(m[0]) : undefined; };
let serial = 0, answer: ((m: { link?: string; missing?: string[]; error?: string }) => void) | null = null, key = '';

export function start() {
  startTradeEffects();
  host.on('tradeResult', m => { if (m.key === key) { answer?.(m); answer = null; } });
}
// Same starting options as the price window of the current version: every affix with the item's value as the minimum.
export async function tradeLink(item: Item): Promise<{ link: string; missing: string[] }> {
  const category = item.rarity === 'UNIQUE' ? null : CATEGORY[await itemClass(item.baseName).catch(() => undefined) ?? ''] ?? null;
  key = `react|${++serial}`;
  answer?.({ error: '' });
  const done = new Promise<{ link?: string; missing?: string[]; error?: string }>(resolve => { answer = resolve; });
  host.send('tradeSearch', {
    key, name: item.name.replace(', ' + item.baseName, ''), baseName: item.baseName, rarity: item.rarity, status: 'available', useBase: !category, category,
    rarityOption: item.rarity.toLowerCase(), listedOption: 'any', currencyOption: 'any', linkOnly: true,
    filters: item.lines.filter(l => !l.rune).map(l => ({ text: l.text, min: valueOf(l.text) })),
  });
  const m = await done;
  if (!m.link) throw new Error(m.error ?? 'O site de trade não respondeu.');
  return { link: m.link, missing: m.missing ?? [] };
}
