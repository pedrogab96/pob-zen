'use strict';
// The gem window: a grid of every gem the engine offers, with search, filters and a detail pane.
// Which gems exist, which supports fit a group and what each one needs come from the engine.
// Pictures, tags and descriptions come from the local catalogue; a gem it does not know still works, with a plain frame.
const GemPicker = (() => {
  const { h, byId } = Dom;
  const kinds = [['support', 'Suportes'], ['active', 'Habilidades'], ['spirit', 'Espírito']];
  const kindName = { support: 'Suporte', active: 'Habilidade', spirit: 'Gema de espírito' };
  const dialog = byId('gemPicker');
  let session = null, ui = null;

  const group = () => (State.current.skillGroups || []).find(g => g.index === session.index);
  const groupGems = () => group()?.gems ?? [];
  // A group takes each gem once, so a gem it already has cannot be added or swapped in again.
  const owns = entry => groupGems().some(gem => gem.id === entry.id);
  const skillNames = () => {
    const names = groupGems().filter(g => !g.support).map(g => g.name);
    return names.length > 2 ? 'as habilidades do grupo' : names.join(' e ');
  };
  const addLabel = () => session.replacing ? 'Trocar por esta gema' : session.index ? 'Adicionar ao grupo' : 'Criar com esta habilidade';
  // A new skill starts with a skill; a replaced gem stays a skill or a support.
  const allowed = () => kinds.filter(([kind]) => session.replacing ? (kind === 'support') === session.replacing.support : session.index || kind !== 'support');

  // Entries of one kind that match the search. Supports that fit the group come first.
  function matching(kind, ignoreFit = false) {
    const terms = session.query.toLowerCase().split(/\s+/).filter(Boolean);
    const onlyFits = kind === 'support' && session.checked && session.onlyFits && !ignoreFit;
    return session.entries.filter(entry => entry.kind === kind && (!onlyFits || entry.fits) && terms.every(term => entry.search.includes(term)))
      .sort((a, b) => (b.fits === true) - (a.fits === true));
  }

  // The first answer becomes the entries. Later ones only refresh what depends on the group.
  async function load() {
    const mine = session;
    const reply = await Engine.request('gem_options', { group: mine.index }, { quiet: true });
    if (!mine.entries.length) {
      mine.entries = await Promise.all(reply.list.map(async option => {
        const data = await Catalog.buildGem(option).catch(() => null);
        return { ...option, kind: option.support ? 'support' : data?.kind === 'spirit' ? 'spirit' : 'active', info: data,
          image: data?.image ?? null, art: data?.art ?? null, search: `${option.name} ${(data?.tags ?? []).join(' ')}`.toLowerCase() };
      }));
      mine.map = new Map(mine.entries.map(entry => [entry.id, entry]));
    } else {
      for (const option of reply.list) Object.assign(mine.map.get(option.id), option, { fits: option.fits });
    }
    mine.checked = reply.checked;
  }

  async function reload(mine) {
    try { await load(); } catch (error) { mine.error = error.message || 'Não consegui atualizar a lista de gemas.'; }
  }

  async function start(mine) {
    mine.status = 'loading';
    renderList();
    try {
      await load();
      mine.status = 'ready';
      if (mine.replacing) mine.kind = mine.map.get(mine.replacing.id)?.kind ?? mine.kind;
    } catch (error) {
      mine.status = 'failed';
      mine.failure = error.message || 'Não consegui buscar as gemas.';
    }
    if (session === mine) renderList(true);
  }

  function card(entry) {
    if (!entry.card) {
      entry.flag = h('small', { class: 'gp-flag' });
      entry.card = h('button', { class: 'gp-card' + (entry.support ? ' gp-support' : ''), role: 'option', 'aria-selected': 'false', tabindex: '-1',
        onclick: () => select(entry), ondblclick: () => add(entry) }, GemIcon(entry), h('span', { class: 'gp-name' }, entry.name), entry.flag);
    }
    return entry.card;
  }

  function mark(entry) {
    const selected = entry === session.selected;
    entry.card.setAttribute('aria-selected', String(selected));
    entry.card.tabIndex = selected ? 0 : -1;
  }

  function refreshFlags() {
    const owned = new Set(groupGems().map(gem => gem.id));
    for (const entry of session.entries) {
      if (!entry.card) continue;
      entry.flag.textContent = entry.unsupported ? 'Sem cálculo' : owned.has(entry.id) ? 'No grupo' : entry.fits === false ? 'Não serve' : '';
      entry.card.classList.toggle('gp-misfit', entry.fits === false);
    }
  }

  function select(entry, focus = false) {
    if (entry !== session.selected) {
      const previous = session.selected;
      session.selected = entry;
      if (previous?.card) mark(previous);
      mark(entry);
      renderDetail();
    }
    if (focus) {
      entry.card.focus({ preventScroll: true });
      entry.card.scrollIntoView({ block: 'nearest' });
    }
  }

  function empty() {
    if (session.status === 'failed') return h('div', { class: 'gp-empty' }, h('p', {}, session.failure), h('button', { onclick: () => start(session) }, 'Tentar de novo'));
    return h('p', { class: 'hint gp-empty' }, session.status === 'loading' ? 'Carregando gemas…'
      : matching(session.kind, true).length ? 'Nenhum suporte compatível com essa busca. Desmarque “Só compatíveis” para ver os outros.' : 'Nenhuma gema encontrada.');
  }

  // first: the search or the kind changed, so the first gem becomes the selected one.
  function renderList(first = false) {
    const list = session.list = matching(session.kind);
    if (first || !list.includes(session.selected)) session.selected = list[0] ?? null;
    ui.grid.replaceChildren(...(list.length ? list.map(card) : [empty()]));
    ui.grid.scrollTop = 0;
    for (const entry of list) mark(entry);
    refreshFlags();
    renderDetail();
  }

  function renderDetail() {
    const entry = session.selected;
    const hadFocus = ui.detail.contains(document.activeElement);
    ui.add = null;
    if (!entry) {
      ui.detail.replaceChildren(h('p', { class: 'hint' }, 'Escolha uma gema na lista para ver os detalhes.'));
      sync();
      return;
    }
    const need = entry.requirements;
    const needs = [need.level > 0 && `nível ${need.level}`, ...[['strength', 'Strength'], ['dexterity', 'Dexterity'], ['intelligence', 'Intelligence']]
      .map(([stat, label]) => need[stat] > 0 && `${need[stat]} ${label}`)].filter(Boolean);
    ui.add = h('button', { class: 'strong gp-add', onclick: () => add(entry) });
    // replaceChildren turns a false into the text "false", so the lines that do not apply are dropped first.
    ui.detail.replaceChildren(...[
      GemIcon(entry, true),
      h('div', { class: 'gp-heading' }, h('small', {}, kindName[entry.kind].toUpperCase()), h('h3', {}, entry.name)),
      entry.info?.tags?.length > 0 && h('p', { class: 'gem-tags' }, entry.info.tags.join(' · ')),
      ui.add,
      entry.fits === true && h('p', { class: 'gp-good' }, 'O motor confirma que alguma habilidade deste grupo aceita este suporte.'),
      entry.fits === false && h('p', { class: 'gp-bad' }, 'O motor diz que nenhuma habilidade deste grupo aceita este suporte.'),
      entry.unsupported && h('p', { class: 'gp-bad' }, 'O motor atual não calcula esta gema.'),
      owns(entry) && h('p', { class: 'gp-bad' }, 'Este grupo já tem esta gema.'),
      h('p', { class: 'gp-description' }, entry.info?.description || (entry.info ? 'O jogo não traz descrição para esta gema.' : 'Sem descrição no catálogo local.')),
      h('p', { class: 'gem-requirements' }, `Entra no nível ${entry.level}.` + (needs.length ? ' Requisitos: ' + needs.join(' · ') + '.' : ''))].filter(Boolean));
    sync();
    if (hadFocus) ui.add.focus({ preventScroll: true });
  }

  // Everything around the grid: title, filters, counts, footer and the state of the buttons.
  function sync() {
    const { replacing, steps, busy } = session;
    const shown = allowed().map(([kind]) => kind);
    const supports = session.kind === 'support';
    ui.kicker.textContent = replacing ? 'TROCAR GEMA' : session.index ? 'GRUPO ' + String(session.index).padStart(2, '0') : 'NOVA HABILIDADE';
    ui.title.textContent = replacing ? 'Trocar ' + replacing.name
      : session.index ? 'Adicionar gema a ' + (group()?.label || groupGems().find(gem => !gem.support)?.name || 'este grupo') : 'Nova habilidade';
    for (const [kind] of kinds) {
      const tab = ui.tabs[kind];
      tab.button.hidden = shown.length < 2 || !shown.includes(kind);
      tab.button.setAttribute('aria-pressed', String(kind === session.kind));
      tab.count.textContent = matching(kind).length;
    }
    ui.fit.hidden = !(supports && session.checked);
    ui.fitText.textContent = 'Só compatíveis com ' + skillNames();
    ui.note.hidden = !(supports && !session.checked && session.status === 'ready');
    ui.count.textContent = session.status === 'ready' ? `${session.list.length} ${session.list.length === 1 ? 'gema' : 'gemas'}` : '';
    ui.added.replaceChildren(...(replacing ? [h('span', {}, 'A qualidade é mantida e o nível se ajusta à nova gema.')]
      : steps.length ? [h('span', {}, 'Adicionadas agora:'), ...steps.map(step => h('b', {}, step.name))]
      : [h('span', {}, session.index ? 'Clique para ver os detalhes. Clique duas vezes, ou pressione Enter, para adicionar.'
        : 'Escolha a habilidade. Depois você escolhe os suportes nesta mesma janela.')]));
    ui.undo.hidden = !!replacing;
    ui.undo.disabled = busy || !steps.length;
    ui.undo.title = steps.length ? 'Desfaz: ' + steps.at(-1).name : '';
    ui.done.textContent = replacing ? 'Cancelar' : steps.length ? 'Concluir' : 'Fechar';
    ui.done.disabled = ui.close.disabled = busy;
    ui.error.hidden = !session.error;
    ui.error.textContent = session.error;
    if (ui.add) {
      ui.add.disabled = busy || owns(session.selected);
      ui.add.textContent = busy ? (replacing ? 'Trocando…' : 'Adicionando…') : addLabel();
    }
  }

  // The buttons are disabled while the engine answers, which drops the focus to the page. These two give it back.
  // A gem that was just added cannot be added again, so its button stays off and the focus goes to its card.
  const focusSpot = () => document.activeElement === ui.undo ? 'undo' : ui.detail.contains(document.activeElement) ? 'add' : '';
  function restoreFocus(spot) {
    if (document.activeElement !== document.body) return;
    const target = spot === 'add' ? (ui.add && !ui.add.disabled ? ui.add : session.selected?.card)
      : spot === 'undo' ? (ui.undo.disabled ? ui.search : ui.undo) : null;
    target?.focus({ preventScroll: true });
  }

  // Adds the gem (or swaps it, when replacing). The window stays open to add more, and closes after a swap.
  // fromSearch: the gem was added with Enter in the search box, so the text is selected for the next one.
  async function add(entry, fromSearch = false) {
    const mine = session;
    if (!entry || mine.busy || owns(entry)) return;
    const spot = focusSpot();
    mine.busy = true;
    mine.error = '';
    sync();
    let reason = '';
    const ok = await Build.change(`${entry.name}: ${mine.replacing ? 'gema trocada' : 'gema adicionada'}`, mine.replacing ? 'gem_replace' : 'gem_add',
      { group: mine.index, ...(mine.replacing ? { gem: mine.replacing.index } : {}), id: entry.id }, message => { reason = message; });
    if (session !== mine) return;
    if (!ok) {
      mine.busy = false;
      mine.error = reason || 'O motor está ocupado ou reiniciou. Tente de novo.';
      sync();
      restoreFocus(spot);
      return;
    }
    mine.changed = true;
    if (mine.replacing) {
      mine.busy = false;
      dialog.close();
      return;
    }
    const created = !mine.index;
    mine.steps.push({ name: entry.name, support: entry.support, created });
    if (created) {
      mine.index = State.current.gemSelection.group;
      mine.kind = 'support';
      mine.query = '';
      ui.search.value = '';
    }
    // A new skill changes which supports fit the group; a new support changes nothing there.
    if (created || !entry.support) await reload(mine);
    if (session !== mine) return;
    mine.busy = false;
    if (created) renderList(true);
    else { refreshFlags(); renderDetail(); }
    if (created) ui.search.focus();
    else if (fromSearch) ui.search.select();
    restoreFocus(spot);
  }

  // Takes back the last gem added in this window.
  async function undo() {
    const mine = session;
    if (mine.busy || !mine.steps.length) return;
    const spot = focusSpot();
    mine.busy = true;
    mine.error = '';
    sync();
    let reason = '';
    const ok = await Build.undo(message => { reason = message; });
    if (session !== mine) return;
    if (!ok) {
      mine.busy = false;
      mine.error = reason || 'O motor está ocupado ou reiniciou. Tente de novo.';
      sync();
      restoreFocus(spot);
      return;
    }
    const step = mine.steps.pop();
    if (step.created) {
      mine.index = 0;
      mine.kind = 'active';
      mine.query = '';
      ui.search.value = '';
    }
    if (step.created || !step.support) await reload(mine);
    if (session !== mine) return;
    mine.busy = false;
    if (step.created) renderList(true);
    else { refreshFlags(); renderDetail(); }
    restoreFocus(spot);
  }

  function build() {
    const search = h('input', { type: 'search', placeholder: 'Buscar pelo nome ou etiqueta, em inglês', 'aria-label': 'Buscar gema', autocomplete: 'off', spellcheck: 'false', autofocus: true });
    const tabs = Object.fromEntries(kinds.map(([kind, label]) => {
      const count = h('b');
      return [kind, { count, button: h('button', { class: 'gp-kind', onclick: () => { session.kind = kind; renderList(true); } }, label, count) }];
    }));
    const fitBox = h('input', { type: 'checkbox', checked: true });
    const fitText = h('span');
    ui = { search, tabs, fitText,
      kicker: h('small', { class: 'gp-kicker' }), title: h('h2', { id: 'gpTitle' }),
      fit: h('label', { class: 'gp-fit' }, fitBox, fitText),
      note: h('p', { class: 'hint gp-note' }, 'Este grupo não tem habilidade calculada, então o motor só confirma se o suporte serve depois que ele entra. Mostrando todos.'),
      count: h('span', { class: 'gp-count', role: 'status' }),
      grid: h('div', { class: 'gp-grid', role: 'listbox', 'aria-label': 'Gemas' }),
      detail: h('aside', { class: 'gp-detail', 'aria-label': 'Detalhes da gema' }),
      added: h('p', { class: 'gp-added', 'aria-live': 'polite' }),
      error: h('p', { class: 'gp-error', role: 'alert' }),
      close: h('button', { class: 'gp-close', 'aria-label': 'Fechar', title: 'Fechar', onclick: () => dialog.close() }, '×'),
      undo: h('button', { onclick: undo }, 'Desfazer'),
      done: h('button', { class: 'strong', onclick: () => dialog.close() }),
      add: null };
    dialog.replaceChildren(
      h('header', { class: 'gp-head' }, h('div', {}, ui.kicker, ui.title), ui.close),
      h('div', { class: 'gp-tools' }, search, h('div', { class: 'gp-kinds', role: 'group', 'aria-label': 'Tipo de gema' }, kinds.map(([kind]) => tabs[kind].button)), ui.fit, ui.note, ui.count),
      h('div', { class: 'gp-body' }, ui.grid, ui.detail),
      h('div', { class: 'gp-foot' }, ui.error, ui.added, ui.undo, ui.done));
    search.addEventListener('input', () => { session.query = search.value; renderList(true); });
    search.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); add(session.selected, true); }
      else if (event.key === 'ArrowDown' && session.selected) { event.preventDefault(); select(session.selected, true); }
      else if (event.key === 'Escape' && search.value) { event.preventDefault(); search.value = ''; session.query = ''; renderList(true); }
    });
    fitBox.addEventListener('change', () => { session.onlyFits = fitBox.checked; renderList(); });
    ui.grid.addEventListener('keydown', event => {
      const list = session.list, at = list.indexOf(session.selected);
      if (at < 0) return;
      const columns = getComputedStyle(ui.grid).gridTemplateColumns.split(' ').length;
      const target = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + columns, ArrowUp: at - columns, Home: 0, End: list.length - 1 }[event.key];
      if (event.key === 'Enter') { event.preventDefault(); add(session.selected); }
      else if (target !== undefined) { event.preventDefault(); select(list[Math.min(list.length - 1, Math.max(0, target))], true); }
    });
  }

  // group: the engine group to add to, or null to start a new skill. replacing: the gem to swap.
  // onClose(changed) runs once the window is closed.
  function open({ group: target, replacing = null, onClose = () => {} }) {
    if (dialog.open) return;
    const mine = session = { index: target?.index ?? 0, replacing, onClose, entries: [], map: new Map(), list: [], status: 'loading', checked: false,
      kind: replacing ? replacing.support ? 'support' : 'active' : target?.gems.some(gem => !gem.support) ? 'support' : 'active',
      onlyFits: true, query: '', selected: null, steps: [], busy: false, changed: false, error: '' };
    build();
    dialog.showModal();
    start(mine);
  }

  // Escape would leave while the engine is still answering.
  dialog.addEventListener('cancel', event => { if (session?.busy) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    const done = session;
    session = ui = null;
    dialog.replaceChildren();
    done?.onClose(done.changed);
  });

  return { open };
})();
