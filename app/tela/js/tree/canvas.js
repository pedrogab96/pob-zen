'use strict';
// Árvore de passivas, parte 4: o desenho no canvas, uma camada por vez (de baixo para cima).
const TreeCanvas = (() => {
  const canvas = Dom.byId('arvoreTela');
  const ctx = canvas.getContext('2d');
  const { STYLE, state } = TreeModel;
  let dpr = 1, frame = 0;

  // Pede um desenho só uma vez por quadro.
  function requestDraw() { if (!frame) frame = requestAnimationFrame(draw); }

  // Lê o tamanho do canvas na tela e acerta a resolução (com a densidade da tela).
  function measure() {
    const r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    TreeViewport.resize(r.width, r.height);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
  }

  // Retrato da classe: fica por baixo de tudo, como no PoB.
  function drawPortrait({ k, dx, dy }) {
    const portrait = TreeArt.portrait();
    if (!portrait) return;
    const s = state.portraitSize * k;
    ctx.drawImage(portrait, dx - s / 2, dy - s / 2, s, s);
  }

  // Anel de fundo: inativo inteiro, e o ativo girado para o início da classe.
  function drawRing({ k, dx, dy }) {
    const { base, active } = TreeArt.ring;
    if (!base.naturalWidth) return;
    const s = state.ringSize * k;
    ctx.drawImage(base, dx - s / 2, dy - s / 2, s, s);
    if (active.naturalWidth && state.ringAngle !== null) {
      ctx.save(); ctx.translate(dx, dy); ctx.rotate(state.ringAngle);
      ctx.drawImage(active, -s / 2, -s / 2, s, s); ctx.restore();
    }
  }

  // Mesmo grupo e mesmo anel: o PoB liga os dois nós com um arco sobre a órbita, não com uma reta.
  // O motor dá o ângulo como x = grupo.x + sen(angulo) * raio e y = grupo.y - cos(angulo) * raio.
  // No canvas, o ângulo é o mesmo menos PI/2 (0 do canvas aponta para a direita).
  function sameOrbit(a, b) {
    return !!(a.grupo && b.grupo && a.grupo.x === b.grupo.x && a.grupo.y === b.grupo.y
      && a.orbita === b.orbita && a.raio === b.raio && a.angulo !== undefined && b.angulo !== undefined);
  }
  function addArc(a, b, k, dx, dy) {
    const cx = a.grupo.x * k + dx, cy = a.grupo.y * k + dy, r = a.raio * k;
    const ia = a.angulo - Math.PI / 2, ib = b.angulo - Math.PI / 2;
    let giro = ib - ia; // o menor caminho entre os dois ângulos
    while (giro > Math.PI) giro -= 2 * Math.PI;
    while (giro < -Math.PI) giro += 2 * Math.PI;
    ctx.moveTo(cx + r * Math.cos(ia), cy + r * Math.sin(ia));
    ctx.arc(cx, cy, r, ia, ia + giro, giro < 0);
  }

  // Ligações: primeiro as livres, depois as que a sua build usa.
  function drawLinks({ k, dx, dy }) {
    for (const [cor, usada] of [[STYLE.color.linkFree, false], [STYLE.color.linkAllocated, true]]) {
      ctx.strokeStyle = cor;
      ctx.lineWidth = usada ? 2 : 1;
      ctx.beginPath();
      for (const [a, b] of state.links) {
        if ((a.alocada && b.alocada) !== usada) continue;
        if (sameOrbit(a, b)) { addArc(a, b, k, dx, dy); continue; }
        ctx.moveTo(a.x * k + dx, a.y * k + dy);
        ctx.lineTo(b.x * k + dx, b.y * k + dy);
      }
      ctx.stroke();
    }
  }

  // Nós: um caminho por cor.
  function drawNodes({ k, dx, dy }) {
    const groups = [
      [STYLE.color.free, n => !n.alocada && !TreeModel.isStart(n)],
      [STYLE.color.allocated, n => n.alocada && !TreeModel.isStart(n)],
      [STYLE.color.start, TreeModel.isStart],
    ];
    for (const [cor, pertence] of groups) {
      ctx.fillStyle = cor;
      ctx.beginPath();
      for (const n of state.nodes) {
        if (!pertence(n)) continue;
        const r = STYLE.radius[n.tipo];
        ctx.moveTo(n.x * k + dx + r, n.y * k + dy);
        ctx.arc(n.x * k + dx, n.y * k + dy, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  // Ícones só quando o nó já tem pelo menos 4 pixels; antes disso, fica a bolinha.
  function drawIcons({ k, dx, dy, width: W, height: H }) {
    if (!TreeArt.iconsReady()) return;
    for (const n of state.nodes) {
      const a = n.arte;
      if (!a) continue;
      const s = STYLE.size[n.tipo] * k;
      if (s < 4) continue;
      const x = n.x * k + dx, y = n.y * k + dy;
      if (x < -s || y < -s || x > W + s || y > H + s) continue;
      ctx.drawImage(a.img, a.sx, a.sy, a.lado, a.lado, x - s / 2, y - s / 2, s, s);
    }
  }

  // Molduras: a arte que o PoB põe em cada nó, no tamanho que o motor diz.
  function drawFrames({ k, dx, dy, width: W, height: H }) {
    for (const n of state.nodes) {
      const m = n.moldura;
      if (!m || !m.tamanho) continue;
      const img = TreeArt.frames[n.alocada ? m.alocada : m.livre];
      if (!img || !img.complete) continue;
      const s = m.tamanho * k;
      if (s < 4) continue;
      const x = n.x * k + dx, y = n.y * k + dy;
      if (x < -s || y < -s || x > W + s || y > H + s) continue;
      ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
    }
  }

  // Anel em volta do nó escolhido.
  function drawSelected({ k, dx, dy }) {
    const n = state.selected;
    if (!n) return;
    ctx.strokeStyle = STYLE.color.chosen;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const raio = Math.max(STYLE.radius[n.tipo] + 4, STYLE.size[n.tipo] * k / 2 + 3);
    ctx.arc(n.x * k + dx, n.y * k + dy, raio, 0, Math.PI * 2);
    ctx.stroke();
  }

  function draw() {
    frame = 0;
    const { width: W, height: H } = TreeViewport.size();
    if (!W || !H || !state.nodes.length) return;
    if (TreeViewport.isFitNeeded()) TreeViewport.fitAll();
    const { k, x: dx, y: dy } = TreeViewport.v;
    const view = { k, dx, dy, width: W, height: H };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawPortrait(view);
    drawRing(view);
    drawLinks(view);
    drawNodes(view);
    drawIcons(view);
    drawFrames(view);
    drawSelected(view);
  }

  return { requestDraw, measure, canvas };
})();
