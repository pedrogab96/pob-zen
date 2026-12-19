import { host } from './host';
import type { Command, Commands } from './types';

const LIMIT = 90_000;
interface Waiting { resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout>; quiet: boolean }
const waiting = new Map<number, Waiting>();
let serial = 0;
let onCrash: (reason: string) => void = () => {};
let onBusy: (busy: boolean) => void = () => {};

const busy = () => [...waiting.values()].some(w => !w.quiet);
const refresh = () => onBusy(busy());

export const engine = {
  busy,
  // A quiet request (a preview) does not block the screen.
  ask<K extends Command>(command: K, data: Commands[K]['in'], { quiet = false } = {}): Promise<Commands[K]['out']> {
    const n = ++serial;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => onCrash('O motor demorou demais para responder.'), LIMIT);
      waiting.set(n, { resolve: resolve as (value: unknown) => void, reject, timer, quiet });
      refresh();
      host.send('engine', { data: { n, command, ...data } });
    });
  },
  // Answers every open request with an empty error: whoever asked stops waiting, without a second message.
  failAll() {
    for (const w of waiting.values()) { clearTimeout(w.timer); w.reject(new Error('')); }
    waiting.clear();
    refresh();
  },
  start(events: { crash(reason: string): void; busy(value: boolean): void }) {
    onCrash = events.crash; onBusy = events.busy;
    host.on('engine', ({ data }) => {
      const w = data.n === undefined ? undefined : waiting.get(data.n);
      if (!w) return;
      clearTimeout(w.timer);
      waiting.delete(data.n!);
      refresh();
      if (data.error !== undefined) w.reject(new Error(data.error)); else w.resolve(data.ok);
    });
    host.on('engineCrashed', () => onCrash('O motor parou de repente.'));
  },
};
