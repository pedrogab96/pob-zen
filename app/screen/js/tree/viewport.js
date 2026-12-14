'use strict';
// Árvore de passivas, parte 3: a vista. O zoom é local e contínuo (como na main): o nível pode ser fracionário
// e o ponto sob o mouse fica no lugar. O motor não entra no zoom nem no arraste; ele só é pedido quando a vista para (tree.js).
const TreeViewport = (() => {
  const pob = { nivel: 3, zoomX: 0, zoomY: 0 };   // nível e deslocamento da vista atual (o nível pode ser fracionário)
  const NIVEL_PADRAO = 3, NIVEL_MAX = 20;
  let width = 0, height = 0;

  function resize(w, h) { width = w; height = h; }
  function size() { return { width, height }; }

  // A vista padrão do PoB (nível 3, centro): mostra a árvore inteira.
  function reset() { pob.nivel = NIVEL_PADRAO; pob.zoomX = 0; pob.zoomY = 0; }

  // Limite do deslocamento, como o PoB faz ao desenhar.
  function limitar(nivel, x, y) {
    const fator = 1.2 ** nivel * 2 / 3;
    return {
      x: Math.min(Math.max(x, -width * fator), width * fator),
      y: Math.min(Math.max(y, -height * fator), height * fator),
    };
  }

  // Aproxima ou afasta em torno de um ponto da tela: o ponto sob o mouse fica parado.
  function zoom(delta, px = width / 2, py = height / 2) {
    const nivel = Math.min(Math.max(pob.nivel + delta, 0), NIVEL_MAX);
    const fator = 1.2 ** (nivel - pob.nivel);
    const relX = px - width / 2, relY = py - height / 2;
    const p = limitar(nivel, relX + (pob.zoomX - relX) * fator, relY + (pob.zoomY - relY) * fator);
    pob.zoomX = p.x; pob.zoomY = p.y;
    pob.nivel = nivel;
  }

  function pan(dx, dy) {
    const p = limitar(pob.nivel, pob.zoomX + dx, pob.zoomY + dy);
    pob.zoomX = p.x; pob.zoomY = p.y;
  }

  // A vista atual, com o nível exato. O desenho local usa esta vista.
  function view() { return { nivel: pob.nivel, x: pob.zoomX, y: pob.zoomY, largura: width, altura: height }; }

  // O pedido ao motor: nível inteiro mais próximo e a posição limitada para esse nível.
  function pedido() {
    const nivel = Math.round(pob.nivel);
    const p = limitar(nivel, pob.zoomX, pob.zoomY);
    return { nivel, x: p.x, y: p.y, largura: width, altura: height };
  }

  return { resize, size, reset, zoom, pan, view, pedido };
})();
