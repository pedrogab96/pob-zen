// The card shown while the pointer (or the keyboard focus) is over a slot. One card for the whole screen.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Item } from '../bridge/types';
import { useNames } from '../common/names';
import { Text } from '../common/widgets';
import { Details } from './Details';
import { rarityClass, titles } from './items';

interface Target { slot: HTMLElement; item: Item; place: string }
interface Card { later(t: Target): void; now(t: Target): void; leave(): void; close(): void }
const Context = createContext<Card>({ later() {}, now() {}, leave() {}, close() {} });
export const useCard = () => useContext(Context);

// Beside the inventory, on the side of the piece. Without room: against the piece, narrower; last, below or above. Always inside the window.
function place(box: HTMLElement, slot: HTMLElement) {
  box.style.width = '';
  const s = slot.getBoundingClientRect(), v = (slot.closest('#inv') ?? slot).getBoundingClientRect();
  const W = document.documentElement.clientWidth, H = innerHeight, g = 8, room = Math.max(W - s.right, s.left) - 2 * g;
  let t = box.getBoundingClientRect();
  const fit = (x: number, m: number) => Math.max(g, Math.min(x, m - g));
  const right = v.right + g + t.width <= W - g, left = v.left - g - t.width >= g, onRight = s.left + s.width / 2 >= v.left + v.width / 2;
  let x: number, y = fit(s.top, H - t.height);
  if (right && (onRight || !left)) x = v.right + g;
  else if (left) x = v.left - g - t.width;
  else if (room >= 240) {
    box.style.width = Math.min(t.width, room) + 'px'; t = box.getBoundingClientRect();
    x = W - s.right >= s.left ? s.right + g : s.left - g - t.width; y = fit(s.top, H - t.height);
  } else {
    x = fit(s.left + s.width / 2 - t.width / 2, W - t.width);
    y = s.bottom + g + t.height <= H - g ? s.bottom + g : fit(s.top - g - t.height, H - t.height);
  }
  box.style.left = x + 'px'; box.style.top = y + 'px';
}

export function CardProvider({ children }: { children: ReactNode }) {
  const [on, setOn] = useState<Target | null>(null), box = useRef<HTMLDivElement>(null), timer = useRef(0), names = useNames();
  const close = useCallback(() => { clearTimeout(timer.current); setOn(null); }, []);
  const card = useMemo<Card>(() => {
    const wait = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(fn, ms); };
    return { later: t => wait(() => setOn(t), 120), now: t => { clearTimeout(timer.current); setOn(t); }, leave: () => wait(() => setOn(null), 200), close };
  }, [close]);
  useLayoutEffect(() => {
    if (!on || !box.current) return;
    box.current.scrollTop = 0; place(box.current, on.slot);
    on.slot.setAttribute('aria-describedby', 'itemTip');
    return () => on.slot.removeAttribute('aria-describedby');
  }, [on, names]);
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const follow = () => { const s = on.slot.getBoundingClientRect(); if (!on.slot.isConnected || s.bottom < 0 || s.top > innerHeight) close(); else if (box.current) place(box.current, on.slot); };
    addEventListener('keydown', key); addEventListener('scroll', follow, { passive: true, capture: true }); addEventListener('resize', follow);
    return () => { removeEventListener('keydown', key); removeEventListener('scroll', follow, { capture: true }); removeEventListener('resize', follow); };
  }, [on, close]);
  const t = on && titles(on.item, names);
  return <Context value={card}>{children}
    {on && t && <div id="itemTip" role="tooltip" className={`item-tip ${rarityClass(on.item.rarity)}`} ref={box} onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={card.leave}>
      <header><strong><Text of={t.title} /></strong>{t.base && <span><Text of={t.base} /></span>}</header>
      <div className="poe"><Details item={on.item} place={on.place} /><p className="cap">Clique no item para ver as faixas</p></div></div>}
  </Context>;
}
