'use strict';
// Árvore de passivas, parte 2: imagens. Molduras, anel de fundo, ícones copiados do jogo e retrato da classe.
// Cada imagem que chega pede um novo desenho. Nada aqui desenha na tela.
const TreeArt = (() => {
  const BASE = 'tree/';
  const FRAME_NAMES = ['PSSkillFrame', 'PSSkillFrameActive', 'PSSkillFrameHighlighted', 'NotableFrameAllocated', 'NotableFrameCanAllocate', 'NotableFrameUnallocated', 'KeystoneFrameAllocated', 'KeystoneFrameCanAllocate', 'KeystoneFrameUnallocated', 'JewelFrameAllocated', 'JewelFrameCanAllocate', 'JewelFrameUnallocated'];

  const frames = {};                                          // nome do motor -> imagem
  const ring = { base: new Image(), active: new Image() };    // anel de fundo da classe
  const icons = { index: null, images: {}, ready: false, loading: null };
  let portrait = null, portraitName = '';
  let redraw = () => {};

  function init(onImage) {
    redraw = onImage;
    for (const nome of FRAME_NAMES) {
      const img = new Image();
      img.onload = redraw;
      img.src = BASE + 'frames/frame-' + nome + '.png';
      frames[nome] = img;
    }
    ring.base.onload = redraw;
    ring.base.src = BASE + 'ring/ring-BGTree.png';
    ring.active.onload = redraw;
    ring.active.src = BASE + 'ring/ring-BGTreeActive.png';
  }

  // Origem do ícone de um nó: a folha e a posição dentro dela. Nó livre usa a versão cinza ("skills-disabled_").
  function iconOf(n) {
    const ic = icons.index.nos[n.id];
    const achados = ic && icons.index.icones[ic];
    if (!achados) return null;
    for (const base of TreeModel.STYLE.iconOrder[n.tipo] ?? TreeModel.STYLE.iconOrder.Normal) {
      for (const chave of [n.alocada ? base : base.replace('skills_', 'skills-disabled_'), base]) {
        const pos = achados[chave], img = icons.images[chave];
        if (pos && img) return { img, sx: pos.x, sy: pos.y, lado: icons.index.folhas[chave].celula };
      }
    }
    return null;
  }

  // Liga o ícone a cada nó, se os ícones já chegaram.
  function attach(nodes) {
    if (icons.ready) for (const n of nodes) n.arte = iconOf(n);
  }

  function startIcons() {
    if (icons.loading) return;
    icons.loading = fetch(BASE + 'icons/index.json')
      .then(r => { if (!r.ok) throw new Error('index ' + r.status); return r.json(); })
      .then(ix => {
        icons.index = ix;
        return Promise.all(Object.entries(ix.folhas).map(([chave, f]) => new Promise((ok, falha) => {
          const img = new Image();
          img.onload = () => { icons.images[chave] = img; ok(); };
          img.onerror = () => falha(new Error(f.arquivo));
          img.src = BASE + 'icons/' + f.arquivo;
        })));
      })
      .then(() => { icons.ready = true; attach(TreeModel.state.nodes); redraw(); })
      .catch(e => console.warn('Ícones não carregaram:', e.message));
  }

  function loadPortrait(nome) {
    if (!nome || nome === portraitName) return;
    portraitName = nome;
    portrait = null;
    const img = new Image();
    img.onload = () => { if (portraitName === nome) { portrait = img; redraw(); } };
    img.onerror = () => console.warn('Retrato não carregou:', nome);
    img.src = BASE + 'classes/class-' + nome.replace(/ /g, '-') + '.png';
  }

  return {
    init, attach, startIcons, loadPortrait,
    frames, ring,
    portrait: () => portrait,
    iconsReady: () => icons.ready,
  };
})();
