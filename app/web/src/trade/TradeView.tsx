// The trade site is a native window placed over the empty area below; this screen only says where it goes.
import { useEffect, useRef, useState } from 'react';
import { host } from '../bridge/host';
import { Btn } from '../common/widgets';

let pageAddress = ''; // the address the site is really on: kept here so the field can always get it back, also after a visit to another tab

export function TradeView({ url, covered, onOpened }: { url: string | null; covered: boolean; onOpened(): void }) {
  const area = useRef<HTMLDivElement>(null), [address, setAddress] = useState(pageAddress), [zoom, setZoom] = useState(100);
  useEffect(() => {
    host.on('tradeAddress', m => { pageAddress = m.url; if (document.activeElement?.id !== 'tradeAddress') setAddress(m.url); });
    host.on('tradeZoom', m => setZoom(m.percent));
  }, []);
  useEffect(() => {
    const place = (visible: boolean, open: string | null) => {
      const r = area.current!.getBoundingClientRect(), k = devicePixelRatio || 1, n = (x: number) => Math.round(x * k);
      host.send('tradeBounds', { visible, x: n(r.left), y: n(r.top), w: n(r.width), h: n(r.height), url: open });
    };
    const move = () => place(!covered, null), watch = new ResizeObserver(move), host_ = area.current!;
    place(!covered, url); if (url) onOpened();
    watch.observe(host_); addEventListener('resize', move);
    return () => { watch.disconnect(); removeEventListener('resize', move); host.send('tradeBounds', { visible: false, x: 0, y: 0, w: 0, h: 0, url: null }); };
  }, [url, covered, onOpened]);
  // Back on this tab the build may have changed since the rows were written: ask for them again.
  useEffect(() => { if (!covered) host.send('tradeRefresh', {}); }, [covered]);
  const nav = (action: string) => host.send('tradeNav', { action });
  const go = () => { const t = address.trim(); if (!t) return setAddress(pageAddress); host.send('tradeNav', { url: (/^https?:\/\//i.test(t) ? t : 'https://' + t).replace(/^http:/i, 'https:') }); };
  return <div className="trade-view">
    <div className="tools" role="group" aria-label="Navegação do site de trade">
      <Btn onClick={() => nav('back')}>Voltar</Btn><Btn onClick={() => nav('forward')}>Avançar</Btn><Btn onClick={() => nav('reload')}>Recarregar</Btn>
      <input id="tradeAddress" className="input" aria-label="Endereço" value={address} onChange={e => setAddress(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') go(); else if (e.key === 'Escape') { setAddress(pageAddress); e.currentTarget.select(); } }} onBlur={() => setAddress(pageAddress)} />
      <span className="acts" role="group" aria-label="Zoom"><Btn aria-label="Diminuir zoom" onClick={() => nav('zoomOut')}>−</Btn><Btn onClick={() => nav('zoomReset')}>{zoom}%</Btn><Btn aria-label="Aumentar zoom" onClick={() => nav('zoomIn')}>+</Btn></span>
    </div><div className="trade-area" ref={area} /></div>;
}
