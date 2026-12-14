'use strict';
// Português para o que o motor escreve em inglês. O que faltar aqui aparece em inglês, sem sumir.
const LABELS = {
  'Average Hit': 'Dano médio por acerto', 'Average Damage': 'Dano médio', 'Hit DPS': 'DPS dos acertos', 'Combined DPS': 'DPS somado', 'Skill DPS': 'DPS da skill',
  'Full Dot DPS': 'Full DPS só do dano ao longo do tempo', 'Total DoT DPS': 'DPS total ao longo do tempo', 'DoT DPS': 'DPS ao longo do tempo',
  'Effective Trigger Rate': 'Disparos por segundo', 'Cast Rate': 'Conjurações por segundo', 'Attack Rate': 'Ataques por segundo', 'Attack/Cast Rate': 'Usos por segundo', 'Hit Rate': 'Acertos por segundo',
  'Cast Time': 'Tempo de conjuração', 'Crit Chance': 'Chance de crítico', 'Effective Crit Chance': 'Chance de crítico efetiva', 'Crit Multiplier': 'Multiplicador de crítico',
  'Hit Chance': 'Chance de acertar', 'Ignite DPS': 'DPS de Ignite', 'Bleed DPS': 'DPS de Bleed', 'Poison DPS': 'DPS de Poison', 'Culling DPS': 'DPS de Culling',
  'Total DPS inc. Ignite': 'DPS total com Ignite', 'Total DPS inc. Bleed': 'DPS total com Bleed', 'Total DPS inc. Poison': 'DPS total com Poison', 'Total DPS inc. DoT': 'DPS total com dano ao longo do tempo',
  'Total Damage per Ignite': 'Dano total por Ignite', 'Total Damage per Bleed': 'Dano total por Bleed', 'Total Damage per Poison': 'Dano total por Poison',
  'AoE Radius': 'Raio da área', 'Projectile Count': 'Projéteis', 'Pierce Count': 'Perfurações', 'Skill Cooldown': 'Recarga da skill', 'Skill Duration': 'Duração da skill',
  'Mana Cost': 'Custo de mana', 'Mana Cost per second': 'Custo de mana por segundo', 'Life Cost': 'Custo de vida', 'Life Cost per second': 'Custo de vida por segundo',
  'Strength Required': 'Strength exigida', 'Dexterity Required': 'Dexterity exigida', 'Intelligence Required': 'Intelligence exigida',
  'Effective Hit Pool': 'Vida efetiva contra golpes (EHP)', 'Phys Max Hit': 'Maior golpe físico que aguenta',
  'Fire Max Hit': 'Maior golpe de fogo que aguenta', 'Cold Max Hit': 'Maior golpe de gelo que aguenta', 'Lightning Max Hit': 'Maior golpe de raio que aguenta', 'Chaos Max Hit': 'Maior golpe de caos que aguenta',
  'Total Spirit': 'Spirit total', 'Unreserved Spirit': 'Spirit livre', 'Total Life': 'Vida', 'Unreserved Life': 'Vida livre', '%Inc Life': 'Vida aumentada',
  'Life Regen': 'Regeneração de vida', 'Life Recovery': 'Recuperação de vida', 'Life Recoverable': 'Vida recuperável', 'Life Leech/On Hit Rate': 'Vida por leech e acerto',
  'Total Mana': 'Mana', 'Unreserved Mana': 'Mana livre', '%Inc Mana from Tree': 'Mana aumentada na árvore', 'Mana Regen': 'Regeneração de mana', 'Mana Recovery': 'Recuperação de mana', 'Mana Leech/On Hit Rate': 'Mana por leech e acerto',
  '%Inc ES from Tree': 'Energy Shield aumentado na árvore', 'Recoverable ES': 'Energy Shield recuperável', 'ES Regen': 'Regeneração de Energy Shield', 'ES Recovery': 'Recuperação de Energy Shield', 'ES Leech/On Hit Rate': 'Energy Shield por leech e acerto',
  'Evasion rating': 'Evasion', '%Inc Evasion from Tree': 'Evasion aumentada na árvore', 'Evade Chance': 'Chance de evadir', 'Melee Evade Chance': 'Chance de evadir corpo a corpo', 'Projectile Evade Chance': 'Chance de evadir projéteis',
  '%Inc Armour from Tree': 'Armour aumentada na árvore', 'Phys. Damage Reduction': 'Redução de dano físico', 'Block Chance': 'Chance de block', 'Deflect Chance': 'Chance de deflect',
  'Fire Resistance': 'Resistência a fogo', 'Cold Resistance': 'Resistência a gelo', 'Lightning Resistance': 'Resistência a raio', 'Chaos Resistance': 'Resistência a caos',
  'Fire Res. Over Max': 'Fogo acima do máximo', 'Cold Res. Over Max': 'Gelo acima do máximo', 'Lightning Res. Over Max': 'Raio acima do máximo', 'Chaos Res. Over Max': 'Caos acima do máximo',
  'Movement Speed Modifier': 'Velocidade de movimento', 'Presence Radius': 'Raio de Presence', 'Net Life Recovery': 'Saldo de vida por segundo', 'Net Mana Recovery': 'Saldo de mana por segundo', 'Net ES Recovery': 'Saldo de Energy Shield por segundo', 'Total Degen': 'Perda total por segundo',
};
const ENEMIES = { None: 'Inimigo comum', Boss: 'Chefe comum', Pinnacle: 'Chefe Pinnacle ou Guardian', Uber: 'Chefe Uber Pinnacle' };
const CONDITIONS = {
  DisableEHPGainOnBlock: 'EHP sem o ganho ao bloquear', multiplierNearbyEnemies: 'inimigos por perto', multiplierNearbyRareOrUniqueEnemies: 'raros ou únicos por perto',
  conditionCritRecently: 'você deu crítico há pouco', conditionBeenHitRecently: 'você tomou golpe há pouco',
  conditionEnemyBleeding: 'inimigo com Bleeding', conditionEnemyIgnited: 'inimigo com Ignite', conditionEnemyChilled: 'inimigo com Chill', conditionEnemyShocked: 'inimigo com Shock', conditionEnemyFrozen: 'inimigo com Freeze', conditionEnemyPoisoned: 'inimigo com Poison',
  conditionEnemyFireExposure: 'inimigo com Fire Exposure', conditionEnemyColdExposure: 'inimigo com Cold Exposure', conditionEnemyLightningExposure: 'inimigo com Lightning Exposure',
  conditionFullLife: 'você com vida cheia', conditionLowLife: 'você com pouca vida', conditionFullEnergyShield: 'você com Energy Shield cheio',
  usePowerCharges: 'Power Charges ativas', useFrenzyCharges: 'Frenzy Charges ativas', useEnduranceCharges: 'Endurance Charges ativas',
};
const SLOT_NAMES = {
  'Weapon 1': 'Arma', 'Weapon 2': 'Outra mão', 'Helmet': 'Elmo', 'Body Armour': 'Peitoral', 'Gloves': 'Luvas', 'Boots': 'Botas', 'Amulet': 'Amuleto',
  'Ring 1': 'Anel 1', 'Ring 2': 'Anel 2', 'Ring 3': 'Anel 3', 'Belt': 'Cinto',
};
const RESERVES = [['EnergyShield', 'Energy Shield'], ['Life', 'Vida'], ['Mana', 'Mana'], ['Spirit', 'Spirit'], ['SpiritUnreserved', 'Spirit livre']];
// nome, cor, proteção e maior golpe
const DAMAGE_TYPES = [
  ['Físico', 'fisico', 'PhysicalDamageReduction', 'PhysicalMaximumHitTaken'], ['Fogo', 'fogo', 'FireResist', 'FireMaximumHitTaken'], ['Gelo', 'gelo', 'ColdResist', 'ColdMaximumHitTaken'],
  ['Raio', 'raio', 'LightningResist', 'LightningMaximumHitTaken'], ['Caos', 'caos', 'ChaosResist', 'ChaosMaximumHitTaken'],
];
const BODY_SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Amulet', 'Ring 1', 'Ring 2', 'Gloves', 'Belt', 'Boots'];
const SHORTCUTS = [
  ['Dano de spell', 'spell damage'], ['Dano de ataque', 'attack damage'], ['Crítico', 'critical'], ['Velocidade de conjuração', 'cast speed'], ['Velocidade de ataque', 'attack speed'],
  ['Vida', 'maximum life'], ['Energy Shield', 'energy shield'], ['Mana', 'mana'], ['Resistências', 'resistance'], ['Armour', 'armour'], ['Evasion', 'evasion'],
];
const PASSIVE_TYPES = { Normal: 'Passiva pequena', Socket: 'Espaço de joia' };
const WARNING_RULES = [
  [/^You have (\d+) Weapon set (\d) passives? available$/, 'Passivas livres do conjunto de armas $2: $1.'],
  [/^You do not meet the (\w+) requirement of your total \w+ support gems\.$/, 'Falta $1 para usar todos os suportes da build.'],
  [/^Your unreserved Spirit is negative$/, 'A build reserva mais Spirit do que tem.'],
  [/^You have too many passive points allocated$/, 'Há mais passivas alocadas do que o nível permite.'],
  [/^You have too many ascendancy points allocated$/, 'Há mais pontos de ascendência alocados do que o permitido.'],
  [/^You have too many gems in your (.+) socket group$/, 'Há gems demais no grupo $1.'],
];
const translateInfo = t => t.replace(/^(.+)'s Trigger: (.+)$/, 'Disparada por $1 com $2');
const translateWarning = t => WARNING_RULES.reduce((r, [de, para]) => r.replace(de, para), t);
const slotName = t => SLOT_NAMES[t] ?? t.replace(/^Socket #(\d+)$/, 'Joia $1').replace(/^Flask (\d)$/, 'Frasco $1');
