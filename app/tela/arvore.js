'use strict';
// Árvore de passivas: desenha o que o motor manda no pedido `arvore`.
// Só desenha e lê. Quem pede a árvore e troca a build é o app.js.
const Arvore = (() => {
  const $ = id => document.getElementById(id);
  const tela = $('arvoreTela'), ctx = tela.getContext('2d');
  const detalhe = $('arvoreDetalhe'), resumo = $('arvoreResumo');
  const BASE = 'arvore/';

  // Como o PoB desenha: tamanho do ícone em unidades da árvore (PassiveTree.lua, GetNodeTargetSize, escala 1).
  const NOME_TIPO = { Normal: 'Passiva pequena', Notable: 'Notável', Keystone: 'Chave', Socket: 'Espaço de joia', ClassStart: 'Início de classe', AscendClassStart: 'Início de ascendência' };
  const RAIO = { Normal: 2.2, Notable: 4.5, Keystone: 6.5, Socket: 4.5, ClassStart: 7, AscendClassStart: 6 };
  const TAMANHO = { Normal: 37, Notable: 54, Keystone: 82, Socket: 76, ClassStart: 37, AscendClassStart: 8 };
  const COR = { livre: '#5d6573', alocado: '#63beff', inicio: '#e0a14a', ligLivre: '#2a2e36', ligAlocado: '#b0a080', escolhido: '#ece9e2' };
  // Arte por tipo: a primeira folha que tiver o ícone vence. Nó livre usa a versão cinza ("skills-disabled_").
  const ORDEM = {
    Normal: ['skills_64_64', 'skills_128_128', 'skills_176_176', 'skills_172_172'],
    Notable: ['skills_128_128', 'skills_64_64', 'skills_176_176', 'skills_172_172'],
    Keystone: ['skills_128_128', 'legion_128_128', 'skills_64_64'],
    Socket: ['skills_172_172', 'skills_176_176', 'skills_128_128', 'skills_64_64'],
    ClassStart: ['skills_64_64', 'skills_128_128'],
    AscendClassStart: ['skills_64_64', 'skills_128_128'],
  };

  let dados = null;   // a última resposta do motor para a árvore
  let nos = [], ligacoes = [], porId = new Map(), limites = null, versao = '', totalNos = 0, alocados = 0;
  let escolhido = null, retrato = null, nomeRetrato = '', iconesEm = null, ladoRetrato = 8500;
  // molduras do PoB (teste): nome do motor -> imagem
  const molduraImg = {};
  for (const nome of ['PSSkillFrame', 'PSSkillFrameActive', 'PSSkillFrameHighlighted', 'NotableFrameAllocated', 'NotableFrameCanAllocate', 'NotableFrameUnallocated', 'KeystoneFrameAllocated', 'KeystoneFrameCanAllocate', 'KeystoneFrameUnallocated', 'JewelFrameAllocated', 'JewelFrameCanAllocate', 'JewelFrameUnallocated']) {
    const img = new Image();
    img.onload = () => pedirQuadro();
    img.src = BASE + 'molduras/moldura-' + nome + '.png';
    molduraImg[nome] = img;
  }
  // anel de fundo da classe (PoB: BGTree inativo e BGTreeActive girado para a classe), lado 4000
  let ladoAnel = 4000, anguloAnel = null;
  const anel = { fundo: new Image(), ativo: new Image() };
  anel.fundo.onload = () => pedirQuadro();
  anel.fundo.src = BASE + 'anel/anel-BGTree.png';
  anel.ativo.onload = () => pedirQuadro();
  anel.ativo.src = BASE + 'anel/anel-BGTreeActive.png';
  const icones = { indice: null, imgs: {}, pronto: false };
  const v = { x: 0, y: 0, k: 1 };   // deslocamento e escala: tela = mundo * k + x
  let W = 0, H = 0, dpr = 1, quadro = 0, precisaAjustar = true, arrasto = null;

  const inicio = n => n.tipo === 'ClassStart' || n.tipo === 'AscendClassStart';
  const numero = n => n.toLocaleString('pt-BR');
  const pedirQuadro = () => { if (!quadro) quadro = requestAnimationFrame(desenhar); };

  // ---- arte: ícones copiados do jogo (origem em arvore/icones/indice.json) e retrato da classe ----
  function arteDe(n) {
    const ic = icones.indice.nos[n.id];
    const achados = ic && icones.indice.icones[ic];
    if (!achados) return null;
    for (const base of ORDEM[n.tipo] ?? ORDEM.Normal) {
      for (const chave of [n.alocada ? base : base.replace('skills_', 'skills-disabled_'), base]) {
        const pos = achados[chave], img = icones.imgs[chave];
        if (pos && img) return { img, sx: pos.x, sy: pos.y, lado: icones.indice.folhas[chave].celula };
      }
    }
    return null;
  }
  function atribuirArte() {
    if (icones.pronto) for (const n of nos) n.arte = arteDe(n);
  }
  function iniciarIcones() {
    if (iconesEm) return;
    iconesEm = fetch(BASE + 'icones/indice.json')
      .then(r => { if (!r.ok) throw new Error('indice ' + r.status); return r.json(); })
      .then(ix => {
        icones.indice = ix;
        return Promise.all(Object.entries(ix.folhas).map(([chave, f]) => new Promise((ok, falha) => {
          const img = new Image();
          img.onload = () => { icones.imgs[chave] = img; ok(); };
          img.onerror = () => falha(new Error(f.arquivo));
          img.src = BASE + 'icones/' + f.arquivo;
        })));
      })
      .then(() => { icones.pronto = true; atribuirArte(); pedirQuadro(); })
      .catch(e => console.warn('Ícones não carregaram:', e.message));
  }
  function carregarRetrato(nome) {
    if (!nome || nome === nomeRetrato) return;
    nomeRetrato = nome;
    retrato = null;
    const img = new Image();
    img.onload = () => { if (nomeRetrato === nome) { retrato = img; pedirQuadro(); } };
    img.onerror = () => console.warn('Retrato não carregou:', nome);
    img.src = BASE + 'classes/classe-' + nome.replace(/ /g, '-') + '.png';
  }

  // ---- dados: o que vem do motor vira nós, ligações e contagens ----
  // Só o que o PoB desenha: nós "oculta" e enfeites (OnlyImage) ficam de fora.
  function mostrar(r, build) {
    const primeira = !dados;
    nos = r.nos.filter(n => !n.oculta && n.tipo !== 'OnlyImage');
    { const f = (r.fundos || []).find(f => f.classe === build.classe); ladoRetrato = f ? f.lado : 8500; ladoAnel = f ? f.anel : 4000; }
    { const c = (r.raiz || []).find(c => c.classe === build.classe); const ini = c && r.nos.find(n => n.id === c.id);
      anguloAnel = ini ? Math.atan2(ini.x, -ini.y) : null; }
    porId = new Map(nos.map(n => [n.id, n]));
    ligacoes = [];
    for (const [ia, ib] of r.ligacoes) {
      const a = porId.get(ia), b = porId.get(ib);
      if (!a || !b || inicio(a) || inicio(b)) continue;
      if (a.ascendencia && b.ascendencia && a.ascendencia !== b.ascendencia) continue;
      ligacoes.push([a, b]);
    }
    alocados = nos.filter(n => n.alocada).length;
    limites = r.limites;
    versao = r.versao;
    totalNos = r.total.nos;
    escolhido = (escolhido && porId.get(escolhido.id)) || null;
    atribuirArte();
    iniciarIcones();
    // Retrato: a ascendência da build, ou a classe se não tiver ascendência.
    carregarRetrato(build.ascendencia && build.ascendencia !== 'None' ? build.ascendencia : build.classe);
    dados = r;
    if (primeira) precisaAjustar = true;
    resumo.classList.remove('pior');
    resumo.textContent = `${numero(nos.length)} passivas desenhadas de ${numero(totalNos)}. Na sua build: ${alocados}. Árvore ${versao.replace('_', ',')}.`;
    mostrarDetalhe(escolhido);
    pedirQuadro();
  }
  function carregando() {
    if (!dados) resumo.textContent = 'Desenhando a árvore...';
  }
  function erro(texto) {
    resumo.classList.add('pior');
    resumo.textContent = texto;
  }

  // ---- vista: ajustar, zoom e desenho ----
  function verTudo() {
    if (!limites || !W) return;
    const { minX, maxX, minY, maxY } = limites;
    v.k = Math.min(W / (maxX - minX), H / (maxY - minY)) * 0.96;
    v.x = W / 2 - (minX + maxX) / 2 * v.k;
    v.y = H / 2 - (minY + maxY) / 2 * v.k;
    precisaAjustar = false;
    pedirQuadro();
  }
  // Mesmo grupo e mesmo anel: o PoB liga os dois nós com um arco sobre a órbita, não com uma reta.
  // O motor dá o ângulo como x = grupo.x + sen(angulo) * raio e y = grupo.y - cos(angulo) * raio.
  // No canvas, o ângulo é o mesmo menos PI/2 (0 do canvas aponta para a direita).
  function noMesmoAnel(a, b) {
    return !!(a.grupo && b.grupo && a.grupo.x === b.grupo.x && a.grupo.y === b.grupo.y
      && a.orbita === b.orbita && a.raio === b.raio && a.angulo !== undefined && b.angulo !== undefined);
  }
  function desenharArco(a, b, k, dx, dy) {
    const cx = a.grupo.x * k + dx, cy = a.grupo.y * k + dy, r = a.raio * k;
    const ia = a.angulo - Math.PI / 2, ib = b.angulo - Math.PI / 2;
    let giro = ib - ia; // o menor caminho entre os dois ângulos
    while (giro > Math.PI) giro -= 2 * Math.PI;
    while (giro < -Math.PI) giro += 2 * Math.PI;
    ctx.moveTo(cx + r * Math.cos(ia), cy + r * Math.sin(ia));
    ctx.arc(cx, cy, r, ia, ia + giro, giro < 0);
  }
  function zoom(f, px = W / 2, py = H / 2) {
    const k = Math.min(Math.max(v.k * f, 0.01), 2), r = k / v.k;
    v.x = px - (px - v.x) * r;
    v.y = py - (py - v.y) * r;
    v.k = k;
    pedirQuadro();
  }
  function medir() {
    const r = tela.getBoundingClientRect();
    W = r.width; H = r.height; dpr = window.devicePixelRatio || 1;
    tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr);
  }
  new ResizeObserver(() => {
    medir();
    if (precisaAjustar) verTudo(); else pedirQuadro();
  }).observe(tela);

  function desenhar() {
    quadro = 0;
    if (!W || !H || !nos.length) return;
    if (precisaAjustar) verTudo();
    const k = v.k, dx = v.x, dy = v.y;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // retrato da classe: fica por baixo de tudo, como no PoB (512 px, ~1/4 do anel externo)
    if (retrato) {
      const s = ladoRetrato * k;
      ctx.drawImage(retrato, dx - s / 2, dy - s / 2, s, s);
    }
    // anel de fundo: inativo inteiro, e o ativo girado para o início da classe
    if (anel.fundo.naturalWidth) {
      const s = ladoAnel * k;
      ctx.drawImage(anel.fundo, dx - s / 2, dy - s / 2, s, s);
      if (anel.ativo.naturalWidth && anguloAnel !== null) {
        ctx.save(); ctx.translate(dx, dy); ctx.rotate(anguloAnel);
        ctx.drawImage(anel.ativo, -s / 2, -s / 2, s, s); ctx.restore();
      }
    }

    // ligações: primeiro as livres, depois as que a sua build usa
    for (const [cor, usada] of [[COR.ligLivre, false], [COR.ligAlocado, true]]) {
      ctx.strokeStyle = cor;
      ctx.lineWidth = usada ? 2 : 1;
      ctx.beginPath();
      for (const [a, b] of ligacoes) {
        if ((a.alocada && b.alocada) !== usada) continue;
        if (noMesmoAnel(a, b)) { desenharArco(a, b, k, dx, dy); continue; }
        ctx.moveTo(a.x * k + dx, a.y * k + dy);
        ctx.lineTo(b.x * k + dx, b.y * k + dy);
      }
      ctx.stroke();
    }

    // nós: um caminho por cor
    for (const [cor, deQue] of [[COR.livre, n => !n.alocada && !inicio(n)], [COR.alocado, n => n.alocada && !inicio(n)], [COR.inicio, inicio]]) {
      ctx.fillStyle = cor;
      ctx.beginPath();
      for (const n of nos) {
        if (!deQue(n)) continue;
        ctx.moveTo(n.x * k + dx + RAIO[n.tipo], n.y * k + dy);
        ctx.arc(n.x * k + dx, n.y * k + dy, RAIO[n.tipo], 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // ícones só quando o nó já tem pelo menos 4 pixels; antes disso, fica a bolinha
    if (icones.pronto) {
      for (const n of nos) {
        const a = n.arte;
        if (!a) continue;
        const s = TAMANHO[n.tipo] * k;
        if (s < 4) continue;
        const x = n.x * k + dx, y = n.y * k + dy;
        if (x < -s || y < -s || x > W + s || y > H + s) continue;
        ctx.drawImage(a.img, a.sx, a.sy, a.lado, a.lado, x - s / 2, y - s / 2, s, s);
      }
    }

    // molduras: a arte que o PoB põe em cada nó, no tamanho que o motor diz
    for (const n of nos) {
      const m = n.moldura;
      if (!m || !m.tamanho) continue;
      const img = molduraImg[n.alocada ? m.alocada : m.livre];
      if (!img || !img.complete) continue;
      const s = m.tamanho * k;
      if (s < 4) continue;
      const x = n.x * k + dx, y = n.y * k + dy;
      if (x < -s || y < -s || x > W + s || y > H + s) continue;
      ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
    }

    if (escolhido) {
      ctx.strokeStyle = COR.escolhido;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const raio = Math.max(RAIO[escolhido.tipo] + 4, TAMANHO[escolhido.tipo] * k / 2 + 3);
      ctx.arc(escolhido.x * k + dx, escolhido.y * k + dy, raio, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // ---- detalhe do nó: nome, tipo, se está na build e quanto custa ----
  function mostrarDetalhe(n) {
    escolhido = n;
    pedirQuadro();
    if (!n) {
      detalhe.replaceChildren(Object.assign(document.createElement('p'), { className: 'dica', textContent: 'Clique numa passiva para ver o nome e o custo.' }));
      return;
    }
    const el = (tag, texto) => Object.assign(document.createElement(tag), { textContent: texto });
    const custo = n.custo === undefined ? 'sem caminho até a sua build'
      : n.custo === 0 ? 'já na sua build'
      : `${n.custo} ${n.custo === 1 ? 'ponto' : 'pontos'}`;
    const linhas = [['Tipo', NOME_TIPO[n.tipo] ?? n.tipo], ['Na sua build', n.alocada ? 'sim' : 'não'], ['Custo', custo]];
    if (n.ascendencia) linhas.push(['Ascendência', n.ascendencia]);
    const dl = document.createElement('dl');
    dl.append(...linhas.flatMap(([rotulo, texto]) => [el('dt', rotulo), el('dd', texto)]));
    detalhe.replaceChildren(el('h3', n.nome || 'Sem nome'), dl);
  }
  // O nó mais perto do clique, dentro de 8 pixels.
  function noPonto(px, py) {
    let melhor = null, menor = 8;
    for (const n of nos) {
      const d = Math.hypot(n.x * v.k + v.x - px, n.y * v.k + v.y - py);
      if (d < menor) { menor = d; melhor = n; }
    }
    return melhor;
  }

  // ---- mouse ----
  tela.addEventListener('pointerdown', ev => {
    arrasto = { x: ev.clientX, y: ev.clientY, ox: v.x, oy: v.y, andou: false };
    tela.setPointerCapture(ev.pointerId);
  });
  tela.addEventListener('pointermove', ev => {
    if (!arrasto) return;
    const dx = ev.clientX - arrasto.x, dy = ev.clientY - arrasto.y;
    if (Math.hypot(dx, dy) > 4) arrasto.andou = true;
    if (arrasto.andou) { v.x = arrasto.ox + dx; v.y = arrasto.oy + dy; pedirQuadro(); }
  });
  tela.addEventListener('pointerup', ev => {
    const andou = arrasto?.andou;
    arrasto = null;
    if (!andou) mostrarDetalhe(noPonto(ev.offsetX, ev.offsetY));
  });
  tela.addEventListener('wheel', ev => {
    ev.preventDefault();
    zoom(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev.offsetX, ev.offsetY);
  }, { passive: false });

  // ---- teclado: setas movem, + e - dão zoom, 0 mostra tudo ----
  tela.addEventListener('keydown', ev => {
    const passo = 40, setas = { ArrowLeft: [passo, 0], ArrowRight: [-passo, 0], ArrowUp: [0, passo], ArrowDown: [0, -passo] };
    if (setas[ev.key]) { v.x += setas[ev.key][0]; v.y += setas[ev.key][1]; }
    else if (ev.key === '+' || ev.key === '=') zoom(1.25);
    else if (ev.key === '-') zoom(1 / 1.25);
    else if (ev.key === '0') verTudo();
    else return;
    ev.preventDefault();
    pedirQuadro();
  });

  $('arvoreMais').onclick = () => zoom(1.25);
  $('arvoreMenos').onclick = () => zoom(1 / 1.25);
  $('arvoreTudo').onclick = verTudo;

  // Chamado quando a aba aparece: a tela já tem tamanho e pode ser ajustada.
  function aparecer() {
    medir();
    if (precisaAjustar) verTudo(); else pedirQuadro();
  }
  mostrarDetalhe(null);
  return { mostrar, carregando, erro, aparecer };
})();
