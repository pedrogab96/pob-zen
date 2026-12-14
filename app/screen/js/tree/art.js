'use strict';
// Tree part 2: the images. All of them come from the poe2-toolkit, converted to WebP in tree/toolkit (tools/convert-toolkit-tree.py):
// the passive icons (one sheet, with an index), the node frames (one sheet, with an index), the class portraits and the rings.
// Each image that arrives asks for a new drawing. Nothing here draws on the screen.
const TreeArt = (() => {
  const BASE = 'tree/toolkit/';
  const art = {
    skills: null,   // icons, in colour
    gray: null,     // the same icons, dimmed: the nodes the build does not have
    frame: null,    // node frames
    ring: { base: null, active: null },
  };
  const index = { skills: {}, frame: {} };   // sprite name -> {frame: {x, y, w, h}}
  const iconCache = new Map();               // type + icon path -> rectangle in the sheet (or null)
  const portraits = new Map();               // class name -> image (or null while loading / missing)
  let redraw = () => {};

  function load(file) {
    return new Promise((ok, fail) => {
      const img = new Image();
      img.onload = () => { redraw(); ok(img); };
      img.onerror = () => fail(new Error('Imagem da árvore não carregou: ' + file));
      img.src = BASE + file;
    });
  }

  // The sheet names its icons "kind:Art/.../Name.dds"; tree 1.0 writes the same icons as ".png". The key ignores the extension and the case.
  const iconKey = (kind, path) => kind + ':' + path.replace(/\.(png|dds)$/i, '').toLowerCase();

  async function readIndex(file) {
    const r = await fetch(BASE + file);
    if (!r.ok) throw new Error('Índice da árvore não carregou: ' + file);
    return (await r.json()).frames;
  }

  // A copy of the icon sheet, darker and in grey: the nodes the build does not have use it.
  function grayCopy(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.filter = 'grayscale(1) brightness(0.6)';
    g.drawImage(img, 0, 0);
    return c;
  }

  async function init(onImage) {
    redraw = onImage;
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
      art.gray = grayCopy(skills);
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

  // The main colour of a node's icon, [r, g, b], for its glow: the average of the icon's pixels weighted by how colourful and bright they are.
  const colorCache = new Map();
  function iconColor(n) {
    const rect = icon(n);
    if (!rect || !art.skills) return null;
    const key = rect.x + ',' + rect.y;
    if (colorCache.has(key)) return colorCache.get(key);
    const size = 8, c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(art.skills, rect.x, rect.y, rect.w, rect.h, 0, 0, size, size);
    const px = g.getImageData(0, 0, size, size).data;
    let r = 0, gr = 0, b = 0, wsum = 0;
    for (let i = 0; i < px.length; i += 4) {
      const max = Math.max(px[i], px[i + 1], px[i + 2]), min = Math.min(px[i], px[i + 1], px[i + 2]);
      const w = px[i + 3] / 255 * (max - min + 20) * (max + 20);
      r += px[i] * w; gr += px[i + 1] * w; b += px[i + 2] * w; wsum += w;
    }
    let col = wsum ? [r / wsum, gr / wsum, b / wsum] : null;
    if (col) { // brighten, so a dark icon still glows
      const top = Math.max(...col) || 1, f = 235 / top;
      col = col.map(v => Math.min(255, Math.round(v * f)));
    }
    colorCache.set(key, col);
    return col;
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
      load(file).then(img => portraits.set(key, img), () => {});
    }
    return portraits.get(key);
  }

  // The same art at half brightness, as PoB draws the ascendancies that are not the build's.
  const dimmedCache = new WeakMap();
  function dimmed(img) {
    if (!dimmedCache.has(img)) {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.filter = 'brightness(0.5)';
      g.drawImage(img, 0, 0);
      dimmedCache.set(img, c);
    }
    return dimmedCache.get(img);
  }

  // The frame sheet multiplied by a colour, as PoB tints the frames of weapon set passives.
  const tintedCache = new Map();
  function tinted(img, color) {
    if (!tintedCache.has(color)) {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = color;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(img, 0, 0);
      tintedCache.set(color, c);
    }
    return tintedCache.get(color);
  }

  return {
    init, tinted, icon, iconColor, frame, art: artOf, dimmed,
    sheets: () => art,
    ready: () => !!art.skills,
  };
})();
