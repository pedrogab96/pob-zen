'use strict';
// Tree part 2: the images. All of them come from the poe2-toolkit, converted to WebP in tree/toolkit (tools/convert-toolkit-tree.py):
// the passive icons (one sheet, with an index), the node frames (one sheet, with an index), the class portraits and the rings.
// Each image is { bitmap, width, height }: the video card (gl.js) takes the bitmap once and frees it, and the size stays.
// Each image that arrives asks for a new drawing. Nothing here draws on the screen.
const TreeArt = (() => {
  const BASE = 'tree/toolkit/';
  const art = {
    skills: null,   // passive icons
    frame: null,    // node frames
    ring: { base: null, active: null },
  };
  const index = { skills: {}, frame: {} };   // sprite name -> {frame: {x, y, w, h}}
  const iconCache = new Map();               // type + icon path -> rectangle in the sheet (or null)
  const portraits = new Map();               // class name -> image (or null while loading / missing)
  let redraw = () => {};

  // Reads an image outside the main thread, so the window does not stop while it opens.
  async function load(file) {
    const r = await fetch(BASE + file);
    if (!r.ok) throw new Error('Imagem da árvore não carregou: ' + file);
    const bitmap = await createImageBitmap(await r.blob());
    return { bitmap, width: bitmap.width, height: bitmap.height };
  }

  // The sheet names its icons "kind:Art/.../Name.dds"; tree 1.0 writes the same icons as ".png". The key ignores the extension and the case.
  const iconKey = (kind, path) => kind + ':' + path.replace(/\.(png|dds)$/i, '').toLowerCase();

  async function readIndex(file) {
    const r = await fetch(BASE + file);
    if (!r.ok) throw new Error('Índice da árvore não carregou: ' + file);
    return (await r.json()).frames;
  }

  async function init(onImage) {
    redraw = onImage;
    // After the video card restarts the images are loaded again: the old ones have no bitmap any more.
    Object.assign(art, { skills: null, frame: null, ring: { base: null, active: null } });
    portraits.clear();
    try {
      const [skillsIndex, frameIndex, skills, frame, ringBase, ringActive] = await Promise.all([
        readIndex('skills.json'), readIndex('frame.json'),
        load('skills.webp'), load('frame.webp'), load('ring-static.webp'), load('ring-active.webp'),
      ]);
      index.skills = Object.fromEntries(Object.entries(skillsIndex).map(([key, sprite]) => {
        const colon = key.indexOf(':');
        return [iconKey(key.slice(0, colon), key.slice(colon + 1)), sprite];
      }));
      index.frame = frameIndex;
      art.skills = skills;
      small = smallCopy(skills);
      art.frame = frame;
      art.ring = { base: ringBase, active: ringActive };
      redraw();
    } catch (e) {
      console.warn(e.message);
    }
  }

  // The rectangle of a node's icon in the sheet. Each node type looks first in its own kind of icon; the others are the fallback.
  function icon(n) {
    if (!n.icon) return null;
    const key = n.type + ' ' + n.icon;
    if (iconCache.has(key)) return iconCache.get(key);
    const { STYLE } = TreeModel;
    const kinds = [STYLE.iconKind[n.type], ...STYLE.fallbackKinds].filter(Boolean);
    let rect = null;
    for (const kind of kinds) {
      const sprite = index.skills[iconKey(kind, n.icon)];
      if (sprite) { rect = sprite.frame; break; }
    }
    iconCache.set(key, rect);
    return rect;
  }

  // The pixels of the icon sheet at an eighth of its size, read only once: enough to know the colour of each icon.
  const SMALL = 8;
  let small = null;
  function smallCopy({ bitmap, width, height }) {
    const c = new OffscreenCanvas(Math.ceil(width / SMALL), Math.ceil(height / SMALL));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, width / SMALL, height / SMALL);
    return g.getImageData(0, 0, c.width, c.height);
  }

  // The main colour of a node's icon, [r, g, b], for its glow: the average of the icon's pixels weighted by how colourful and bright they are.
  const colorCache = new Map();
  function iconColor(n) {
    const rect = icon(n);
    if (!rect || !small) return null;
    if (colorCache.has(rect)) return colorCache.get(rect);
    const px = small.data;
    let r = 0, g = 0, b = 0, sum = 0;
    for (let y = Math.ceil(rect.y / SMALL); y < Math.floor((rect.y + rect.h) / SMALL); y++) {
      for (let x = Math.ceil(rect.x / SMALL); x < Math.floor((rect.x + rect.w) / SMALL); x++) {
        const i = (y * small.width + x) * 4;
        const max = Math.max(px[i], px[i + 1], px[i + 2]), min = Math.min(px[i], px[i + 1], px[i + 2]);
        const w = px[i + 3] / 255 * (max - min + 20) * (max + 20);
        r += px[i] * w; g += px[i + 1] * w; b += px[i + 2] * w; sum += w;
      }
    }
    let color = sum ? [r / sum, g / sum, b / sum] : null;
    if (color) { // brighten, so a dark icon still glows
      const f = 235 / (Math.max(...color) || 1);
      color = color.map(v => Math.min(255, Math.round(v * f)));
    }
    colorCache.set(rect, color);
    return color;
  }

  // The rectangle of a node frame in its sheet, by the name the engine gives (for example "NotableFrameAllocated").
  function frame(name) {
    const sprite = name && index.frame[name];
    return sprite ? sprite.frame : null;
  }

  // Art of a class ('portrait') or an ascendancy ('ascendancy'), loaded the first time it is asked for. Null until it has loaded, and for names with no file.
  function artOf(kind, name) {
    if (!name) return null;
    const key = kind + ':' + name;
    if (!portraits.has(key)) {
      portraits.set(key, null);
      const file = kind + '-' + name.toLowerCase().replace(/ /g, '-') + '.webp';
      load(file).then(image => { portraits.set(key, image); redraw(); }, () => {});
    }
    return portraits.get(key);
  }

  return {
    init, icon, iconColor, frame, art: artOf,
    sheets: () => art,
    ready: () => !!art.skills,
  };
})();
