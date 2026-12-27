// What the engine (bridge/bridge.lua) answers. The screen only shows these values: it never calculates a build number itself.
export type Rarity = 'NORMAL' | 'MAGIC' | 'RARE' | 'UNIQUE' | 'RELIC';

export interface NumberRow {
  id: string; label: string; skill?: string | null; group?: string; decimals: number; suffix?: string | null;
  n?: number; text: string; lowerIsBetter?: boolean;
}
export interface ItemName { id: number; name: string; baseName: string; title?: string | null; rarity: Rarity }
// Affix the engine recognised from the numbers of the line. "unsure": more than one could have given it.
export interface LineAffix { unsure?: boolean; id?: string; type?: 'Prefix' | 'Suffix'; name?: string; tier?: number; tiers?: number; level?: number; span?: string }
export interface ItemLine { text: string; outside?: boolean; rune?: boolean; kind?: string; affix?: LineAffix }
export interface Socket { name: string; lines: string[]; unknown?: boolean }
export interface Item extends ItemName {
  lines: ItemLine[]; energyShield?: string | number | null; sockets: Socket[]; text: string;
  // Added for the new screen; absent when the engine does not know it.
  itemLevel?: number | null; quality?: number | null; requires?: { level?: number; str?: number; dex?: number; int?: number } | null; corrupted?: boolean;
  // Weapon figures of the Items tab (DPS and the like); absent for what is not a weapon.
  weapon?: { dps?: number | null; physical?: number | null; elemental?: number | null; chaos?: number | null; crit?: number | null; rate?: number | null; ranges?: { type: string; min: number; max: number }[] } | null;
  // Armour, evasion and block chance written on armour; absent for what is not armour.
  defences?: { armour?: number | null; evasion?: number | null; block?: number | null } | null;
}
export interface Slot { slot: string; label: string; weaponSet?: number | null; jewel?: boolean; options: ItemName[]; item?: Item | null }

export interface Damage { name?: string; n?: number; decimals: number; text: string; average?: boolean; minion?: string | boolean | null; disabled?: string | null }
export interface Skill extends Damage { name: string; level: number; supports: string[]; info?: string | null; info2?: string | null; raw?: string }
export interface Enemy {
  type: string; typeId: string; level: number; fire: number; cold: number; lightning: number; chaos: number;
  armour: number; evasion: number; quests?: number; conditions: { var: string; label: string; value: boolean | number | string }[];
}
export interface GemNeeds { level?: number; strength?: number; dexterity?: number; intelligence?: number }
export interface Gem {
  index: number; id: string; gameId?: string | null; name: string; level: number; quality: number; enabled: boolean; support: boolean;
  readOnly?: boolean; error?: string | null; unsupported?: boolean | null; requirements?: GemNeeds | null; // readOnly: granted by an item or a passive
}
export interface SkillGroup { index: number; label?: string | null; title?: string | null; actives?: string[]; activeIndex?: number; source?: string | null; slot?: string | null; enabled: boolean; main?: boolean | null; gems: Gem[] }
export interface GemRequirements { ignored?: boolean; attributes: { name: string; required: number; met: boolean; sources: string[] }[] }
// fits: the engine's answer to "does this support work with a skill of this group?". Absent when the group has no calculated skill.
export interface GemOption { id: string; gameId?: string | null; name: string; support: boolean; level: number; fits?: boolean | null; unsupported?: boolean; requirements?: GemNeeds | null }
export interface SkillDamage { name: string; skillPart?: string | null; count?: number; source?: string | null; n?: number; text: string }
export interface GemPreview extends Comparison { skills: SkillDamage[] }
export interface BuildState {
  name: string; xml: string; importHash?: string | null; level: number; class: string; ascendancy?: string | null;
  weaponSets: number; points?: [number, number][]; attributes?: Record<string, number>; weaponSet: number; calcWeaponSet?: number | null; treeVersion: number; latestTreeVersion: number;
  skill?: Skill | null; enemy: Enemy; numbers: NumberRow[]; warnings: string[]; items: Slot[];
  skillGroups: SkillGroup[]; gemRequirements?: GemRequirements | null; gemSelection?: { group: number; gem: number } | null;
  outside: { origin: string; line: string }[]; lostPassives: string[]; lostGems: string[];
}
export interface Comparison { before: NumberRow[]; after: NumberRow[]; damage: { before: Damage; after: Damage } | null; minion?: boolean | null }
export interface SwapPreview extends Comparison { slot: string; item?: Item | null; leaves: { slot: string; name: string }[] }
export interface PreviewSlot { slot: string; label: string; weaponSet?: number | null; item?: string | null; keep?: boolean }
export interface PastePreview extends Partial<Comparison> { raisable?: boolean; item: Item; slots: PreviewSlot[]; slot?: string | null; skillName?: string }
export interface EditLine {
  text: string; outside?: boolean; kind?: string; affix?: LineAffix; remove?: number | null;
  range?: { n: number; value: number; span?: string | null } | null; values?: { group: number; i: number } | null;
}
export interface EditMod { id: string; type: string; name: string; text: string; level: number; group: string }
export interface EditReply extends Comparison {
  text: string; item: Item; lines: EditLine[]; quality?: number | null; sockets?: number | null; runes: string[];
  runeOptions: { name: string; label: string }[]; mods?: EditMod[];
}
export type EditOp = { quality: number } | { sockets: number } | { rune: { i: number; name: string } } | { range: { n: number; value: number } }
  | { values: { group: number; i: number; list: (number | string)[] } } | { add: string; max?: boolean; at?: number } | { remove: number } | { itemLevel: number } | { line: string; at?: number };

// The passive tree. Light answers (`light`) only carry the passives that changed since the stamp the screen already has.
export interface TreeNode {
  id: number; name?: string; type: string; icon?: string | null; x: number; y: number; allocated?: boolean; ascendancy?: string | null;
  weaponSet?: number | null; cost?: number | null; hidden?: boolean; attribute?: string | null; [more: string]: unknown;
}
export interface TreeReply { nodes: TreeNode[]; stamp: number; version: number; total?: number; light?: boolean; links?: unknown; backgrounds?: unknown; bounds?: unknown; roots?: unknown; ascend?: unknown; [more: string]: unknown }
export interface PassiveInfo {
  id: number; name: string; type: string; ascendancy?: string | null; allocated: boolean; cost: number | null; lines: string[]; tones: (string | false)[];
  path: string[]; pathIds: number[]; dependIds: number[]; refused?: string | null; attributes?: string[] | null; attribute?: string | null;
}
export interface PassiveHit { id: number; name: string; type: string; ascendancy?: string | null; allocated: boolean; cost: number; lines: { text: string; outside?: boolean }[]; path: string[]; needsAttribute: boolean; converted: number }
export interface Commands {
  tree: { in: { mode?: number; have?: number }; out: TreeReply };
  tree_search: { in: { text: string }; out: { ids: number[]; total: number } };
  passive_info: { in: { id: number; mode?: number }; out: PassiveInfo };
  passive_preview: { in: { id: number; mode?: number }; out: Comparison };
  passive_search: { in: { text: string }; out: { list: PassiveHit[]; total: number } };
  passive_allocate: { in: { id: number; mode?: number; attribute?: string }; out: BuildState };
  passive_remove: { in: { id: number; mode?: number }; out: BuildState };
  passive_attribute: { in: { id: number; attribute: string }; out: BuildState };
  open: { in: { xml: string; name: string; auto?: boolean }; out: BuildState };
  main_skill: { in: { group: number; skill?: number }; out: BuildState };
  item_swap: { in: { slot: string; id: number }; out: BuildState };
  item_swap_preview: { in: { slot: string; id: number }; out: SwapPreview };
  item_text: { in: { slot: string; text: string }; out: BuildState };
  item_edit: { in: { slot: string; text: string; ops?: EditOp[] }; out: EditReply };
  item_preview: { in: { text: string; slot?: string | null; prefer?: string | null; keep?: boolean; quality20?: boolean; group?: number }; out: PastePreview };
  main_candidates: { in: Record<string, never>; out: { main: number; skills: { group: number; label?: string; name: string; level?: number; n: number; text: string }[] } };
  item_look: { in: { text: string }; out: PastePreview };
  item_paste: { in: { text: string; slot: string; keep?: boolean; quality20?: boolean }; out: BuildState };
  item_bases: { in: { slot: string }; out: { bases: { name: string; label: string; id: string; type: string; level: number }[] } };
  item_new: { in: { slot: string; id: string; rarity: string }; out: { text: string } };
  item_store: { in: { text: string }; out: BuildState };
  weapon_set: { in: { set: number }; out: BuildState };
  skill_damage: { in: Record<string, never>; out: { skills: SkillDamage[] } };
  sources: { in: { name: string; skillPart?: string; dps: number }; out: { list: { kind: 'item' | 'gem' | 'buff' | 'passive'; name: string; detail?: string; gain: number; needed?: boolean; near?: boolean; full?: string; title?: string; base?: string; rarity?: string; icon?: string; type?: string; lines?: { text: string; outside?: boolean | null }[] }[] } };
  gem_options: { in: { group: number }; out: { list: GemOption[]; checked: boolean } }; // group 0 = a new skill
  gem_preview: { in: { group: number; gem?: number; ids: string[] }; out: GemPreview };
  gem_add: { in: { group: number; ids: string[] }; out: BuildState };
  gem_update: { in: { group: number; gem: number; level?: number; quality?: number; enabled?: boolean }; out: BuildState };
  gem_replace: { in: { group: number; gem: number; id: string }; out: BuildState };
  gem_remove: { in: { group: number; gem: number }; out: BuildState };
  character_import: { in: { character: unknown; name: string; who?: unknown }; out: BuildState };
  mobalytics_import: { in: { name: string; class: string | null; ascendancy: string | null; variant: unknown }; out: BuildState & { missing: string[] } };
}
export type Command = keyof Commands;

// A guide of mobalytics.gg as the window reads it. data is the variant as the site has it; the engine is who reads it.
export interface GuideBuild { url: string; name: string; class: string | null; ascendancy: string | null; code: string | null; variants: { id: string; title: string; data: unknown }[] }
// Messages the window (MessageRouter.cs) sends to the page.
export interface HostEvents {
  engine: { data: { n?: number; ok?: unknown; error?: string } };
  engineCrashed: object;
  file: { path?: string | null; name: string; xml: string; compare?: boolean };
  saved: { path: string; name?: string | null; xml: string };
  error: { text: string };
  poeSession: { signedIn: boolean };
  poeCharacters: { characters: { name: string; level: number; class: string; league?: string | null }[]; at?: number | null };
  poeCharacter: { name: string; character: unknown; at?: number | null; fromFile?: boolean };
  poeUpdated: { who: unknown; character: unknown };
  poeError: { text: string };
  poeSignedOut: object;
  mobalyticsBuild: GuideBuild; mobalyticsError: { text: string };
  tradeResult: TradeAnswer;
  tradeItem: { item: Item; effect: string[] }; gameItem: { text: string; store: boolean };
  tradeAddress: { url: string };
  tradeItemText: { text: string }; // the "copy to the app" button of the trade site
  tradeListings: { items: { id: string; text: string }[] }; // the listings the trade site loaded, as item text
  tradeZoom: { percent: number };
  shortcuts: { items: Shortcut[]; id?: string | null; error?: string | null }; // id: the action a change or a refusal is about
  updateAvailable: { version: string; current: string; notes: string[] }; updateProgress: { percent: number; step: 'download' | 'unpack' }; updateError: { text: string }; updateReady: object;
}
// The line written on a listing of the trade site: what it would change in the open build.
// damage / ehp / gain are the percent changes (gain = both added), for the page to sort its rows; missing when the item could not be compared.
export type ShortcutId = 'look' | 'store' | 'screen';
export interface Shortcut { id: ShortcutId; label: string; isDefault: boolean; busy: boolean }
export interface TradeEffect { id: string; text: string; hint?: string; damage?: number | null; ehp?: number | null; gain?: number; tone: 'better' | 'worse' | 'mixed' | 'same' | 'info' }
export interface TradeListing { amount: number; currency: string; ilvl?: number | null; account?: string | null; character?: string | null; indexed: string }
export interface TradeAnswer { key: string; link?: string; missing?: string[]; error?: string; listings: TradeListing[]; total: number; league?: string }
export interface HostMessages {
  updateInstall: object; updateApply: object;
  overlay: { title: string; lines: string[] }; tradeOverlay: { item: Item; lines: string[] };
  overlayReady: object; overlayClose: object; overlayDrag: object;
  screenReady: object; engine: { data: object }; restartEngine: object; pending: { value: boolean };
  open: { compare?: boolean }; rememberBuild: { name: string; xml: string }; save: { name: string; xml: string; path: string; ask: boolean };
  poeSession: object; poeCharacters: { askAgain?: boolean }; poeCharacter: { name: string }; poeUpdate: { hash: string }; poeSignOut: object;
  mobalyticsFetch: { url: string };
  tradeEffects: { items: TradeEffect[] }; tradeRefresh: object;
  shortcutsGet: object; shortcutSet: { id: ShortcutId; ctrl: boolean; alt: boolean; shift: boolean; key: number }; shortcutsReset: object;
  tradeSearch: object; tradeBounds: { visible: boolean; x: number; y: number; w: number; h: number; url: string | null }; tradeNav: { action?: string; url?: string };
}
