// The shortcuts in the game: Ctrl+D shows a small card and then the price window over the game; Ctrl+Alt+D keeps the item in the build's item list.
// The app copies the item under the mouse and sends its text here as "gameItem". The numbers come from the engine; this only asks and tells.
import { engine } from '../bridge/engine';
import { host } from '../bridge/host';
import { actions, getStore } from '../builds/store';
import { english } from '../comum/item-pt';
import { difference } from '../comum/numeros';
import { placeName } from '../equipamento/itens';

const card = (title: string, lines: string[]) => host.send('overlay', { title, lines });
const told = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Tente de novo.');

async function fromGame(text: string, store: boolean) {
  const open = !!getStore().current;
  if (!open && store) return card('Abra uma build', ['Para guardar o item, abra uma build no aplicativo.']);
  try {
    const { text: en } = await english(text);
    if (!open) { // no build: only the price window, with the item's own facts
      const r = await engine.ask('item_look', { text: en }, { quiet: true });
      host.send('tradeOverlay', { item: r.item, lines: ['Sem build aberta: só o preço, sem comparar com a sua build.'] });
      return;
    }
    if (store) {
      const failed = await actions.change('Item guardado na lista de itens', 'item_store', { text: en });
      if (failed) card('Não guardei', [failed]);
      else card('Item guardado', ['Está na lista de itens da build, sem equipar.', 'Salve a build para manter.']);
      return;
    }
    const r = await engine.ask('item_preview', { text: en }, { quiet: true });
    const lines: string[] = [];
    if (r.damage?.after && r.before && r.after) {
      const d = difference(r.damage.after, r.damage.before);
      lines.push(`Dano: ${r.damage.before.text} → ${r.damage.after.text}${d ? ` (${d.text})` : ''}`);
      const ehp = r.after.find(x => x.id === 'TotalEHP'), was = r.before.find(x => x.id === 'TotalEHP');
      if (ehp && was) { const e = difference(ehp, was); lines.push(`EHP: ${was.text} → ${ehp.text}${e ? ` (${e.text})` : ''}`); }
      const at = r.slots.find(s => s.slot === r.slot);
      lines.push(`Se usado em: ${at ? placeName(at) : r.slot}`);
    } else lines.push(r.slots.length > 1 ? 'Cabe em mais de um espaço: abra o aplicativo para escolher e comparar.' : 'Sem comparação para este item.');
    host.send('tradeOverlay', { item: r.item, lines }); // the window over the game, with the item to search on the trade site
  } catch (e) { card('Não consegui ler o item', [told(e)]); }
}

export function startGameShortcuts() {
  host.on('gameItem', m => void fromGame(m.text, m.store));
}
