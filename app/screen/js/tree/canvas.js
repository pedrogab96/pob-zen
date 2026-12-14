'use strict';
// Tree part 4: repeats on the canvas the drawing list PoB made (the tree_draw command), in the same order.
// Images, textured quads and rectangles; the tree's text is not included. The ring of the clicked node and of the hovered node is drawn here, in screen pixels.
// While the engine has not sent the drawing of the new view, the old list is adjusted to the current view (zoom and drag stay smooth).
const TreeCanvas = (() => {
  const canvas = Dom.byId('treeCanvas');
  const ctx = canvas.getContext('2d');
  const { state } = TreeModel;
  let dpr = 1, frame = 0;
  let ops = [], files = [];
  let base = null;             // { level, view: {k,x,y} } from the last drawing the engine returned
  const tinted = new Map();    // file + colour -> tinted texture

  // Asks for a drawing only once per frame.
  function requestDraw() { if (!frame) frame = requestAnimationFrame(draw); }

  // Reads the canvas size on screen and sets the resolution (with the screen's pixel density).
  function measure() {
    const r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    TreeViewport.resize(r.width, r.height);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
  }

  // The new list the engine sent, and the request that made it.
  function set(r, request) { ops = r.ops; files = r.files; base = { level: request.level, view: r.view }; requestDraw(); }

  // How the current view compares with the drawing's: scale f and offset (tx, ty), in screen pixels.
  // With the same view, f is 1 and the offset is zero.
  function mapping() {
    const p = TreeViewport.view(), { width: W, height: H } = TreeViewport.size();
    const f = 1.2 ** (p.level - base.level);
    return { f, tx: p.x + W / 2 - f * base.view.x, ty: p.y + H / 2 - f * base.view.y };
  }

  // Where a node appears on the screen now (used by the click and the hover).
  function screenOf(n) {
    if (!base) return null;
    const { f, tx, ty } = mapping(), { k, x, y } = base.view;
    return { x: f * (n.x * k + x) + tx, y: f * (n.y * k + y) + ty };
  }

  const byte = x => Math.min(255, Math.max(0, Math.round(x * 255)));
  const colour = c => `rgba(${byte(c[0])}, ${byte(c[1])}, ${byte(c[2])}, ${c[3]})`;
  const white = c => c[0] === 1 && c[1] === 1 && c[2] === 1;

  // The texture with the colour of the call: PoB tints images with SetDrawColor. The colour is multiplied and the alpha stays the image's.
  function tint(key, img, c) {
    const id = key + '|' + c.join();
    let t = tinted.get(id);
    if (t) return t;
    t = document.createElement('canvas');
    t.width = img.naturalWidth; t.height = img.naturalHeight;
    const g = t.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = colour([c[0], c[1], c[2], 1]);
    g.fillRect(0, 0, t.width, t.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(img, 0, 0);
    tinted.set(id, t);
    return t;
  }

  // A textured triangle: the part `s` of the image (in pixels) goes to the triangle `d` on the screen.
  // The affine transform takes the three image points to the three screen points; the clip leaves only the triangle.
  function triangle(img, s, d) {
    const ux1 = s[1][0] - s[0][0], uy1 = s[1][1] - s[0][1], ux2 = s[2][0] - s[0][0], uy2 = s[2][1] - s[0][1];
    const det = ux1 * uy2 - ux2 * uy1;
    if (!det) return;
    const wx1 = d[1][0] - d[0][0], wy1 = d[1][1] - d[0][1], wx2 = d[2][0] - d[0][0], wy2 = d[2][1] - d[0][1];
    const a = (wx1 * uy2 - wx2 * uy1) / det, c = (wx2 * ux1 - wx1 * ux2) / det;
    const b = (wy1 * uy2 - wy2 * uy1) / det, g = (wy2 * ux1 - wy1 * ux2) / det;
    const e = d[0][0] - (a * s[0][0] + c * s[0][1]), f = d[0][1] - (b * s[0][0] + g * s[0][1]);
    const xs = s.map(p => p[0]), ys = s.map(p => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    if (!w || !h) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(d[0][0], d[0][1]); ctx.lineTo(d[1][0], d[1][1]); ctx.lineTo(d[2][0], d[2][1]);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, g, e, f);
    ctx.drawImage(img, x0, y0, w, h, x0, y0, w, h);
    ctx.restore();
  }

  // Image with a piece of the texture (texCoords: left, top, right, bottom, as a fraction of the image).
  function drawImage(o) {
    const key = files[o.file - 1];
    const img0 = TreeArt.image(key);
    // complete: naturalWidth has a value before the image is ready; drawing at that moment paints nothing,
    // and the tinted texture was kept as opaque grey.
    if (!img0.complete || !img0.naturalWidth) return;
    const img = white(o.c) ? img0 : tint(key, img0, o.c);
    const W = img0.naturalWidth, H = img0.naturalHeight;
    let sx = 0, sy = 0, sw = W, sh = H;
    if (o.texCoords) { sx = o.texCoords[0] * W; sy = o.texCoords[1] * H; sw = (o.texCoords[2] - o.texCoords[0]) * W; sh = (o.texCoords[3] - o.texCoords[1]) * H; }
    if (!sw || !sh) return;
    ctx.globalAlpha = o.c[3];
    ctx.drawImage(img, sx, sy, sw, sh, o.x, o.y, o.width, o.height);
  }

  // Quad: with a texture it becomes two triangles; without one it is filled with the colour.
  function quad(o) {
    const p = [[o.quad[0], o.quad[1]], [o.quad[2], o.quad[3]], [o.quad[4], o.quad[5]], [o.quad[6], o.quad[7]]];
    const key = o.file !== undefined ? files[o.file - 1] : null;
    const img0 = key ? TreeArt.image(key) : null;
    if (!img0 || !img0.complete || !img0.naturalWidth) {
      if (key) return; // texture not here yet: the drawing comes again when it loads
      ctx.globalAlpha = 1;
      ctx.fillStyle = colour(o.c);
      ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(p[i][0], p[i][1]);
      ctx.closePath(); ctx.fill();
      return;
    }
    const img = white(o.c) ? img0 : tint(key, img0, o.c);
    const W = img0.naturalWidth, H = img0.naturalHeight;
    const s = o.texCoords ? [0, 1, 2, 3].map(i => [o.texCoords[2 * i] * W, o.texCoords[2 * i + 1] * H]) : [[0, 0], [W, 0], [W, H], [0, H]];
    ctx.globalAlpha = o.c[3];
    triangle(img, [s[0], s[1], s[2]], [p[0], p[1], p[2]]);
    triangle(img, [s[0], s[2], s[3]], [p[0], p[2], p[3]]);
  }

  // Colour rectangle (no texture).
  function rectangle(o) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = colour(o.c);
    ctx.fillRect(o.x, o.y, o.width, o.height);
  }

  // A ring around a node, on top, in screen pixels.
  function ring(n, radius, stroke, lineWidth) {
    const p = n && screenOf(n);
    if (!p) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    frame = 0;
    const { width: W, height: H } = TreeViewport.size();
    if (!W || !H) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!base) return;
    const { f, tx, ty } = mapping();
    ctx.setTransform(dpr * f, 0, 0, dpr * f, dpr * tx, dpr * ty);
    for (const o of ops) {
      if (o.kind === 'i') drawImage(o);
      else if (o.kind === 'q') quad(o);
      else if (o.kind === 'r') rectangle(o);
    }
    if (state.hovered && state.hovered !== state.selected) ring(state.hovered, 7, '#e8c26a', 2);
    ring(state.selected, 9, '#ece9e2', 2);
  }

  return { requestDraw, measure, set, screenOf, canvas };
})();
