'use strict';
// Árvore de passivas, parte 4: repete no canvas a lista de desenho que o próprio PoB fez (pedido arvore_desenho), na mesma ordem.
// Imagens, quadrados com textura e retângulos; o texto da árvore não entra. O anel do nó escolhido é da tela.
// Enquanto o motor não devolve o desenho da vista nova, a lista antiga é ajustada para a vista atual (zoom e arraste ficam suaves).
const TreeCanvas = (() => {
  const canvas = Dom.byId('arvoreTela');
  const ctx = canvas.getContext('2d');
  const { state } = TreeModel;
  let dpr = 1, frame = 0;
  let ops = [], arquivos = [];
  let base = null;             // { nivel, vista: {k,x,y} } do último desenho que o motor devolveu
  const tingidas = new Map();  // arquivo + cor -> textura já tingida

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

  // A lista nova que o motor mandou, e o pedido que a gerou.
  function set(r, pedido) { ops = r.ops; arquivos = r.arquivos; base = { nivel: pedido.nivel, vista: r.vista }; requestDraw(); }

  // Como a vista atual se compara com a do desenho: escala f e deslocamento (tx, ty), em pixels da tela.
  // Com a mesma vista, f é 1 e o deslocamento é zero.
  function mapa() {
    const p = TreeViewport.view(), { width: W, height: H } = TreeViewport.size();
    const f = 1.2 ** (p.nivel - base.nivel);
    return { f, tx: p.x + W / 2 - f * base.vista.x, ty: p.y + H / 2 - f * base.vista.y };
  }

  // Onde um nó aparece agora na tela (usado no clique).
  function screenOf(n) {
    if (!base) return null;
    const { f, tx, ty } = mapa(), { k, x, y } = base.vista;
    return { x: f * (n.x * k + x) + tx, y: f * (n.y * k + y) + ty };
  }

  const byte = x => Math.min(255, Math.max(0, Math.round(x * 255)));
  const cor = c => `rgba(${byte(c[0])}, ${byte(c[1])}, ${byte(c[2])}, ${c[3]})`;
  const branca = c => c[0] === 1 && c[1] === 1 && c[2] === 1;

  // A textura com a cor da chamada: o PoB tinge as imagens com SetDrawColor. A cor é multiplicada e o alfa fica o da imagem.
  function tingida(chave, img, c) {
    const id = chave + '|' + c.join();
    let t = tingidas.get(id);
    if (t) return t;
    t = document.createElement('canvas');
    t.width = img.naturalWidth; t.height = img.naturalHeight;
    const g = t.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = cor([c[0], c[1], c[2], 1]);
    g.fillRect(0, 0, t.width, t.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(img, 0, 0);
    tingidas.set(id, t);
    return t;
  }

  // Um triângulo com textura: a parte `s` da imagem (em pixels) vai para o triângulo `d` na tela.
  // A transformação afim leva os três pontos da imagem aos três da tela; o recorte deixa só o triângulo.
  function triangulo(img, s, d) {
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

  // Imagem com um pedaço da textura (tc: esquerda, topo, direita, base, em fração da imagem).
  function imagem(o) {
    const chave = arquivos[o.a - 1];
    const img0 = TreeArt.image(chave);
    // complete: naturalWidth já tem valor antes de a imagem estar pronta; desenhar nesse ponto não pinta nada,
    // e a textura tingida ficava guardada como cinza opaco.
    if (!img0.complete || !img0.naturalWidth) return;
    const img = branca(o.c) ? img0 : tingida(chave, img0, o.c);
    const W = img0.naturalWidth, H = img0.naturalHeight;
    let sx = 0, sy = 0, sw = W, sh = H;
    if (o.tc) { sx = o.tc[0] * W; sy = o.tc[1] * H; sw = (o.tc[2] - o.tc[0]) * W; sh = (o.tc[3] - o.tc[1]) * H; }
    if (!sw || !sh) return;
    ctx.globalAlpha = o.c[3];
    ctx.drawImage(img, sx, sy, sw, sh, o.x, o.y, o.w, o.h);
  }

  // Quadrado: com textura, vira dois triângulos; sem textura, é preenchido com a cor.
  function quadrado(o) {
    const p = [[o.p[0], o.p[1]], [o.p[2], o.p[3]], [o.p[4], o.p[5]], [o.p[6], o.p[7]]];
    const chave = o.a !== undefined ? arquivos[o.a - 1] : null;
    const img0 = chave ? TreeArt.image(chave) : null;
    if (!img0 || !img0.complete || !img0.naturalWidth) {
      if (chave) return; // textura ainda não chegou: o desenho de novo vem quando ela carregar
      ctx.globalAlpha = 1;
      ctx.fillStyle = cor(o.c);
      ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(p[i][0], p[i][1]);
      ctx.closePath(); ctx.fill();
      return;
    }
    const img = branca(o.c) ? img0 : tingida(chave, img0, o.c);
    const W = img0.naturalWidth, H = img0.naturalHeight;
    const s = o.tc ? [0, 1, 2, 3].map(i => [o.tc[2 * i] * W, o.tc[2 * i + 1] * H]) : [[0, 0], [W, 0], [W, H], [0, H]];
    ctx.globalAlpha = o.c[3];
    triangulo(img, [s[0], s[1], s[2]], [p[0], p[1], p[2]]);
    triangulo(img, [s[0], s[2], s[3]], [p[0], p[2], p[3]]);
  }

  // Retângulo de cor (sem textura).
  function retangulo(o) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = cor(o.c);
    ctx.fillRect(o.x, o.y, o.w, o.h);
  }

  // O anel em volta do nó escolhido: fica por cima, em pixels da tela.
  function drawSelected() {
    const n = state.selected;
    const p = n && screenOf(n);
    if (!p) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ece9e2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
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
    const { f, tx, ty } = mapa();
    ctx.setTransform(dpr * f, 0, 0, dpr * f, dpr * tx, dpr * ty);
    for (const o of ops) {
      if (o.k === 'i') imagem(o);
      else if (o.k === 'q') quadrado(o);
      else if (o.k === 'r') retangulo(o);
    }
    drawSelected();
  }

  return { requestDraw, measure, set, screenOf, canvas };
})();
