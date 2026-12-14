'use strict';
// Equipment: the grid of the build's slots and the panel of the chosen item (swap, edit or paste).
const Items = (() => {
  const { h } = Dom;
  const byId = Dom.byId;
  const FILES = [['Frascos e charms', e => /^(Flask|Charm)/.test(e.slot)], ['Joias', e => e.jewel], ['Outros', () => true]];
  // "Name, Base type": the base type is the last part after a comma
  const splitName = item => item.name.split(/, (?=[^,]*$)/);

  function artwork(item, detail = false, compact = false) {
    const frame = h('span', { class: 'item-art' + (detail ? ' item-art-large' : '') + (compact ? ' item-art-small' : ''), 'aria-hidden': 'true' });
    if (!item) { frame.append(h('span', { class: 'slot-empty' }, '◇')); return frame; }
    const fallback = h('span', { class: 'art-missing' }, 'Carregando imagem…');
    frame.append(fallback);
    Catalog.equipmentImage(item).then(result => {
      if (!result) { fallback.textContent = 'Sem imagem'; return; }
      const image = h('img', { src: result.path, alt: '', draggable: 'false', loading: 'lazy',
        onerror: () => { image.remove(); fallback.hidden = false; fallback.textContent = 'Sem imagem'; } });
      image.addEventListener('load', () => { fallback.hidden = true; });
      frame.append(image);
      if (result.baseImage) frame.title = 'Imagem da base: ' + result.source;
    }).catch(() => { fallback.textContent = 'Imagem indisponível'; });
    return frame;
  }

  function render() {
    const now = State.current;
    const body = now.items.filter(e => BODY_SLOTS.includes(e.slot));
    let rest = now.items.filter(e => !BODY_SLOTS.includes(e.slot));
    byId('slots').replaceChildren(
      h('div', { class: 'equipment-heading' }, h('small', {}, 'SEU PERSONAGEM'), h('h2', {}, 'Equipamento'),
        h('p', { class: 'hint' }, 'Escolha um item para ver os detalhes e comparar.')),
      h('div', { class: 'equipment-board' }, h('div', { class: 'body' }, body.map(slotButton))), ...FILES.flatMap(([title, belongs]) => {
      const mine = rest.filter(belongs);
      rest = rest.filter(e => !belongs(e));
      return mine.length ? [h('h3', {}, title), h('div', { class: 'row' }, mine.map(slotButton))] : [];
    }));

    const e = now.items.find(x => x.slot === State.slot) ?? now.items[0];
    if (!e) { byId('item').replaceChildren(h('p', {}, 'Esta build não tem espaços de equipamento.')); return; }
    const it = e.item, name = slotName(e.label);
    const accessory = /^(Ring |Amulet$)/.test(e.slot);
    const options = e.options.filter(o => o.id !== it?.id);
    const renderMode = () => {
      for (const mode of ['swap', 'edit', 'paste']) {
        byId('mode-' + mode)?.setAttribute('aria-expanded', String(State.mode === mode));
      }
      byId('item-action').replaceChildren(
        State.mode === 'swap' ? swapPanel(e, name, options) : State.mode ? textPanel(e, name) : '');
    };
    const modeButton = (m, text) => h('button', { id: 'mode-' + m, 'aria-expanded': String(State.mode === m), 'aria-controls': 'item-action', onclick: () => { State.mode = State.mode === m ? '' : m; renderMode(); byId('itemText')?.focus(); } }, text);
    byId('item').replaceChildren(
      h('div', { class: 'item-heading ' + (it ? 'r-' + it.rarity : '') },
        h('small', {}, name), h('h3', {}, it ? splitName(it)[0] : 'Nenhum item aqui'),
        h('p', { class: 'hint' }, it && (it.baseName ?? splitName(it)[1]))),
      h('div', { class: 'item-showcase' + (accessory ? ' item-showcase-small' : '') }, artwork(it, true, accessory)),
      h('ul', { class: 'lines item-modifiers' }, it ? it.lines.map(Dom.statLine) : h('li', { class: 'hint' }, 'Este espaço está vazio. Cole um item para equipar.')),
      h('div', { class: 'modes' }, (it || options.length > 0) && modeButton('swap', 'Trocar ou tirar'), it && modeButton('edit', 'Editar'), modeButton('paste', 'Colar outro item')),
      h('div', { id: 'item-action' }));
    renderMode();
  }

  function slotButton(e) {
    const [name, base] = e.item ? splitName(e.item) : ['Vazio'];
    return h('button', { class: 'equipment-slot ' + (e.item ? 'rarity-' + e.item.rarity.toLowerCase() : 'is-empty'),
      'data-slot': e.slot, 'aria-label': `${slotName(e.label)}: ${e.item?.name ?? 'Vazio'}`,
      'aria-pressed': String(e.slot === State.slot), title: `${slotName(e.label)}: ${e.item?.name ?? 'Vazio'}`, onclick: () => { State.slot = e.slot; State.mode = ''; render(); } },
      h('small', { class: 'slot-label' }, slotName(e.label)), artwork(e.item),
      h('span', { class: 'slot-item-name ' + (e.item ? 'r-' + e.item.rarity : 'empty') }, name),
      base && h('small', { class: 'slot-base-name' }, base));
  }

  function swapPanel(e, name, options) {
    const swap = (id, phrase) => () => Build.change(phrase, 'item_swap', { slot: e.slot, id });
    return h('div', { class: 'action' },
      h('p', { class: 'hint' }, options.length ? 'Itens desta build que servem aqui. Clique para usar e comparar.' : 'Esta build não tem outro item que sirva aqui.'),
      options.map(o => h('button', { class: 'item-option', onclick: swap(o.id, `${name}: trocado por ${o.name}`) }, artwork(o), h('span', {}, o.name))),
      e.item && h('button', { onclick: swap(0, `${name}: sem item`) }, 'Tirar e deixar vazio'));
  }

  function textPanel(e, name) {
    const pasting = State.mode === 'paste', it = e.item;
    const area = h('textarea', { id: 'itemText', spellcheck: 'false', 'aria-label': 'Texto do item' });
    area.value = pasting ? '' : it.text;
    const apply = () => {
      const t = area.value.trim();
      if (!t) return Dom.notice('Cole o texto do item primeiro.', true);
      if (!pasting && t === it.text.trim()) return Dom.notice('O texto do item está igual. Mude alguma linha primeiro.', true);
      Build.change(r => `${name}: ${r.items.find(x => x.slot === e.slot).item.name} ${pasting ? 'colado' : 'editado'}`, 'item_text', { slot: e.slot, text: t, newItem: pasting });
    };
    return h('div', { class: 'action' },
      h('p', { class: 'hint' }, pasting ? 'Cole o texto copiado do jogo em inglês ou exportado do Path of Building.' : 'Mude os números ou as linhas, em inglês. Se apagar ou criar um modificador implícito, acerte também o número em Implicits.'),
      area,
      h('button', { id: 'apply', class: 'strong', onclick: apply }, 'Usar e comparar'));
  }

  return { render };
})();
