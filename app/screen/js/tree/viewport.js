'use strict';
// Tree part 3: the view. The zoom is local and continuous (as in the PoB main): the level can be fractional
// and the point under the mouse stays put. The engine is not part of the zoom or the drag; it is only asked when the view stops (tree.js).
const TreeViewport = (() => {
  const current = { level: 3, zoomX: 0, zoomY: 0 };   // level and offset of the current view (the level can be fractional)
  const DEFAULT_LEVEL = 3, MAX_LEVEL = 20;
  let width = 0, height = 0;

  function resize(w, h) { width = w; height = h; }
  function size() { return { width, height }; }

  // PoB's default view (level 3, centred): shows the whole tree.
  function reset() { current.level = DEFAULT_LEVEL; current.zoomX = 0; current.zoomY = 0; }

  // Limit of the offset, as PoB does when drawing.
  function clamp(level, x, y) {
    const factor = 1.2 ** level * 2 / 3;
    return {
      x: Math.min(Math.max(x, -width * factor), width * factor),
      y: Math.min(Math.max(y, -height * factor), height * factor),
    };
  }

  // Zooms in or out around a point on the screen: the point under the mouse stays put.
  function zoom(delta, px = width / 2, py = height / 2) {
    const level = Math.min(Math.max(current.level + delta, 0), MAX_LEVEL);
    const factor = 1.2 ** (level - current.level);
    const relX = px - width / 2, relY = py - height / 2;
    const p = clamp(level, relX + (current.zoomX - relX) * factor, relY + (current.zoomY - relY) * factor);
    current.zoomX = p.x; current.zoomY = p.y;
    current.level = level;
  }

  function pan(dx, dy) {
    const p = clamp(current.level, current.zoomX + dx, current.zoomY + dy);
    current.zoomX = p.x; current.zoomY = p.y;
  }

  // The current view, with the exact level. The local drawing uses this view.
  function view() { return { level: current.level, x: current.zoomX, y: current.zoomY, width, height }; }

  // The request to the engine: nearest whole level and the offset limited for that level.
  function request() {
    const level = Math.round(current.level);
    const p = clamp(level, current.zoomX, current.zoomY);
    return { level, x: p.x, y: p.y, width, height };
  }

  return { resize, size, reset, zoom, pan, view, request };
})();
