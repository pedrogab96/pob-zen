'use strict';
// Tree part 3: the view. Screen = world * k + offset. The zoom is continuous and the point under the mouse stays put.
// Nothing here asks the engine: the drawing is local, and the engine only gives the positions once per build.
const TreeViewport = (() => {
  const v = { x: 0, y: 0, k: 1 };
  const MIN_K = 0.01, MAX_K = 2;
  let width = 0, height = 0, needsFit = true;

  function resize(w, h) { width = w; height = h; }
  function size() { return { width, height }; }
  function isFitNeeded() { return needsFit; }
  function refit() { needsFit = true; }

  // Fits the whole tree on the screen. Without bounds or size yet, it does nothing and keeps asking for the fit.
  function fitAll() {
    const b = TreeModel.state.bounds;
    if (!b || !width || !height) return;
    v.k = Math.min(width / (b.maxX - b.minX), height / (b.maxY - b.minY)) * 0.96;
    v.x = width / 2 - (b.minX + b.maxX) / 2 * v.k;
    v.y = height / 2 - (b.minY + b.maxY) / 2 * v.k;
    needsFit = false;
  }

  // Zooms in or out around a point on the screen (the centre, when there is none).
  function zoom(f, px = width / 2, py = height / 2) {
    const k = Math.min(Math.max(v.k * f, MIN_K), MAX_K), r = k / v.k;
    v.x = px - (px - v.x) * r;
    v.y = py - (py - v.y) * r;
    v.k = k;
  }

  function pan(dx, dy) { v.x += dx; v.y += dy; }

  return { v, resize, size, isFitNeeded, refit, fitAll, zoom, pan };
})();
