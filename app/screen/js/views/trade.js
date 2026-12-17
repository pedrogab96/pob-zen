'use strict';
// Price window: the affixes of an item to pick, the minimum and maximum asked for each one, and the first 20 listings of the game's trade site
// (price, item level, seller and when it was posted). The prices are the sellers' own: nothing here is guessed.
// It is drawn in two places: the app's own dialog (button "Preço no trade") and the window over the game (Ctrl+D, page trade-overlay.html).
const Trade = (() => {
  const { h, byId } = Dom;
  const BROAD = 0.9; // "Amplo (-10%)": the minimum asked is 90% of the item's value
  const instances = [];

  // The first number of a line is the one the trade site filters on ("Adds 5 to 9 Damage" counts the 5).
  const valueOf = text => { const m = /-?\d+(?:\.\d+)?/.exec(text.replace(/\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/g, '')); return m ? Number(m[0]) : null; };
  const lowered = value => value > 0 ? Math.floor(value * BROAD) : value;
  const ago = iso => {
    const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (Number.isNaN(minutes)) return '';
    if (minutes < 1) return 'agora';
    if (minutes < 60) return `há ${minutes} min`;
    if (minutes < 60 * 48) return `há ${Math.round(minutes / 60)} h`;
    return `há ${Math.round(minutes / 1440)} dias`;
  };
  const STATUS = [['securable', 'Instant buyout'], ['available', 'Instant buyout e em pessoa'], ['online', 'Em pessoa (online)'], ['any', 'Qualquer']];
  const RARITY = [['any', 'Qualquer'], ['nonunique', 'Qualquer, menos único'], ['normal', 'Normal'], ['magic', 'Mágico'], ['rare', 'Raro'], ['unique', 'Único']];
  const amount = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const number = value => value == null || Number.isNaN(value) ? undefined : value;

  // root: where it is drawn. onClose: what the close button does. drag: the title bar moves the window (over the game).
  function create(root, { onClose, drag = false, onBrowser = null }) {
    let session = null;

    function open(item, effect = []) {
      if (!item) return;
      const rows = item.lines.filter(l => !l.rune).map(l => { const value = valueOf(l.text); return { text: l.text, value, min: value, max: null, on: true }; });
      session = { item, effect, rows, broad: false, status: 'available', useBase: true, rarityOption: item.rarity.toLowerCase(), levelMin: null, levelMax: null, serial: 0, state: 'form', answer: null, name: item.name.replace(', ' + item.baseName, '') };
      draw();
    }

    function setBroad(on) {
      session.broad = on;
      for (const row of session.rows) row.min = on ? lowered(row.value) : row.value;
      draw();
    }

    // inBrowser: do not list here; open the same search in the app's own trade page.
    function search(inBrowser = false) {
      const key = `${session.name}|${++session.serial}`;
      Object.assign(session, { key, state: 'wait', answer: null, inBrowser });
      const filters = session.rows.filter(r => r.on).map(r => ({ text: r.text, min: number(r.min), max: number(r.max) }));
      Host.send('tradeSearch', { key, name: session.name, baseName: session.item.baseName, rarity: session.item.rarity, status: session.status, useBase: session.useBase, rarityOption: session.rarityOption, levelMin: number(session.levelMin), levelMax: number(session.levelMax), filters, linkOnly: inBrowser });
      draw();
    }

    function arrived(answer) {
      if (!session || answer.key !== session.key) return;
      if (session.inBrowser && !answer.error && onBrowser) { onBrowser(answer.link, answer.missing); return; }
      Object.assign(session, { state: 'done', answer });
      draw();
    }

    // The range comes from the asking prices of the listings shown (the cheapest one is left out: it is often a mistake or bait). It is what sellers ask, not what was sold.
    function estimate(answer) {
      const prices = (answer.divine ?? []).slice().sort((a, b) => a - b).slice(1);
      if (prices.length < 4) return h('p', { class: 'hint' }, 'Poucos anúncios para estimar um valor.');
      const at = share => prices[Math.min(prices.length - 1, Math.floor(prices.length * share))];
      const worth = divine => divine >= 1 || !answer.exaltedPerDivine
        ? `${divine.toLocaleString('pt-BR', { maximumFractionDigits: divine >= 10 ? 0 : 1 })} divine`
        : `${(divine * answer.exaltedPerDivine).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} exalted`;
      return h('p', { class: 'trade-estimate', title: 'Calculado com os preços pedidos nos anúncios, convertidos pelo câmbio do poe.ninja.' },
        h('strong', {}, 'Valor aproximado: '), worth(at(0.25)) === worth(at(0.75)) ? `cerca de ${worth(at(0.5))}` : `${worth(at(0.25))} a ${worth(at(0.75))} (meio: ${worth(at(0.5))})`,
        h('span', { class: 'hint' }, ` · baseado em ${prices.length} anúncios; é o preço pedido, não o vendido`));
    }

    function listings() {
      const { state, answer } = session;
      if (state === 'wait') return h('p', { class: 'hint', role: 'status' }, 'Buscando no site de troca do jogo… leva alguns segundos.');
      if (state !== 'done') return '';
      if (answer.error) return h('p', { class: 'worse', role: 'alert' }, answer.error);
      return h('div', {},
        answer.missing.length > 0 && h('div', { class: 'paste-error', role: 'alert' },
          h('p', {}, 'O site de troca não tem estas linhas, e elas ficaram fora da busca:'),
          h('ul', {}, answer.missing.map(t => h('li', {}, t)))),
        answer.listings.length === 0 ? h('p', {}, 'Nenhum anúncio online com esses valores.')
          : [estimate(answer), h('table', { class: 'trade-list' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Preço'), h('th', {}, 'iLvl'), h('th', {}, 'Conta'), h('th', {}, 'Listado'))),
            h('tbody', {}, answer.listings.map(l => h('tr', {},
              h('td', {}, h('strong', {}, amount(l.amount)), ' ' + l.currency),
              h('td', {}, l.ilvl ?? ''),
              h('td', { title: l.character ? `Personagem: ${l.character}` : null }, l.account ?? ''),
              h('td', {}, ago(l.indexed))))))],
        h('p', { class: 'hint' }, `${answer.total.toLocaleString('pt-BR')} anúncios na liga ${answer.league}; aqui os ${answer.listings.length} mais baratos.`));
    }

    function draw() {
      if (!session) return;
      const { item, rows } = session;
      const all = h('input', { type: 'checkbox', class: 'trade-all', 'aria-label': 'Marcar ou desmarcar todos os afixos',
        onchange: e => { for (const row of rows) row.on = e.target.checked; root.querySelectorAll('.trade-mods input[type=checkbox]').forEach(box => { box.checked = e.target.checked; }); } });
      const syncAll = () => { const on = rows.filter(r => r.on).length; all.checked = on === rows.length; all.indeterminate = on > 0 && on < rows.length; };
      syncAll();
      root.replaceChildren(
        h('div', { class: 'trade-title', onmousedown: drag ? e => { if (e.target.tagName !== 'BUTTON') Host.send('overlayDrag'); } : null },
          h('span', {}, 'Oficina de Builds · Preço no trade'),
          h('button', { class: 'gp-close', 'aria-label': 'Fechar', title: 'Fechar', onclick: onClose }, '×')),
        h('div', { class: 'trade-body' },
          h('div', { class: 'trade-item' }, h('h2', { id: 'tradeTitle', class: 'r-' + item.rarity }, item.rarity === 'UNIQUE' ? session.name : item.baseName), item.rarity === 'UNIQUE' && h('p', {}, item.baseName)),
          session.effect.length > 0 && h('ul', { class: 'trade-effect' }, session.effect.map(t => h('li', {}, t))),
          h('section', { 'aria-label': 'Afixos' },
            h('div', { class: 'trade-mods-head' }, h('label', { title: 'Marcar ou desmarcar todos os afixos' }, rows.length > 0 && all, ' Afixos'), h('span', {}, 'mín'), h('span', {}, 'máx')),
            rows.length === 0 ? h('p', { class: 'hint' }, 'Este item não tem afixos. A busca será só pelo nome ou tipo.')
              : h('ul', { class: 'trade-mods' }, rows.map(row => h('li', {},
                h('label', {}, h('input', { type: 'checkbox', checked: row.on, onchange: e => { row.on = e.target.checked; syncAll(); } }), h('span', {}, row.text)),
                row.value == null ? h('span', { class: 'trade-nofield' }) : h('input', { type: 'number', step: 'any', class: 'trade-min', 'aria-label': 'Mínimo de ' + row.text, value: row.min ?? '',
                  onchange: e => { row.min = e.target.value === '' ? null : Number(e.target.value); } }),
                row.value == null ? h('span', { class: 'trade-nofield' }) : h('input', { type: 'number', step: 'any', class: 'trade-max', 'aria-label': 'Máximo de ' + row.text, placeholder: 'máx', value: row.max ?? '',
                  onchange: e => { row.max = e.target.value === '' ? null : Number(e.target.value); } })))),
            h('div', { class: 'trade-modes' },
              h('label', {}, h('input', { type: 'radio', name: 'trade-mode', checked: !session.broad, onchange: () => setBroad(false) }), ' Preço rápido'),
              h('label', {}, h('input', { type: 'radio', name: 'trade-mode', checked: session.broad, onchange: () => setBroad(true) }), ' Amplo (-10%)')),
            h('div', { class: 'trade-options' },
              h('label', {}, 'Venda: ', h('select', { onchange: e => { session.status = e.target.value; } }, STATUS.map(([value, label]) => h('option', { value, selected: value === session.status }, label)))),
              h('label', {}, h('input', { type: 'checkbox', checked: session.useBase, onchange: e => { session.useBase = e.target.checked; } }), ' Incluir a base na busca'),
              h('label', {}, 'Raridade: ', h('select', { onchange: e => { session.rarityOption = e.target.value; } }, RARITY.map(([value, label]) => h('option', { value, selected: value === session.rarityOption }, label)))),
              h('label', {}, 'Nível do item: ', h('input', { type: 'number', min: 0, class: 'trade-min', 'aria-label': 'Nível mínimo do item', placeholder: 'mín', value: session.levelMin ?? '', onchange: e => { session.levelMin = e.target.value === '' ? null : Number(e.target.value); } }),
                h('input', { type: 'number', min: 0, class: 'trade-max', 'aria-label': 'Nível máximo do item', placeholder: 'máx', value: session.levelMax ?? '', onchange: e => { session.levelMax = e.target.value === '' ? null : Number(e.target.value); } }))),
            h('button', { class: 'strong trade-go', disabled: session.state === 'wait', onclick: () => search() }, 'Pesquisar'),
            onBrowser && h('button', { class: 'trade-go', disabled: session.state === 'wait', title: 'Abre esta busca na página de trade dentro do app, para você mudar os filtros lá.', onclick: () => search(true) }, 'Abrir no navegador')),
          h('section', { 'aria-label': 'Anúncios', class: 'trade-results' }, listings())));
    }

    const instance = { open, arrived };
    instances.push(instance);
    return instance;
  }

  // The dialog inside the app, if this page has one
  const dialog = byId('tradeSearch');
  const inApp = dialog && create(dialog, { onClose: () => dialog.close(), onBrowser: (url, missing) => { dialog.close(); TradePage.show(url, missing); } });
  dialog?.addEventListener('close', () => dialog.replaceChildren());

  return {
    create,
    open(item) { inApp.open(item); if (!dialog.open) dialog.showModal(); },
    arrived(answer) { for (const instance of instances) instance.arrived(answer); },
  };
})();
