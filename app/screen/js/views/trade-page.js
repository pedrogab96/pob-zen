'use strict';
// The game's trade site inside the app. The page itself is a native window placed over #tradeHost; this file only tells the app where.
const TradePage = (() => {
  const { byId } = Dom;
  let shown = false, url = null;

  function place() {
    const host = byId('tradeHost');
    const r = host.getBoundingClientRect(), k = window.devicePixelRatio || 1;
    Host.send('tradeBounds', { visible: shown, x: Math.round(r.left * k), y: Math.round(r.top * k), w: Math.round(r.width * k), h: Math.round(r.height * k), url });
    url = null;
  }

  function visible(on) {
    shown = on;
    place();
  }

  // Opens a search made by the app (a build item) in the page.
  function show(address, missing = []) {
    url = address;
    App.showTab('Trade');
    if (missing.length > 0) Dom.notice('O site de trade não tem estas linhas, e elas ficaram fora da busca: ' + missing.join('; '), true);
  }

  new ResizeObserver(() => shown && place()).observe(byId('tradeHost'));
  window.addEventListener('resize', () => shown && place());
  byId('tradeBack').onclick = () => Host.send('tradeNav', { action: 'back' });
  byId('tradeForward').onclick = () => Host.send('tradeNav', { action: 'forward' });
  byId('tradeReload').onclick = () => Host.send('tradeNav', { action: 'reload' });

  byId('tradeZoomOut').onclick = () => Host.send('tradeNav', { action: 'zoomOut' });
  byId('tradeZoomReset').onclick = () => Host.send('tradeNav', { action: 'zoomReset' });
  byId('tradeZoomIn').onclick = () => Host.send('tradeNav', { action: 'zoomIn' });

  const address = byId('tradeAddress');
  address.onkeydown = e => {
    if (e.key !== 'Enter') return;
    let text = address.value.trim();
    if (!text) return;
    if (!/^https?:\/\//i.test(text)) text = 'https://' + text;
    Host.send('tradeNav', { url: text.replace(/^http:/i, 'https:') });
  };
  Host.on('tradeAddress', m => { if (document.activeElement !== address) address.value = m.url; });

  Host.on('tradeZoom', m => { byId('tradeZoomReset').textContent = m.percent + '%'; });

  return { visible, show };
})();
