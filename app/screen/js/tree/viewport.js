'use strict';
// Árvore de passivas, parte 3: a vista. Usa o mesmo jeito do PoB: nível de zoom e deslocamento.
// A tela só guarda o nível e o deslocamento; o motor calcula a escala e a posição de cada desenho.
const TreeViewport = (() => {
  const pob = { nivel: 3, zoomX: 0, zoomY: 0 };   // o que o motor precisa para desenhar de novo
  const NIVEL_PADRAO = 3, NIVEL_MAX = 20;
  let width = 0, height = 0;

  function resize(w, h) { width = w; height = h; }
  function size() { return { width, height }; }

  // A vista padrão do PoB (nível 3, centro): mostra a árvore inteira.
  function reset() { pob.nivel = NIVEL_PADRAO; pob.zoomX = 0; pob.zoomY = 0; }

  // Limite do deslocamento, como o PoB faz ao desenhar.
  function clampOffset() {
    const fator = 1.2 ** pob.nivel * 2 / 3;
    pob.zoomX = Math.min(Math.max(pob.zoomX, -width * fator), width * fator);
    pob.zoomY = Math.min(Math.max(pob.zoomY, -height * fator), height * fator);
  }

  // Aproxima ou afasta um nível em torno de um ponto da tela, como o PoB faz: o ponto sob o mouse fica no lugar.
  function zoom(delta, px = width / 2, py = height / 2) {
    const nivel = Math.min(Math.max(pob.nivel + delta, 0), NIVEL_MAX);
    const fator = 1.2 ** (nivel - pob.nivel);
    const relX = px - width / 2, relY = py - height / 2;
    pob.zoomX = relX + (pob.zoomX - relX) * fator;
    pob.zoomY = relY + (pob.zoomY - relY) * fator;
    pob.nivel = nivel;
    clampOffset();
  }

  function pan(dx, dy) { pob.zoomX += dx; pob.zoomY += dy; clampOffset(); }

  // O que o pedido arvore_desenho leva.
  function pedido() { return { nivel: pob.nivel, x: pob.zoomX, y: pob.zoomY, largura: width, altura: height }; }

  return { resize, size, reset, zoom, pan, pedido };
})();
