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

  // Sends every image size to the engine. It must arrive before a build is opened: PoB reads the size when it loads the tree.
  // quiet: background prep. Without it, the build opened right after was dropped (engine "busy").
  function sendSizes() { return Engine.request('tree_images', { sizes: TREE_IMAGE_SIZES }, { quiet: true }); }

  return { init, image, sendSizes };
})();
