'use strict';
// Árvore de passivas, parte 3: a vista (deslocamento e escala). Tela = mundo * k + x.
const TreeViewport = (() => {
  const v = { x: 0, y: 0, k: 1 };
  let width = 0, height = 0, needsFit = true;

  function resize(w, h) { width = w; height = h; }
  function size() { return { width, height }; }
  function isFitNeeded() { return needsFit; }

  // Enquadra a árvore inteira. Sem limites ou sem tamanho, não faz nada e continua pedindo o enquadramento.
  function fitAll() {
    const limites = TreeModel.state.limits;
    if (!limites || !width) return;
    const { minX, maxX, minY, maxY } = limites;
    v.k = Math.min(width / (maxX - minX), height / (maxY - minY)) * 0.96;
    v.x = width / 2 - (minX + maxX) / 2 * v.k;
    v.y = height / 2 - (minY + maxY) / 2 * v.k;
    needsFit = false;
  }

  // Aproxima ou afasta em torno de um ponto da tela (o centro, se não houver ponto).
  function zoom(f, px = width / 2, py = height / 2) {
    const k = Math.min(Math.max(v.k * f, 0.01), 2), r = k / v.k;
    v.x = px - (px - v.x) * r;
    v.y = py - (py - v.y) * r;
    v.k = k;
  }

  function pan(dx, dy) { v.x += dx; v.y += dy; }
  function moveTo(x, y) { v.x = x; v.y = y; }

  return { v, resize, size, isFitNeeded, fitAll, zoom, pan, moveTo };
})();
