'use strict';
// Equipment: the grid of the build's slots and the panel of the chosen item (swap, edit or paste).
const Items = (() => {
  const { h } = Dom;
  const byId = Dom.byId;
  const FILES = [['Frascos e charms', e => /^(Flask|Charm)/.test(e.slot)], ['Joias', e => e.jewel], ['Outros', () => true]];
  // "Name, Base type": the base type is the last part after a comma
  const splitName = item => item.name.split(/, (?=[^,]*$)/);
  const ROMAN = ['', 'I', 'II', 'III'];
  // "Weapon 1 Swap" sits where "Weapon 1" does
  const baseSlot = slot => slot.replace(/ (Swap|Set 3)$/, '');
  const place = e => slotName(e.label) + (e.weaponSet > 1 ? ` (conjunto ${ROMAN[e.weaponSet]})` : '');

  // Images already found are drawn at once; the "loading" text only shows after a real wait.
  const images = new Map();
  const imageKey = item => [item.name, item.title, item.baseName, item.rarity].join('|');
  const WAIT_MS = 300;
  function artwork(item, detail = false, compact = false) {
    const frame = h('span', { class: 'item-art' + (detail ? ' item-art-large' : '') + (compact ? ' item-art-small' : ''), 'aria-hidden': 'true' });
    if (!item) { frame.append(h('span', { class: 'slot-empty' }, '◇')); return frame; }
    const fallback = h('span', { class: 'art-missing' });
    fallback.hidden = true;
    frame.append(fallback);
    const say = text => { fallback.textContent = text; fallback.hidden = false; };
    const wait = setTimeout(() => say('Carregando imagem…'), WAIT_MS);
    const show = result => {
      clearTimeout(wait);
      if (!result) return say('Sem imagem');
      const image = h('img', { src: result.path, alt: '', draggable: 'false', onerror: () => { image.remove(); say('Sem imagem'); } });
      image.addEventListener('load', () => { fallback.hidden = true; });
      frame.append(image);
      if (result.baseImage) frame.title = 'Imagem da base: ' + result.source;
    };
    const key = imageKey(item);
    if (images.has(key)) show(images.get(key));
    else Catalog.equipmentImage(item).then(result => { images.set(key, result); show(result); }).catch(() => { clearTimeout(wait); say('Imagem indisponível'); });
    return frame;
  }

  // A slot button stays on screen while its item is the same, so its image is not drawn again.
  let buttons = new Map();
  function render() {
    renderSlots();
    renderItem();
  }

  function renderSlots() {
    const now = State.current, next = new Map();
    const slotButton = e => {
      const key = JSON.stringify([e.label, e.weaponSet, e.item && [e.item.id, e.item.name, e.item.baseName, e.item.rarity]]);
      const old = buttons.get(e.slot), node = old?.key === key ? old.node : newSlotButton(e);
      next.set(e.slot, { key, node });
      return node;
    };
    const body = now.items.filter(e => BODY_SLOTS.includes(baseSlot(e.slot)));
    let rest = now.items.filter(e => !BODY_SLOTS.includes(baseSlot(e.slot)));
    byId('slots').replaceChildren(
      h('div', { class: 'equipment-heading' }, h('small', {}, 'SEU PERSONAGEM'), h('h2', {}, 'Equipamento'),
        h('p', { class: 'hint' }, 'Escolha um item para ver os detalhes e comparar.')),
      weaponSets(now),
      h('div', { class: 'equipment-board' }, h('div', { class: 'body' }, body.map(slotButton))), ...FILES.flatMap(([title, belongs]) => {
      const mine = rest.filter(belongs);
      rest = rest.filter(e => !belongs(e));
      return mine.length ? [h('h3', {}, title), h('div', { class: 'row' }, mine.map(slotButton))] : [];
    }));
    buttons = next;
    markSelected();
  }

  function markSelected() {
    for (const { node } of buttons.values()) node.setAttribute('aria-pressed', String(node.dataset.slot === State.slot));
  }

  function renderItem() {
    const now = State.current;

    const e = now.items.find(x => x.slot === State.slot) ?? now.items[0];
    if (!e) { byId('item').replaceChildren(h('p', {}, 'Esta build não tem espaços de equipamento.')); return; }
    const it = e.item, name = place(e);
    const accessory = /^(Ring |Amulet$)/.test(e.slot);
    const options = e.options.filter(o => o.id !== it?.id);
    const renderMode = () => {
      for (const mode of ['swap', 'edit', 'paste']) {
        byId('mode-' + mode)?.setAttribute('aria-expanded', String(State.mode === mode));
      }
      byId('item-action').replaceChildren(
        State.mode === 'swap' ? swapPanel(e, name, options) : State.mode === 'edit' ? editPanel(e, name) : State.mode === 'paste' ? pastePanel() : '');
    };
    const modeButton = (m, text) => h('button', { id: 'mode-' + m, 'aria-expanded': String(State.mode === m), 'aria-controls': 'item-action', onclick: () => {
      State.mode = State.mode === m ? '' : m;
      if (State.mode === 'paste') Object.assign(paste, { text: '', slot: null, keep: false, result: null, error: '' });
      if (State.mode === 'edit') edit.slot = null; // opens again from the item as it is now
      renderMode();
      if (State.mode === 'paste') byId('itemText')?.focus();
    } }, text);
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

  // PoB's I / II buttons: the engine shows and counts one weapon set at a time
  function weaponSets(now) {
    if (now.weaponSets < 2) return '';
    const use = async set => {
      const was = now.items.find(x => x.slot === State.slot);
      if (!await Build.change(`Conjunto de armas ${ROMAN[set]} em uso`, 'weapon_set', { set })) return;
      if (was?.weaponSet) State.slot = State.current.items.find(x => x.weaponSet === set && baseSlot(x.slot) === baseSlot(was.slot))?.slot ?? State.slot;
      render();
    };
    const other = now.calcWeaponSet && now.calcWeaponSet !== now.weaponSet;
    return h('div', { class: 'weapon-sets' },
      h('div', { role: 'group', 'aria-label': 'Conjunto de armas em uso' }, h('span', {}, 'Conjunto de armas'),
        Array.from({ length: now.weaponSets }, (_, i) => i + 1).map(set => h('button', { 'aria-pressed': String(set === now.weaponSet),
          title: set === now.weaponSet ? `Conjunto ${ROMAN[set]} em uso` : `Usar o conjunto ${ROMAN[set]} e comparar`, onclick: () => set !== now.weaponSet && use(set) }, ROMAN[set]))),
      h('p', { class: 'hint' }, other ? `A habilidade principal só usa o conjunto ${ROMAN[now.calcWeaponSet]}. Os números são desse conjunto.` : 'Os números da build são do conjunto em uso.'));
  }

  function newSlotButton(e) {
    const [name, base] = e.item ? splitName(e.item) : ['Vazio'];
    return h('button', { class: 'equipment-slot ' + (e.item ? 'rarity-' + e.item.rarity.toLowerCase() : 'is-empty'),
      'data-slot': e.slot, 'aria-label': `${place(e)}: ${e.item?.name ?? 'Vazio'}`,
      'aria-pressed': String(e.slot === State.slot), title: `${place(e)}: ${e.item?.name ?? 'Vazio'}`, onclick: () => { State.slot = e.slot; State.mode = ''; markSelected(); renderItem(); } },
      h('small', { class: 'slot-label' }, place(e)), artwork(e.item),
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

  // Raw text of the item, under "Avançado" in the editor
  function textPanel(e, name) {
    const it = e.item;
    const area = h('textarea', { id: 'itemText', spellcheck: 'false', 'aria-label': 'Texto do item' });
    area.value = it.text;
    const apply = () => {
      const t = area.value.trim();
      if (!t) return Dom.notice('Cole o texto do item primeiro.', true);
      if (t === it.text.trim()) return Dom.notice('O texto do item está igual. Mude alguma linha primeiro.', true);
      Build.change(r => `${name}: ${r.items.find(x => x.slot === e.slot).item.name} editado`, 'item_text', { slot: e.slot, text: t });
    };
    return h('details', { class: 'item-raw' }, h('summary', {}, 'Avançado: texto do item'),
      h('p', { class: 'hint' }, 'Mude os números ou as linhas, em inglês. Se apagar ou criar um modificador implícito, acerte também o número em Implicits.'),
      area,
      h('button', { onclick: apply }, 'Usar o texto e comparar'));
  }

  // Visual editor: the engine changes a copy of the item, one change at a time, and answers with the numbers.
  // The build only changes with "Usar e comparar".
  const edit = { slot: null, base: null, model: null, mods: [], error: '', search: '', queue: Promise.resolve() };
  const MOD_RESULTS = 25;
  const KINDS = { implicit: 'Implícito', enchant: 'Unção', classRequirement: 'Requisito' };

  function editPanel(e, name) {
    if (edit.slot !== e.slot || edit.base !== e.item.text) {
      Object.assign(edit, { slot: e.slot, base: e.item.text, model: null, mods: [], error: '', search: '' });
      change(e.item.text, null);
    }
    return h('div', { class: 'action item-editor' }, h('div', { id: 'item-editor', 'aria-live': 'polite' }, editorContent(e, name)), textPanel(e, name));
  }

  // Changes run one after another, each on the text the previous one gave back.
  function change(text, op) {
    const slot = edit.slot;
    edit.queue = edit.queue.then(async () => {
      try {
        const r = await Engine.request('item_edit', { slot, text: text ?? edit.model.text, op: op ?? undefined }, { quiet: true });
        if (edit.slot !== slot) return;
        if (r.mods) edit.mods = r.mods;
        Object.assign(edit, { model: r, error: '' });
      } catch (error) {
        if (edit.slot !== slot) return;
        edit.error = error.message;
      }
      const e = State.current.items.find(x => x.slot === slot);
      if (State.mode === 'edit' && State.slot === slot && e) byId('item-editor')?.replaceChildren(...[editorContent(e, place(e))].flat().filter(Boolean));
    });
  }
  const run = op => () => change(null, op);

  function editorContent(e, name) {
    const r = edit.model;
    if (!r) return edit.error ? h('p', { class: 'paste-error', role: 'alert' }, edit.error) : h('p', { class: 'hint' }, 'Abrindo o item no motor…');
    const number = (label, value, max, onchange) => h('label', { class: 'editor-number' }, label,
      h('input', { type: 'number', min: '0', max: String(max), step: '1', value: String(value), onchange: event => {
        const v = Number(event.target.value);
        if (Number.isInteger(v) && v >= 0 && v <= max) onchange(v); else event.target.value = String(value);
      } }));
    const changed = r.text.trim() !== e.item.text.trim();
    const apply = () => Build.change(s => `${name}: ${s.items.find(x => x.slot === e.slot).item.name} editado`, 'item_text', { slot: e.slot, text: r.text });
    return [
      edit.error && h('p', { class: 'paste-error', role: 'alert' }, edit.error),
      h('h4', { class: 'r-' + r.item.rarity }, r.item.name),
      h('div', { class: 'editor-row' },
        r.quality != null && number('Qualidade (%)', r.quality, 99, v => change(null, { quality: v })),
        r.sockets != null && number('Encaixes de runa', r.sockets, 6, v => change(null, { sockets: v }))),
      r.runes?.length > 0 && h('div', { class: 'editor-runes' }, r.runes.map((rune, i) => h('label', {}, `Runa ${i + 1}`,
        h('select', { onchange: event => change(null, { rune: { i: i + 1, name: event.target.value } }) },
          r.runeOptions.map(o => h('option', { value: o.name, selected: o.name === rune }, o.label)))))),
      h('ul', { class: 'editor-lines' }, r.lines.map(line => h('li', { class: line.outside ? 'is-outside' : '' },
        h('span', {}, KINDS[line.kind] && h('small', {}, KINDS[line.kind] + ' '), line.values ? lineNumbers(line) : line.text, line.outside && h('small', {}, ' (o motor não conta)')),
        line.range && h('label', { class: 'editor-range' }, h('small', {}, line.range.span),
          h('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(line.range.value), 'aria-label': `Valor de ${line.text}`,
            onchange: event => change(null, { range: { n: line.range.n, value: Number(event.target.value) } }) })),
        line.remove && h('button', { class: 'editor-remove', title: 'Tirar este modificador', 'aria-label': `Tirar ${line.text}`, onclick: run({ remove: line.remove }) }, '✕')))),
      edit.mods.length > 0 && modSearch(),
      ...compareTable(r, name, 'Com a mudança'),
      h('div', { class: 'editor-actions' },
        h('button', { id: 'apply', class: 'strong', disabled: !changed, onclick: apply }, 'Usar e comparar'),
        changed && h('button', { onclick: () => { edit.error = ''; change(e.item.text, null); } }, 'Desfazer as mudanças'))];
  }

  // A line with fixed numbers (as the game copies it): each number is a box, in the order of the line
  function lineNumbers(line) {
    const parts = line.text.split(/(\d+\.?\d*)/), boxes = [];
    return parts.map((part, k) => {
      if (k % 2 === 0) return part;
      const box = h('input', { type: 'number', min: '0', step: 'any', value: part, class: 'editor-value', 'aria-label': `Número ${boxes.length + 1} de ${line.text}`,
        onchange: () => {
          const list = boxes.map(b => Number(b.value));
          if (list.every(v => Number.isFinite(v) && v >= 0)) change(null, { values: { ...line.values, list } }); else box.value = part;
        } });
      box.style.width = `${part.length + 4}ch`; // set through the DOM: the page rules block style attributes
      boxes.push(box);
      return box;
    });
  }

  // PoB's "Add modifier...": the prefixes and suffixes that can roll on this base, from the engine's list
  function modSearch() {
    const input = h('input', { type: 'search', id: 'modSearch', placeholder: 'Buscar modificador, ex.: Life, Fire, Speed', value: edit.search, 'aria-label': 'Buscar modificador para adicionar' });
    const list = h('ul', { class: 'editor-mods' });
    const show = () => {
      const words = edit.search.toLowerCase().split(/\s+/).filter(Boolean);
      const found = words.length ? edit.mods.filter(m => words.every(w => (m.text + ' ' + m.name).toLowerCase().includes(w))) : [];
      list.replaceChildren(...found.slice(0, MOD_RESULTS).map(m => h('li', {},
        h('button', { onclick: () => { edit.search = ''; change(null, { add: m.id }); } }, h('small', {}, (m.type === 'Prefix' ? 'Prefixo' : 'Sufixo') + ` · ${m.name} · nível ${m.level}`), m.text))),
        ...(found.length > MOD_RESULTS ? [h('li', { class: 'hint' }, `Mais ${found.length - MOD_RESULTS}. Escreva mais palavras para filtrar.`)] : []),
        ...(words.length && !found.length ? [h('li', { class: 'hint' }, 'Nenhum modificador com essas palavras.')] : []));
    };
    input.addEventListener('input', () => { edit.search = input.value; show(); });
    show();
    return h('div', { class: 'editor-add' }, h('label', { for: 'modSearch' }, `Adicionar modificador (${edit.mods.length} possíveis nesta base)`), input, list);
  }

  // Before and after of the build with the changed item in the slot. Every number comes from the engine.
  function compareTable(r, where, column) {
    const before = new Map(r.before?.map(x => [x.id, x]) ?? []);
    const changed = (r.after ?? []).filter(x => Dom.difference(x, before.get(x.id)) && x.id !== 'TotalEHP');
    const row = (label, now, was) => {
      const d = Dom.difference(now, was);
      return h('tr', {}, h('th', {}, label), h('td', {}, was?.text ?? 'não há'), h('td', {}, now?.text ?? 'não há'), h('td', { class: d?.className }, d?.text ?? 'igual'));
    };
    return [h('table', { class: 'paste-compare' },
      h('thead', {}, h('tr', {}, h('th', {}, `Em ${where}`), h('th', {}, 'Antes'), h('th', {}, column), h('th', {}, 'Diferença'))),
      h('tbody', {}, r.damage.after && row('Dano', r.damage.after, r.damage.before),
        row('EHP', r.after.find(x => x.id === 'TotalEHP'), before.get('TotalEHP')),
        changed.map(x => row(x.skill ?? LABELS[x.label] ?? x.label, x, before.get(x.id))))),
      r.minion && h('p', { class: 'hint' }, 'O dano de minion só aparece depois de usar.')];
  }

  // Paste: the engine reads the item, finds where it fits and shows the numbers before and after, without changing the build.
  // Only the button "Equipar" changes it. Ctrl+V anywhere on this tab starts here.
  const paste = { text: '', slot: null, keep: false, result: null, error: '', serial: 0 };
  const PREVIEW_WAIT_MS = 400;
  let typing;

  function pastePanel() {
    const area = h('textarea', { id: 'itemText', spellcheck: 'false', 'aria-label': 'Texto do item', placeholder: 'Cole aqui o texto do item (Ctrl+V)' });
    area.value = paste.text;
    area.addEventListener('input', () => {
      clearTimeout(typing);
      typing = setTimeout(() => { paste.slot = null; preview(area.value); }, PREVIEW_WAIT_MS);
    });
    return h('div', { class: 'action' },
      h('p', { class: 'hint' }, 'No jogo, pare o mouse sobre o item e aperte Ctrl+C. Aqui, aperte Ctrl+V em qualquer ponto da tela. Também serve item do trade ou do Path of Building, em inglês.'),
      area, h('div', { id: 'paste-preview', 'aria-live': 'polite' }, previewContent()));
  }

  function startPaste(text) {
    Object.assign(paste, { text, slot: null, keep: false, result: null, error: '' });
    State.mode = 'paste';
    renderItem();
    preview(text);
  }

  async function preview(text) {
    paste.text = text;
    const n = ++paste.serial;
    if (!text.trim()) { paste.result = null; paste.error = ''; return drawPreview(); }
    try {
      const r = await Engine.request('item_preview', { text, slot: paste.slot ?? undefined, prefer: State.slot, keep: paste.keep }, { quiet: true });
      if (n !== paste.serial) return;
      Object.assign(paste, { result: r, error: '' });
      if (r.slot && r.slot !== State.slot && State.mode === 'paste') { State.slot = r.slot; markSelected(); renderItem(); return; }
    } catch (error) {
      if (n !== paste.serial || !error.message) return;
      Object.assign(paste, { result: null, error: error.message });
    }
    drawPreview();
  }

  const drawPreview = () => byId('paste-preview')?.replaceChildren(previewContent());

  function previewContent() {
    const r = paste.result;
    if (paste.error) return h('p', { class: 'paste-error', role: 'alert' }, paste.error);
    if (!r) return '';
    const target = r.slots.find(s => s.slot === r.slot);
    const choose = slot => () => { paste.slot = slot; preview(paste.text); };
    const equip = () => {
      State.slot = r.slot;
      Build.change(`${place(target)}: ${r.item.name} colado`, 'item_paste', { text: paste.text, slot: r.slot, keep: paste.keep });
    };
    return h('div', { class: 'paste-result' },
      h('h4', { class: 'r-' + r.item.rarity }, r.item.name),
      h('ul', { class: 'lines item-modifiers' }, r.item.lines.map(Dom.statLine)),
      r.slots.length > 1 && h('div', { class: 'paste-slots', role: 'group', 'aria-label': 'Onde equipar' }, h('span', {}, 'Onde equipar:'),
        r.slots.map(s => h('button', { 'aria-pressed': String(s.slot === r.slot), onclick: choose(s.slot) }, place(s), h('small', {}, s.item ? ` no lugar de ${s.item}` : ' vazio')))),
      !target ? h('p', { class: 'hint' }, 'Este item serve em mais de um espaço. Escolha onde equipar para ver a comparação.') : [
        target.keep && h('label', { class: 'paste-keep' }, h('input', { type: 'checkbox', checked: paste.keep, onchange: event => { paste.keep = event.target.checked; preview(paste.text); } }),
          ` Manter as runas e a unção de ${target.item}`),
        ...compareTable(r, place(target), 'Com este item'),
        h('button', { id: 'apply', class: 'strong', onclick: equip }, 'Equipar')]);
  }

  document.addEventListener('paste', event => {
    if (!State.current || byId('items').hidden || event.target.closest?.('textarea, input')) return;
    const text = event.clipboardData?.getData('text');
    if (!text?.trim()) return;
    event.preventDefault();
    startPaste(text);
  });

  return { render };
})();
