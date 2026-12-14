'use strict';
// A gem's picture: a frame with a plain glyph, replaced by the local artwork once it loads.
// A gem that already carries "image" and "art" (the gem window joins them once) skips the catalogue lookup.
const GemIcon = (gem, large = false) => {
  const frame = Dom.h('span', { class: 'gem-icon gem-color-' + (gem.color || 0) + (large ? ' gem-icon-large' : ''), 'aria-hidden': 'true' },
    Dom.h('span', { class: 'gem-fallback' }, gem.support ? '◆' : '✦'));
  const show = data => {
    // Lineage supports have no small icon, only the item art.
    const path = large ? data?.art || data?.image : data?.image || data?.art;
    if (!path) { frame.title = 'Imagem indisponível'; return; }
    const image = Dom.h('img', { loading: 'lazy', decoding: 'async', src: path, alt: '', draggable: 'false', onerror: () => image.remove() });
    image.addEventListener('load', () => frame.firstElementChild.hidden = true);
    frame.append(image);
  };
  if (gem.image !== undefined) show(gem);
  else Catalog.buildGem(gem).then(show).catch(() => { frame.title = 'Imagem indisponível'; });
  return frame;
};
