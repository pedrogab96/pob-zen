'use strict';
// The page of the price window over the game: the app sends the item that was copied in the game, and this page draws the search over it.
(() => {
  const price = Trade.create(Dom.byId('tradeRoot'), { onClose: () => Host.send('overlayClose'), drag: true });
  Host.on('tradeItem', m => price.open(m.item, m.effect));
  Host.on('tradeResult', m => Trade.arrived(m));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') Host.send('overlayClose'); });
  Host.send('overlayReady');
})();
