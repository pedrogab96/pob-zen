'use strict';
// Tree part 2: the images. They are the same textures PoB uses, converted to PNG (tools/convert-tree.py).
// Each image that arrives asks for a new drawing. Nothing here draws on the screen.
const TreeArt = (() => {
  const images = new Map();   // "version/PoB file name" -> Image
  let redraw = () => {};

  function init(onImage) { redraw = onImage; }

  // The image of one texture. If it has not arrived yet, returns the empty image and draws again when it loads.
  function image(key) {
    let img = images.get(key);
    if (!img) {
      const [, , file] = TREE_IMAGE_SIZES[key] ?? [];
      img = new Image();
      img.onload = redraw;
      img.onerror = () => console.warn('Imagem da árvore não carregou:', key);
      if (file) img.src = 'tree/pob/' + key.split('/')[0] + '/' + file;
      images.set(key, img);
    }
    return img;
  }

  // Resolves when the image of this texture has arrived (or failed), so a drawing can wait for all its images.
  function settled(key) {
    const img = image(key);
    if (img.complete && img.naturalWidth) return Promise.resolve();
    if (!img.src) return Promise.resolve(); // no file for this texture: nothing to wait for, so the drawing is not stuck
    return new Promise(done => {
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    });
  }

  // Sends every image size to the engine. It must arrive before a build is opened: PoB reads the size when it loads the tree.
  // quiet: background prep. Without it, the build opened right after was dropped (engine "busy").
  function sendSizes() { return Engine.request('tree_images', { sizes: TREE_IMAGE_SIZES }, { quiet: true }); }

  // Starts loading the images the first view of the tree needs (tree/pob/preload.js), in small batches so the window stays responsive.
  // Called when the app opens, so the tree tab does not wait for them the first time.
  function preload() {
    const list = (window.TREE_PRELOAD || []).slice();
    const step = () => {
      for (let i = 0; i < 8 && list.length; i++) image(list.shift());
      if (list.length) setTimeout(step, 0);
    };
    step();
  }

  return { init, image, settled, sendSizes, preload };
})();
