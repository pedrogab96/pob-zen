// What each listing of the trade site would change in the open build ("Dano +3,1% · EHP +8%").
// The window sends the listings the site loads ("tradeListings"); the engine compares each one on a copy of the build (nothing is equipped),
// and the short text goes back ("tradeEffects") to be written on the listing's row. Listings are worked one at a time, so the screen never waits.
import { engine } from '../bridge/engine';
import { host } from '../bridge/host';
import type { PastePreview, TradeEffect } from '../bridge/types';
import { getStore } from '../builds/store';
import { english, fromTradeSite } from '../common/item-pt';
import { placeName } from '../equipment/items';

interface Listing { id: string; text: string }
const BATCH = 5; // answers sent together, so the window does not run a script for each row
const TINY = 0.05; // a change under 0.05% counts as none

let scope: unknown = null; // the build the answers belong to; another build means every answer is old
let cache = new Map<string, TradeEffect>();
let queue: Listing[] = [];
let known = new Set<string>();
let running = false;
let epoch = 0; // grows when the build changes, so answers still on their way are dropped

// The skill the rows are compared with: the main skill, or when it deals no damage the one that deals most.
export interface TradeSkill { group: number; name: string; n: number; text: string }
interface Skills { main: number; list: TradeSkill[] }
let skills: Skills | null = null;
async function loadTradeSkills(): Promise<Skills | null> {
  if (!getStore().current) return null;
  if (!skills) {
    const r = await engine.ask('main_candidates', {}, { quiet: true });
    skills = { main: r.main, list: r.skills };
  }
  return skills;
}
// The gem group to compare with, or undefined to keep the main skill.
async function groupToUse(): Promise<number | undefined> {
  const s = await loadTradeSkills();
  if (!s) return undefined;
  const main = s.list.find(k => k.group === s.main), best = s.list[0];
  return (main && main.n > 0) || !best || best.n <= 0 ? undefined : best.group;
}
function forget(keepQueue = false) { cache = new Map(); known = new Set(); if (!keepQueue) queue = []; epoch++; }

const percent = (now?: { n?: number }, before?: { n?: number }) =>
  now?.n === undefined || before?.n === undefined || before.n === 0 ? null : (now.n - before.n) / Math.abs(before.n) * 100;
const signed = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';

interface Gain { damage: number | null; ehp: number | null }
function gainOf(r: PastePreview): Gain {
  const ehp = r.after?.find(x => x.id === 'TotalEHP'), was = r.before?.find(x => x.id === 'TotalEHP');
  return { damage: percent(r.damage?.after, r.damage?.before), ehp: percent(ehp, was) };
}
const score = (g: Gain) => (g.damage ?? 0) + (g.ehp ?? 0);

export function describe(r: PastePreview): Omit<TradeEffect, 'id'> {
  const g = gainOf(r), parts: string[] = [];
  if (g.damage !== null) parts.push(Math.abs(g.damage) < TINY ? 'Dano igual' : `Dano ${signed(g.damage)}`);
  // The main skill deals no damage, so there is nothing to compare: say so instead of silently leaving DPS out.
  else if (r.damage?.before?.n === 0) parts.push('Sem DPS (habilidade principal sem dano)');
  if (g.ehp !== null) parts.push(Math.abs(g.ehp) < TINY ? 'EHP igual' : `EHP ${signed(g.ehp)}`);
  if (parts.length === 0) return { text: 'Sem comparação', tone: 'info' };
  const up = [g.damage, g.ehp].some(v => v !== null && v >= TINY), down = [g.damage, g.ehp].some(v => v !== null && v <= -TINY);
  const at = r.slots.find(s => s.slot === r.slot);
  if (at && r.slots.length > 1) parts.push(`em ${placeName(at)}`);
  if (r.skillName) parts.push(`com ${r.skillName}`);
  return { text: parts.join(' · '), damage: g.damage, ehp: g.ehp, gain: score(g), tone: up && down ? 'mixed' : up ? 'better' : down ? 'worse' : 'same' };
}

async function compare(text: string): Promise<Omit<TradeEffect, 'id'>> {
  let en = text;
  try { en = (await english(await fromTradeSite(text))).text; } catch { /* the text goes in as the site wrote it */ }
  const group = await groupToUse();
  let r = await engine.ask('item_preview', { text: en, quality20: true, group }, { quiet: true });
  // An item that fits two places (rings, weapons): keep the place where it helps most.
  if (!r.damage?.after && r.slots.length > 1) {
    let best: PastePreview | null = null;
    for (const s of r.slots) {
      const one = await engine.ask('item_preview', { text: en, slot: s.slot, quality20: true, group }, { quiet: true });
      if (one.damage?.after && (!best || score(gainOf(one)) > score(gainOf(best)))) best = one;
    }
    if (best) r = best;
  }
  return describe(r);
}

async function work() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const mine = getStore().current;
      if (mine !== scope) { scope = mine; skills = null; forget(true); }
      const era = epoch, batch: TradeEffect[] = [];
      for (const listing of queue.splice(0, BATCH)) {
        let effect: Omit<TradeEffect, 'id'>;
        if (!mine) effect = { text: 'Abra uma build para ver o efeito.', tone: 'info' };
        else try { effect = await compare(listing.text); } catch (e) { effect = { text: 'Sem comparação', hint: e instanceof Error && e.message ? e.message.slice(0, 160) : 'Não consegui comparar este item.', tone: 'info' }; }
        if (getStore().current !== mine || era !== epoch) { if (era === epoch) queue.unshift(listing); continue; } // the build changed meanwhile: this answer is old
        batch.push({ id: listing.id, ...effect }); cache.set(listing.id, { id: listing.id, ...effect });
      }
      if (batch.length) host.send('tradeEffects', { items: batch });
    }
  } finally { running = false; }
}

export function startTradeEffects() {
  host.on('tradeListings', m => {
    const now = getStore().current;
    if (now !== scope) { scope = now; skills = null; forget(); }
    const ready: TradeEffect[] = [];
    for (const listing of m.items) {
      const hit = cache.get(listing.id);
      if (hit) { ready.push(hit); continue; }
      if (known.has(listing.id)) continue;
      known.add(listing.id); queue.push(listing);
    }
    if (ready.length) host.send('tradeEffects', { items: ready });
    void work();
  });
}
