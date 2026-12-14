'use strict';
// Equipment: the grid of the build's slots and the panel of the chosen item (swap, edit or paste).
const Items = (() => {
  const { h } = Dom;
  const byId = Dom.byId;
  const FILES = [['Frascos e charms', e => /^(Flask|Charm)/.test(e.slot)], ['Joias', e => e.jewel], ['Outros', () => true]];
  // "Name, Base type": the base type is the last part after a comma
  const splitName = item => item.name.split(/, (?=[^,]*$)/);

  function render() {
    const now = State.current;
    const body = now.items.filter(e => BODY_SLOTS.includes(e.slot));
    let rest = now.items.filter(e => !BODY_SLOTS.includes(e.slot));
    byId('slots').replaceChildren(h('div', { class: 'body' }, body.map(slotButton)), ...FILES.flatMap(([title, belongs]) => {
      const mine = rest.filter(belongs);
      rest = rest.filter(e => !belongs(e));
      return mine.length ? [h('h3', {}, title), h('div', { class: 'row' }, mine.map(slotButton))] : [];
    }));

    const e = now.items.find(x => x.slot === State.slot) ?? now.items[0], it = e.item, name = slotName(e.label);
    const options = e.options.filter(o => o.id !== it?.id);
    const modeButton = (m, text) => h('button', { id: 'mode-' + m, 'aria-expanded': String(State.mode === m), onclick: () => { State.mode = State.mode === m ? '' : m; render(); byId('itemText')?.focus(); } }, text);
    byId('item').replaceChildren(
      h('small', {}, name),
      h('h3', { class: it && 'r-' + it.rarity }, it ? splitName(it)[0] : 'Nenhum item aqui'),
      h('p', { class: 'hint' }, it && splitName(it)[1]),
      h('ul', { class: 'lines' }, it && it.lines.map(Dom.statLine)),
      h('div', { class: 'modes' }, (it || options.length > 0) && modeButton('swap', 'Trocar ou tirar'), it && modeButton('edit', 'Editar'), modeButton('paste', 'Colar outro item')),
      State.mode === 'swap' ? swapPanel(e, name, options) : State.mode ? textPanel(e, name) : '');
  }

  function slotButton(e) {
    const [name, base] = e.item ? splitName(e.item) : ['Vazio'];
    return h('button', { 'data-slot': e.slot, 'aria-pressed': String(e.slot === State.slot), title: e.item?.name, onclick: () => { State.slot = e.slot; State.mode = ''; render(); } },
      h('small', {}, slotName(e.label)), h('span', { class: e.item ? 'r-' + e.item.rarity : 'empty' }, name), base && h('small', {}, base));
  }

  function swapPanel(e, name, options) {
    const swap = (id, phrase) => () => Build.change(phrase, 'item_swap', { slot: e.slot, id });
    return h('div', { class: 'action' },
      h('p', { class: 'hint' }, options.length ? 'Itens desta build que servem aqui. Clique para usar e comparar.' : 'Esta build não tem outro item que sirva aqui.'),
      options.map(o => h('button', { onclick: swap(o.id, `${name}: trocado por ${o.name}`) }, o.name)),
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
