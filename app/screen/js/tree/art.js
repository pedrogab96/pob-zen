'use strict';
// Árvore de passivas, parte 2: as imagens. São as texturas que o próprio PoB usa, convertidas para PNG (tools/converte-arvore.py).
// Cada imagem que chega pede um novo desenho. Nada aqui desenha na tela.
const TreeArt = (() => {
  const images = new Map();   // "versão/arquivo do PoB" -> Image
  let redraw = () => {};

  function init(onImage) { redraw = onImage; }

  // A imagem de uma textura. Se ainda não chegou, devolve a imagem vazia e desenha de novo quando ela carregar.
  function image(chave) {
    let img = images.get(chave);
    if (!img) {
      const [, , arquivo] = ARVORE_IMAGENS[chave] ?? [];
      img = new Image();
      img.onload = redraw;
      img.onerror = () => console.warn('Imagem da árvore não carregou:', chave);
      if (arquivo) img.src = 'tree/pob/' + chave.split('/')[0] + '/' + arquivo;
      images.set(chave, img);
    }
    return img;
  }

  // Manda as medidas de todas as imagens ao motor. Tem de chegar antes de a build ser aberta: o PoB lê o tamanho ao carregar a árvore.
  // silencioso: é preparo em segundo plano. Sem isso, a abertura da build que chega logo depois era descartada (motor "ocupado").
  function sendSizes() { return Engine.request('arvore_imagens', { tamanhos: ARVORE_IMAGENS }, { silencioso: true }); }

  return { init, image, sendSizes };
})();
