'use strict';
// Árvore de passivas, parte 6: a peça que o app usa. Junta modelo, imagens, vista, desenho e ficha,
// e responde ao mouse, ao teclado e aos botões de zoom. Quem pede a árvore e troca a build é o app.js.
const Tree = (() => {
  const { state } = TreeModel;
  const canvas = TreeCanvas.canvas;
  const { v } = TreeViewport;
  const summary = Dom.byId('arvoreResumo');
  let drag = null;

  function fitAll() {
    TreeViewport.fitAll();
    TreeCanvas.requestDraw();
  }

  function zoomBy(f, px, py) {
    TreeViewport.zoom(f, px, py);
    TreeCanvas.requestDraw();
  }

  // Desenha a árvore que o motor mandou para a build.
  function show(response, build) {
    TreeModel.load(response, build);
    TreeArt.attach(state.nodes);
    TreeArt.startIcons();
    // Retrato: a ascendência da build, ou a classe se não tiver ascendência.
    TreeArt.loadPortrait(build.ascendencia && build.ascendencia !== 'None' ? build.ascendencia : build.classe);
    summary.classList.remove('pior');
    summary.textContent = `${state.nodes.length.toLocaleString('pt-BR')} passivas desenhadas de ${state.totalNodes.toLocaleString('pt-BR')}. Na sua build: ${state.allocated}. Árvore ${state.version.replace('_', ',')}.`;
    TreeDetails.show(state.selected);
    TreeCanvas.requestDraw();
  }

  function loading() {
    if (!state.loaded) summary.textContent = 'Desenhando a árvore...';
  }

  function error(texto) {
    summary.classList.add('pior');
    summary.textContent = texto;
  }

  // Chamado quando a aba aparece: a tela já tem tamanho e pode ser ajustada.
  function appear() {
    TreeCanvas.measure();
    if (TreeViewport.isFitNeeded()) fitAll(); else TreeCanvas.requestDraw();
  }

  // O nó mais perto do clique, dentro de 8 pixels.
  function nodeAt(px, py) {
    let melhor = null, menor = 8;
    for (const n of state.nodes) {
      const d = Math.hypot(n.x * v.k + v.x - px, n.y * v.k + v.y - py);
      if (d < menor) { menor = d; melhor = n; }
    }
    return melhor;
  }

  // ---- mouse ----
  canvas.addEventListener('pointerdown', ev => {
    drag = { x: ev.clientX, y: ev.clientY, ox: v.x, oy: v.y, andou: false };
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener('pointermove', ev => {
    if (!drag) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.andou = true;
    if (drag.andou) { TreeViewport.moveTo(drag.ox + dx, drag.oy + dy); TreeCanvas.requestDraw(); }
  });
  canvas.addEventListener('pointerup', ev => {
    const andou = drag?.andou;
    drag = null;
    if (!andou) TreeDetails.show(nodeAt(ev.offsetX, ev.offsetY));
  });
  canvas.addEventListener('wheel', ev => {
    ev.preventDefault();
    zoomBy(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev.offsetX, ev.offsetY);
  }, { passive: false });

  // ---- teclado: setas movem, + e - dão zoom, 0 mostra tudo ----
  canvas.addEventListener('keydown', ev => {
    const passo = 40, setas = { ArrowLeft: [passo, 0], ArrowRight: [-passo, 0], ArrowUp: [0, passo], ArrowDown: [0, -passo] };
    if (setas[ev.key]) TreeViewport.pan(setas[ev.key][0], setas[ev.key][1]);
    else if (ev.key === '+' || ev.key === '=') zoomBy(1.25);
    else if (ev.key === '-') zoomBy(1 / 1.25);
    else if (ev.key === '0') fitAll();
    else return;
    ev.preventDefault();
    TreeCanvas.requestDraw();
  });

  // ---- botões e tamanho ----
  Dom.byId('arvoreMais').onclick = () => zoomBy(1.25);
  Dom.byId('arvoreMenos').onclick = () => zoomBy(1 / 1.25);
  Dom.byId('arvoreTudo').onclick = fitAll;
  new ResizeObserver(() => {
    TreeCanvas.measure();
    if (TreeViewport.isFitNeeded()) fitAll(); else TreeCanvas.requestDraw();
  }).observe(canvas);

  TreeArt.init(TreeCanvas.requestDraw);
  TreeDetails.show(null);

  return { show, loading, error, appear };
})();
