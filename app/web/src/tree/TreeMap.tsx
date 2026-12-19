// The map with its mouse, touch and keyboard, and the card that follows the mouse. The drawing is the app's own (see mapa.ts).
import { useEffect, useLayoutEffect, useRef } from 'react';
import { say } from '../common/widgets';
import { canvas, draw, fit, isStart, jumpTo, keepSeen, nodeAt, noVideo, useMapSignal, zoom, bump } from './drawing';
import { infoOf, knownInfo, paint } from './engine';
import { costOf, costText, nameOf, plural, read, typeOf, where } from './passive';

export interface MapProps {
  loaded: boolean; drawn: boolean; xml: string; mode: number; waiting: boolean;
  onChoose(n: MapNode | null, o?: { quiet?: boolean }): void;
  onToggle(n: MapNode): void;
  // Read-only use (Compare): the card only says whose passive it is, and the engine is not asked anything.
  note?(n: MapNode): string;
}
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function Card({ n, mode, note }: { n: MapNode; mode: number; note?: (n: MapNode) => string }) {
  if (note) return <><strong lang="en">{nameOf(n)}</strong><p className="cap">{typeOf(n)}</p><p>{note(n)}</p></>;
  const i = knownInfo(n.id), r = i && read(i), start = isStart(n), max = 5;
  const lines = (list: [string, string | null][], plain?: boolean) => <ul className={`tree-fx${plain ? ' plain' : ''}`} lang="en">{list.map(([t, k], x) => <li key={x} className={k ?? undefined}>{t}</li>)}</ul>;
  return <>
    <strong lang="en">{nameOf(n)}</strong>
    <p className="cap">{typeOf(n)}{!start && ' · ' + (n.allocated ? where(n) : costText(costOf(n, i, mode)))}</p>
    {r && !start ? <>{lines(r.fx)}{r.gain.length > 0 && <div><p className="cap">{n.allocated ? 'Ao remover' : 'Ao alocar'}</p>{lines(r.gain.slice(0, max), true)}
      {r.gain.length > max && <p className="cap">e mais {plural(r.gain.length - max, 'mudança')}</p>}</div>}</> : !start && <p className="cap">Lendo…</p>}
    {i?.refused ? <p className="cap warn">{i.refused}</p>
      : i && !start && (n.allocated || i.cost != null) && <p className="cap">{n.allocated ? `Clique para remover${i.dependIds.length ? `. Mais ${i.dependIds.length} ${i.dependIds.length === 1 ? 'sai' : 'saem'} junto` : ''}` : i.attributes ? 'Clique para escolher o atributo' : 'Clique para alocar'}</p>}
  </>;
}

export function TreeMap(props: MapProps) {
  const host = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), now = useRef(props);
  now.current = props;
  useMapSignal();
  const hovered = props.loaded ? TreeModel.state.hovered : null;

  // The card stays beside the passive and changes side near the edge: never on top of it.
  useLayoutEffect(() => {
    const t = tip.current, n = hovered;
    if (!t || !n) return;
    const p = TreeCanvas.screenOf(n), { width: w, height: h } = TreeViewport.size(), tw = t.offsetWidth, th = t.offsetHeight, g = 26;
    const left = p.x + g + tw < w - 8 ? p.x + g : p.x - g - tw;
    if (left >= 8) { t.style.left = left + 'px'; t.style.top = Math.max(8, Math.min(p.y - th / 3, h - th - 8)) + 'px'; }
    else { t.style.left = Math.max(8, Math.min(p.x - tw / 2, w - tw - 8)) + 'px'; t.style.top = (p.y < h / 2 ? p.y + g : p.y - g - th) + 'px'; }
  });

  useEffect(() => {
    if (!props.loaded || !host.current) return;
    const T = TreeModel.state, V = TreeViewport;
    host.current.append(canvas);
    canvas.setAttribute('role', 'application'); canvas.setAttribute('aria-label', 'Mapa da árvore de passivas'); canvas.setAttribute('aria-describedby', 'mapHelp');
    let rest = 0, asking = false, drag: { x: number; y: number; n: MapNode | null; moved?: boolean } | null = null, wheel = 0;
    const hideTip = () => { clearTimeout(rest); canvas.classList.remove('hit'); if (T.hovered) { T.hovered = null; paint(); bump(); } };
    // The engine answers one question at a time: it is asked only where the mouse stopped, and never in front of a change.
    const learn = async () => {
      const n = T.hovered;
      if (!n) return;
      if (now.current.note) return;
      if (knownInfo(n.id)) { bump(); paint(); return; }
      if (asking || now.current.waiting) { rest = window.setTimeout(learn, 80); return; }
      asking = true;
      try { await infoOf(now.current.xml, now.current.mode, n.id); } catch { /* the card keeps "Lendo…" */ }
      asking = false;
      if (T.hovered?.id === n.id && knownInfo(n.id)) { bump(); paint(); }
    };
    const hover = (x: number, y: number) => {
      const n = nodeAt(x, y);
      if (n === T.hovered) return;
      clearTimeout(rest);
      T.hovered = n;
      canvas.classList.toggle('hit', !!n && !isStart(n));
      paint(); bump();
      if (n && !now.current.note && !knownInfo(n.id) && !isStart(n)) rest = window.setTimeout(learn, 70);
    };
    const down = (e: PointerEvent) => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, n: nodeAt(e.offsetX, e.offsetY, e.pointerType === 'mouse' ? 10 : 18) }; canvas.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!drag) return hover(e.offsetX, e.offsetY);
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) <= 4) return;
      if (!drag.moved) hideTip();
      drag.moved = true; drag.x = e.clientX; drag.y = e.clientY;
      canvas.classList.add('drag'); V.pan(dx, dy); draw();
    };
    const up = () => {
      const d = drag; drag = null; canvas.classList.remove('drag');
      if (!d || d.moved) return;
      if (!d.n) return now.current.onChoose(null);
      hideTip(); now.current.onChoose(d.n, { quiet: true }); now.current.onToggle(d.n);
    };
    const cancel = () => { drag = null; canvas.classList.remove('drag'); };
    const leave = () => { if (!drag) hideTip(); };
    // Right button: only opens the card at the side, without changing the build.
    const menu = (e: MouseEvent) => { e.preventDefault(); const n = nodeAt(e.offsetX, e.offsetY); if (n) { hideTip(); now.current.onChoose(n); } };
    const spin = (e: WheelEvent) => { e.preventDefault(); wheel += e.deltaY; if (Math.abs(wheel) < 40) return; const f = wheel < 0 ? 1.15 : 1 / 1.15; wheel = 0; zoom(f, e.offsetX, e.offsetY); };
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const a = KEYS[e.key];
      if (a && e.shiftKey) {
        const best = jumpTo(...a);
        if (!best) return void e.preventDefault();
        if (V.v.k < 0.12) zoom(0.12 / V.v.k);
        now.current.onChoose(best); keepSeen(best);
        const i = knownInfo(best.id);
        say(`${nameOf(best)}, ${best.allocated ? 'na build' : costText(costOf(best, i, now.current.mode)).toLowerCase()}`);
      } else if (a) { hideTip(); V.pan(-a[0] * 50, -a[1] * 50); draw(); }
      else if (e.key === '+' || e.key === '=') zoom(1.2);
      else if (e.key === '-') zoom(1 / 1.2);
      else if (e.key === '0') fit();
      else if (e.key === 'Enter' && T.selected) { if (!e.repeat) now.current.onToggle(T.selected); }
      else if (e.key === 'Escape' && T.selected) now.current.onChoose(null);
      else return;
      e.preventDefault();
    };
    // If the map changes size, the centre stays the centre and the chosen passive stays in view.
    const watch = new ResizeObserver(() => {
      const { width: w, height: h } = V.size();
      TreeCanvas.measure();
      const s = V.size();
      if (!s.width || !s.height) return V.resize(w, h);
      if (w && h && !V.isFitNeeded() && (w !== s.width || h !== s.height)) { V.pan((s.width - w) / 2, (s.height - h) / 2); keepSeen(T.selected); }
      hideTip(); TreeCanvas.drawNow();
    });
    const on: [string, EventListener, AddEventListenerOptions?][] = [['pointerdown', down as EventListener], ['pointermove', move as EventListener], ['pointerup', up], ['pointercancel', cancel], ['pointerleave', leave],
      ['contextmenu', menu as EventListener], ['wheel', spin as EventListener, { passive: false }], ['keydown', key as EventListener]];
    for (const [t, f, o] of on) canvas.addEventListener(t, f, o);
    watch.observe(canvas);
    TreeCanvas.measure(); draw();
    return () => {
      for (const [t, f, o] of on) canvas.removeEventListener(t, f, o);
      watch.disconnect(); clearTimeout(rest); canvas.remove();
      if (T.hovered) T.hovered = null;
    };
  }, [props.loaded]);

  return <div className="tree-map"><div ref={host} />
    <div className="tree-tip" id="tip" ref={tip} hidden={!hovered}>{hovered && <Card n={hovered} mode={props.mode} note={props.note} />}</div>
    {!props.drawn && !noVideo && <p className="tree-map-wait cap" role="status">Desenhando a árvore…</p>}</div>;
}
