// Item text copied from the game in Portuguese -> the English text the engine reads. It only translates words; numbers stay as they are.
// A line it does not know is returned in "unknown", so the screen can say the comparison is incomplete.
// Same rules as screen/js/item-pt.js; tests compare both.
import { readCatalog } from './catalog';

export interface PtData {
  items: Record<string, string>; uniques: Record<string, string>; gems: Record<string, string>;
  stats: [pt: string, en: string, negate?: boolean | number | null, value?: number | string | null][];
}
export interface English { text: string; unknown: string[] }
interface Pattern { en: string; negate: unknown; value: unknown; weight: number; rx: RegExp }

const RARITY: Record<string, string> = { Normal: 'NORMAL', Mágico: 'MAGIC', Raro: 'RARE', Único: 'UNIQUE' };
const STATUS: Record<string, string> = { Corrompido: 'Corrupted', 'Corrompido Duas Vezes': 'Twice Corrupted', Espelhado: 'Mirrored', Santificado: 'Sanctified' };
// Lines that describe the item but that the engine works out again from the base and the modifiers.
const PROPERTY = /^(Classe do Item|Dano (Físico|Elemental|Elétrico|de Frio|de Fogo|de Caos)|Chance de Golpe Crítico|Ataques por Segundo|Tempo de Recarga|Armadura|Evasão|Escudo de Energia|Salvaguarda Rúnica|Chance de Bloqueio|Espírito|Requer|Nota|Espaços de Patuás|Tamanho da Pilha): |^(Não Modificável|Item Rompido|Requisitos:?)$/;

// A copy can mix languages (Portuguese headers, English body). A line already in English goes to the engine as it is.
const EN_PROPERTY = /^(Item Class|(Physical|Elemental|Fire|Cold|Lightning|Chaos) Damage|Critical Hit Chance|Attacks per Second|Reload Time|Armour|Evasion Rating|Energy Shield|Runic Ward|Block chance|Spirit|Requires|Note|Charm Slots|Stack Size): |^(Unmodifiable|Fractured Item|Requirements:?)$/;
const ENGLISH_WORD = /\b(to|of|increased|reduced|more|less|adds|gain|gains|grants|breaks|per|on|with|damage|rating|level|chance|rage|bonded|you|your|enemies|recover|skills?)\b/i;
const PORTUGUESE_LETTER = /[ãõçáéíóúâêô]/i;
const looksEnglish = (line: string) => !PORTUGUESE_LETTER.test(line) && ENGLISH_WORD.test(line);

export const isPortuguese = (text: string) => /^(Classe do Item|Raridade): /m.test(text);

const patterns = new WeakMap<PtData, Pattern[]>();
function compile(data: PtData): Pattern[] {
  if (!patterns.has(data)) patterns.set(data, data.stats.map(([pt, en, negate, value]) => ({ en, negate, value,
    // Longer fixed text first, so the most specific wording wins.
    weight: pt.replaceAll('#', '').length,
    rx: new RegExp('^' + pt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/(\\\+)?#/g, '([+-]?\\d+(?:\\.\\d+)?)') + '$', 'i') }))
    .sort((a, b) => b.weight - a.weight));
  return patterns.get(data)!;
}

function statLine(line: string, data: PtData): string | null {
  for (const m of compile(data)) {
    const found = line.match(m.rx);
    if (!found) continue;
    const values = found.slice(1);
    const swap = m.negate && /increased|reduced|more|less/.test(m.en);
    if (m.negate && !swap) values.forEach((v, i) => { values[i] = v.startsWith('-') ? v.slice(1) : '-' + v.replace('+', ''); });
    let i = 0;
    const en = m.en.replace(/\+?#/g, hole => {
      const v = values[i++] ?? String(m.value ?? '#');
      return hole.startsWith('+') && !/^[+-]/.test(v) ? '+' + v : v;
    });
    return swap ? en.replace(/increased|reduced|more|less/, w => (({ increased: 'reduced', reduced: 'increased', more: 'less', less: 'more' }) as Record<string, string>)[w]!) : en;
  }
  return null;
}

// The base can come inside a longer name (magic item) or with a word such as "Superior".
const baseOf = (line: string, data: PtData): string | undefined => data.items[line] ?? data.items[Object.keys(data.items)
  .filter(name => ` ${line} `.includes(` ${name} `)).sort((a, b) => b.length - a.length)[0]!];

export function translate(text: string, data: PtData): English {
  const sections = text.replaceAll('\r', '').replaceAll('\u200b', '').trim().split(/\n-{4,}\n?/).map(s => s.split('\n').map(l => l.trim()).filter(Boolean));
  const head = sections.shift() ?? [];
  const at = head.findIndex(l => l.startsWith('Raridade: '));
  const rarity = RARITY[head[at]?.slice('Raridade: '.length) ?? ''];
  // The game's notice "Você não pode usar este item" is not a name, and it can push the names into the next block.
  const names: string[] = head.slice(at + 1).filter(l => !l.startsWith('Você não pode usar este item'));
  if (at >= 0 && !names.length && sections.length) names.push(...sections.shift()!);
  if (at < 0 || !rarity || !names.length) return { text, unknown: [] }; // the engine explains what is missing
  const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const baseLine = names[names.length - 1]!, base = baseOf(baseLine, data) ?? baseLine;
  const out = [`Rarity: ${rarity}`];
  if (rarity === 'UNIQUE') out.push(data.uniques[names[0]!] ?? names[0]!);
  if (rarity === 'RARE') out.push(plain(names[0]!)); // the name is only decoration, and accents do not survive the way to the engine
  out.push(base);

  const unknown: string[] = [], implicit: string[] = [], explicit: string[] = [], status: string[] = [];
  // Advanced copy marks every modifier with a "{ ... }" line; text without a mark there is description, not a modifier.
  const advanced = sections.some(s => s.some(l => l.startsWith('{')));
  sections.forEach((section, index) => {
    let header: string | null = null, reminder = false;
    const mods: { isImplicit: boolean; lines: string[] }[] = [], missed: string[] = [];
    for (let i = 0; i < section.length; i++) {
      const line = section[i]!;
      let m: RegExpMatchArray | null;
      if (reminder || line.startsWith('(')) { reminder = !line.endsWith(')'); continue; }
      if (line.startsWith('{')) { header = line; continue; }
      if ((m = line.match(/^Nível do Item: (\d+)/))) { out.push(`Item Level: ${m[1]}`); continue; }
      if ((m = line.match(/^Qualidade: \+?(\d+)%/))) { out.push(`Quality: ${m[1]}`); continue; }
      if ((m = line.match(/^Encaixes: (.+)$/))) { out.push(`Sockets: ${m[1]}`); continue; }
      if ((m = line.match(/^Quality: \+?(\d+)%/))) { out.push(`Quality: ${m[1]}`); continue; }
      if (STATUS[line]) { status.push(STATUS[line]!); continue; }
      if (PROPERTY.test(line) || EN_PROPERTY.test(line)) continue;
      if ((m = line.match(/^Concede Habilidade: (.+?)(?: nível (\d+))?$/i))) {
        if (data.gems[m[1]!]) implicit.push(`Grants Skill: ${m[2] ? `Level ${m[2]} ` : ''}${data.gems[m[1]!]}`);
        else { // a skill that only items give is not a gem, but its wording is in the modifier list
          const en = statLine(line, data);
          if (en) implicit.push(en); else missed.push(line);
        }
        continue;
      }
      const tag = line.match(/ \((rune|implicit|enchant|augmented|desecrated|fractured|crafted)\)$/)?.[1];
      if (advanced && !header && !tag) continue;
      const clean = (l: string) => l.replace(/ \((rune|implicit|enchant|augmented|desecrated|fractured|crafted)\)$/, '')
        .replace(/ — Valor não escalável$/, '').replace(/(\d)\([^()]*\)/g, '$1');
      // Some modifiers take two or three lines of the copied text.
      let en: string | null = null, used = 1;
      for (let n = 1; n <= 3 && i + n <= section.length && !en; n++) {
        en = statLine(section.slice(i, i + n).map(clean).join('\n'), data);
        used = n;
      }
      if (!en && looksEnglish(line)) { // already English: the engine reads it, and tells the screen when it does not know it
        (['rune', 'implicit', 'enchant'].includes(tag ?? '') ? implicit : explicit).push(line);
        continue;
      }
      if (!en) { missed.push(line); continue; }
      i += used - 1;
      const isImplicit = ['rune', 'implicit', 'enchant'].includes(tag ?? '') || /Implícito|Melhoria/.test(header ?? '');
      const mark = ['rune', 'implicit', 'enchant'].includes(tag ?? '') ? ` (${tag})` : /Melhoria/.test(header ?? '') ? ' (enchant)' : '';
      mods.push({ isImplicit, lines: en.split('\n').map(l => l + mark) });
    }
    for (const mod of mods) (mod.isImplicit ? implicit : explicit).push(...mod.lines);
    // Without marks, the closing text of a unique item (no numbers, nothing recognised) is its story.
    const story = rarity === 'UNIQUE' && !advanced && !mods.length && index === sections.length - 1 && !missed.some(l => /\d/.test(l));
    if (!story) unknown.push(...missed);
  });
  out.push(`Implicits: ${implicit.length}`, ...implicit, ...explicit, ...status);
  if (!baseOf(baseLine, data)) unknown.unshift(baseLine);
  return { text: out.join('\n'), unknown };
}

export async function english(text: string): Promise<English> {
  if (!isPortuguese(text)) return { text, unknown: [] };
  return translate(text, await readCatalog<PtData>('pt'));
}

// The "copy to the app" button of the trade site writes the item with English headers ("Rarity:", "Item Level:") and the site's own language
// for the names and modifiers. When the base is a Portuguese one, the headers are put in the game's Portuguese form so the translation above reads it.
const RARITY_PT: Record<string, string> = { Normal: 'Normal', Magic: 'Mágico', Rare: 'Raro', Unique: 'Único' };
export function siteTextHeaders(text: string, data: PtData): string {
  const head = text.replaceAll('\r', '').split(/\n-{4,}\n?/)[0]?.split('\n').map(l => l.trim()).filter(Boolean) ?? [];
  const rarity = head[0]?.match(/^Rarity: (Normal|Magic|Rare|Unique)$/)?.[1];
  const base = head[head.length - 1];
  if (!rarity || !base || !baseOf(base, data)) return text; // English names (or an unknown base): nothing to change
  return text.replace(/^Rarity: .*$/m, 'Raridade: ' + RARITY_PT[rarity]).replace(/^Item Level: /m, 'Nível do Item: ').replace(/^Sockets: /m, 'Encaixes: ');
}
export async function fromTradeSite(text: string): Promise<string> { return siteTextHeaders(text, await readCatalog<PtData>('pt')); }
