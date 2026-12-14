'use strict';
// Árvore de passivas, parte 6: a peça que o app usa. Junta modelo, imagens, vista, desenho e ficha,
// e responde ao mouse, ao teclado e aos botões de zoom. Quem pede a árvore e troca a build é o app.js.
const Tree = (() => {
  const { state } = TreeModel;
  const canvas = TreeCanvas.canvas;
  const summary = Dom.byId('arvoreResumo');
  let drag = null, wheelAcc = 0;
  let voando = false, pendente = false, parada = 0;
  const PARADA_MS = 180;  // o motor só é pedido depois que a vista fica parada este tempo

  // Pede ao motor o desenho da vista atual. Só um pedido por vez: se a vista mudar enquanto espera,
  // pede de novo com a vista mais nova (o último pedido é o que vale).
  function pedirDesenho() {
    const { width, height } = TreeViewport.size();
    if (!state.loaded || !width || !height) return;
    if (voando) { pendente = true; return; }
    voando = true;
    const pedido = TreeViewport.pedido();
    Engine.request('arvore_desenho', pedido, { silencioso: true }).then(
      r => TreeCanvas.set(r, pedido),
      e => { if (e.message) error(e.message); },
    ).finally(() => {
      voando = false;
      if (pendente) { pendente = false; pedirDesenho(); }
    });
  }

  // Muda a vista (zoom ou arraste): o canvas se ajusta na hora, sem o motor. O motor é pedido quando a vista para.
  function mudou() {
    TreeCanvas.requestDraw();
    clearTimeout(parada);
    parada = setTimeout(pedirDesenho, PARADA_MS);
  }

  function zoomBy(delta, px, py) {
    TreeViewport.zoom(delta, px, py);
    mudou();
  }

  function fitAll() {
    TreeViewport.reset();
    mudou();
  }

  // Desenha a árvore que o motor mandou para a build.
  function show(response) {
    TreeModel.load(response);
    summary.classList.remove('pior');
    summary.textContent = `${state.nodes.length.toLocaleString('pt-BR')} passivas desenhadas de ${state.totalNodes.toLocaleString('pt-BR')}. Na sua build: ${state.allocated}. Árvore ${state.version.replace('_', ',')}.`;
    TreeDetails.show(state.selected);
    pedirDesenho();
  }

  function loading() {
    if (!state.loaded) summary.textContent = 'Desenhando a árvore...';
  }

  function error(texto) {
    summary.classList.add('pior');
    summary.textContent = texto;
  }

  // Chamado quando a aba aparece: a tela já tem tamanho e o desenho pode ser pedido.
  function appear() {
    TreeCanvas.measure();
    pedirDesenho();
  }

  // O nó mais perto do clique, dentro de 8 pixels, na posição que está na tela agora.
  function nodeAt(px, py) {
    let melhor = null, menor = 8;
    for (const n of state.nodes) {
      const p = TreeCanvas.screenOf(n);
      if (!p) return null;
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < menor) { menor = d; melhor = n; }
    }
    return melhor;
  }

  // ---- mouse ----
  canvas.addEventListener('pointerdown', ev => {
    drag = { x: ev.clientX, y: ev.clientY, andou: false };
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener('pointermove', ev => {
    if (!drag) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!drag.andou && Math.hypot(dx, dy) <= 4) return;
    drag.andou = true;
    drag.x = ev.clientX; drag.y = ev.clientY;
    TreeViewport.pan(dx, dy);
    mudou();
  });
  canvas.addEventListener('pointerup', ev => {
    const andou = drag?.andou;
    drag = null;
    if (!andou) TreeDetails.show(nodeAt(ev.offsetX, ev.offsetY));
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', ev => {
    ev.preventDefault();
    // Trackpad manda muitos pequenos movimentos: junta até passar um limite e só então muda um nível.
    wheelAcc += ev.deltaY;
    if (Math.abs(wheelAcc) < 40) return;
    const sentido = wheelAcc < 0 ? 1 : -1;
    wheelAcc = 0;
    zoomBy(sentido, ev.offsetX, ev.offsetY);
  }, { passive: false });

  // ---- teclado: setas movem, + e - dão zoom, 0 mostra tudo ----
  canvas.addEventListener('keydown', ev => {
    const passo = 40;
    const setas = { ArrowLeft: [passo, 0], ArrowRight: [-passo, 0], ArrowUp: [0, passo], ArrowDown: [0, -passo] };
    if (setas[ev.key]) TreeViewport.pan(setas[ev.key][0], setas[ev.key][1]);
    else if (ev.key === '+' || ev.key === '=') zoomBy(1);
    else if (ev.key === '-') zoomBy(-1);
    else if (ev.key === '0') { fitAll(); }
    else return;
    ev.preventDefault();
    if (setas[ev.key]) mudou();
  });

  // ---- botões e tamanho ----
  Dom.byId('arvoreMais').onclick = () => zoomBy(1);
  Dom.byId('arvoreMenos').onclick = () => zoomBy(-1);
  Dom.byId('arvoreTudo').onclick = fitAll;
  new ResizeObserver(() => {
    TreeCanvas.measure();
    pedirDesenho();
    TreeCanvas.requestDraw();
  }).observe(canvas);

  TreeArt.init(TreeCanvas.requestDraw);
  TreeDetails.show(null);

  return { show, loading, error, appear };
})();
