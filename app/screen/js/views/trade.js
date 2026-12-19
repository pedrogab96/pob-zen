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
  const STATUS = [['securable', 'Instant buyout'], ['available', 'Instant e em pessoa'], ['online', 'Em pessoa (online)'], ['any', 'Qualquer venda']];
  const RARITY = [['any', 'Qualquer'], ['nonunique', 'Menos único'], ['normal', 'Normal'], ['magic', 'Mágico'], ['rare', 'Raro'], ['unique', 'Único']];
  const LISTED = [['any', 'Qualquer hora'], ['1hour', 'Na última hora'], ['3hours', 'Últimas 3 horas'], ['12hours', 'Últimas 12 horas'], ['1day', 'Último dia'], ['3days', 'Últimos 3 dias'], ['1week', 'Última semana']];
  // How the price is asked (the trade site's own ids; 'any' is its default, every currency sorted by its worth in exalted): id, label, pictures
  const CURRENCY = [['any', 'Equivalente a Exalted', ['exalted']], ['exalted_divine', 'Exalted ou Divine', ['exalted', 'divine']], ['exalted', 'Só Exalted', ['exalted']], ['divine', 'Só Divine', ['divine']], ['chaos', 'Só Caos', ['chaos']], ['annul', 'Só Anulação', ['annul']]];
  // The picture of each currency in the local catalogue
  const COIN = { transmute: 'CurrencyUpgradeToMagic', aug: 'CurrencyAddModToMagic', chance: 'CurrencyUpgradeToUnique', alch: 'CurrencyUpgradeToRare', chaos: 'CurrencyRerollRare', vaal: 'CurrencyVaal', regal: 'CurrencyUpgradeMagicToRare', exalted: 'CurrencyAddModToRare', divine: 'CurrencyModValues', annul: 'AnnullOrb', mirror: 'CurrencyDuplicate', artificers: 'CurrencyAddEquipmentSocket', 'fracturing-orb': 'FracturingOrb', 'hinekoras-lock': 'HinekorasLock', wisdom: 'CurrencyIdentification', scrap: 'CurrencyArmourQuality', whetstone: 'CurrencyWeaponQuality', etcher: 'CurrencyWeaponMagicQuality', bauble: 'CurrencyFlaskQuality', gcp: 'CurrencyGemQuality', 'lesser-jewellers-orb': 'CurrencyRerollSocketNumbers01', 'greater-jewellers-orb': 'CurrencyRerollSocketNumbers02', 'perfect-jewellers-orb': 'CurrencyRerollSocketNumbers03' };
  const TIERED = { 'orb-of-transmutation': 'transmute', 'orb-of-augmentation': 'aug', 'chaos-orb': 'chaos', 'regal-orb': 'regal', 'exalted-orb': 'exalted' };
  const coinImage = (id, name = id) => h('img', { class: 'trade-coin', src: `catalog/icons/Art/2DItems/Currency/${COIN[id]}.png`, alt: name, title: name });
  // Greater and Perfect orbs share the picture of the plain orb, so the word stays beside it. A currency without a picture keeps its name.
  function coin(id) {
    if (COIN[id]) return [coinImage(id)];
    const tier = /^(greater|perfect)-(.+)$/.exec(id);
    if (tier && TIERED[tier[2]]) return [coinImage(TIERED[tier[2]], id.replaceAll('-', ' ')), h('small', {}, tier[1] === 'greater' ? 'Greater' : 'Perfect')];
    return [h('small', {}, id)];
  }
  // The item class of the catalogue -> the category of the trade site, for a search that takes any base of the same kind
  const CATEGORY = { Claw: 'weapon.claw', Dagger: 'weapon.dagger', 'One Hand Sword': 'weapon.onesword', 'One Hand Axe': 'weapon.oneaxe', 'One Hand Mace': 'weapon.onemace', Spear: 'weapon.spear', Flail: 'weapon.flail', 'Two Hand Sword': 'weapon.twosword', 'Two Hand Axe': 'weapon.twoaxe', 'Two Hand Mace': 'weapon.twomace', Warstaff: 'weapon.warstaff', Talisman: 'weapon.talisman', Bow: 'weapon.bow', Crossbow: 'weapon.crossbow', Wand: 'weapon.wand', Sceptre: 'weapon.sceptre', Staff: 'weapon.staff', Helmet: 'armour.helmet', 'Body Armour': 'armour.chest', Gloves: 'armour.gloves', Boots: 'armour.boots', Quiver: 'armour.quiver', TowerShield: 'armour.towershield', Targe: 'armour.targe', CrestShield: 'armour.crestshield', Focus: 'armour.focus', Buckler: 'armour.buckler', Amulet: 'accessory.amulet', Belt: 'accessory.belt', Ring: 'accessory.ring', Jewel: 'jewel', LifeFlask: 'flask.life', ManaFlask: 'flask.mana', UtilityFlask: 'flask.charm' };
  const ICONS = {
    close: 'M6 6l12 12M18 6L6 18', search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M16.2 16.2L20 20',
    reload: 'M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6', out: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'trade-icon');
    path.setAttribute('d', ICONS[name]); svg.append(path);
    return svg;
  }
  // A dropdown whose button and options can carry a picture (each option: value, label, picture or nothing)
  const picker = (label, options, value, onchange) => h('select', { 'aria-label': label, onchange: e => onchange(e.target.value) },
    h('button', {}, document.createElement('selectedcontent')), options.map(([id, text, picture]) => h('option', { value: id, selected: id === value }, picture, h('span', {}, text))));
  const amount = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const number = value => value == null || Number.isNaN(value) ? undefined : value;

  // root: where it is drawn. onClose: what the close button does. drag: the title bar moves the window (over the game).
  function create(root, { onClose, drag = false, onBrowser = null }) {
    let session = null;

    function open(item, effect = []) {
      if (!item) return;
      const rows = item.lines.filter(l => !l.rune).map(l => { const value = valueOf(l.text); return { text: l.text, value, min: value, max: null, on: true }; });
      // The item's total Energy Shield: off until picked, because it already counts the affixes below.
      const shield = item.energyShield ? { text: 'Energy Shield total: ' + item.energyShield, value: item.energyShield, min: item.energyShield, max: null, on: false } : null;
      session = { item, effect, rows, shield, broad: false, status: 'available', listedOption: 'any', currencyOption: 'any', useBase: true, category: null, rarityOption: item.rarity.toLowerCase(), levelMin: null, levelMax: null, serial: 0, state: 'form', answer: null, name: item.name.replace(', ' + item.baseName, '') };
      draw();
      // Like the overlay: any base of the same kind until the name is clicked. A unique, and a kind the site does not know, always go by the base.
      const mine = session;
      if (item.rarity !== 'UNIQUE') Catalog.item(item.baseName).then(entry => {
        mine.category = CATEGORY[entry?.itemClass] ?? null;
        mine.useBase = !mine.category;
        if (session === mine) draw();
      }).catch(() => {});
    }

    function setBroad(on) {
      session.broad = on;
      for (const row of [session.shield, ...session.rows]) if (row) row.min = on ? lowered(row.value) : row.value;
      draw();
    }

    // inBrowser: do not list here; open the same search in the app's own trade page.
    function search(inBrowser = false) {
      const key = `${session.name}|${++session.serial}`;
      Object.assign(session, { key, state: 'wait', answer: null, inBrowser });
      const filters = session.rows.filter(r => r.on).map(r => ({ text: r.text, min: number(r.min), max: number(r.max) }));
      const shield = session.shield?.on ? { shieldMin: number(session.shield.min), shieldMax: number(session.shield.max) } : {};
      Host.send('tradeSearch', { key, name: session.name, baseName: session.item.baseName, rarity: session.item.rarity, status: session.status, useBase: session.useBase, category: session.category, rarityOption: session.rarityOption, listedOption: session.listedOption, currencyOption: session.currencyOption, levelMin: number(session.levelMin), levelMax: number(session.levelMax), ...shield, filters, linkOnly: inBrowser });
      draw();
    }

    function arrived(answer) {
      if (!session || answer.key !== session.key) return;
      if (session.inBrowser && !answer.error && onBrowser) { onBrowser(answer.link, answer.missing); return; }
      Object.assign(session, { state: 'done', answer });
      draw();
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
        answer.listings.length === 0 ? h('p', { class: 'trade-empty' }, 'Nenhum anúncio com esses valores. Desligue alguns afixos ou use Amplo.')
          : h('table', { class: 'trade-list' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Preço'), h('th', {}, 'iLvl'), h('th', {}, 'Conta'), h('th', {}, 'Listado'))),
            h('tbody', {}, answer.listings.map(l => h('tr', {},
              h('td', {}, h('span', { class: 'trade-price' }, h('strong', {}, amount(l.amount)), coin(l.currency))),
              h('td', {}, l.ilvl ?? ''),
              h('td', { title: l.character ? `Personagem: ${l.character}` : null }, l.account ?? ''),
              h('td', {}, ago(l.indexed)))))));
    }

    function draw() {
      if (!session) return;
      const { item, rows, shield } = session;
      const all = h('button', { class: 'trade-text', onclick: () => { const on = !rows.every(r => r.on); for (const row of rows) row.on = on; draw(); } });
      const syncAll = () => { all.textContent = rows.every(r => r.on) ? 'Desmarcar todos' : 'Marcar todos'; };
      syncAll();
      const field = (label, hint, value, set) => h('input', { type: 'number', step: 'any', 'aria-label': label, placeholder: hint, value: value ?? '', onchange: e => set(e.target.value === '' ? null : Number(e.target.value)) });
      const waiting = session.state === 'wait', { answer } = session, unique = item.rarity === 'UNIQUE';
      // A dropdown searches again when a list is already there
      const filter = key => value => { session[key] = value; if (session.state === 'done') search(); };
      root.replaceChildren(
        h('div', { class: 'trade-title', onmousedown: drag ? e => { if (!e.target.closest('button')) Host.send('overlayDrag'); } : null },
          h('span', { class: 'trade-title-text' }, 'Preço no trade'),
          h('button', { class: 'trade-tool', 'aria-label': 'Fechar', title: 'Fechar', onclick: onClose }, icon('close'))),
        h('div', { class: 'trade-body' },
          h('div', { class: 'trade-item' },
            h('h2', { id: 'tradeTitle', class: 'r-' + item.rarity }, unique || !session.category ? (unique ? session.name : item.baseName)
              : h('button', { class: 'trade-base', 'aria-pressed': String(session.useBase), title: 'Clique para buscar só esta base ou qualquer base do mesmo tipo', onclick: () => { session.useBase = !session.useBase; draw(); } }, item.baseName)),
            h('p', {}, unique ? item.baseName : session.useBase ? 'Só esta base. Clique no nome para aceitar qualquer uma do mesmo tipo.' : 'Qualquer base do mesmo tipo. Clique no nome para buscar só esta.')),
          session.effect.length > 0 && h('ul', { class: 'trade-effect' }, session.effect.map(t => h('li', {}, t))),
          h('div', { class: 'trade-options' },
            h('div', {}, h('span', {}, 'Raridade'), picker('Raridade', RARITY, session.rarityOption, filter('rarityOption'))),
            h('div', {}, h('span', {}, 'Nível do item'), h('div', { class: 'trade-range' }, field('Nível mínimo do item', 'mín', session.levelMin, v => { session.levelMin = v; }), field('Nível máximo do item', 'máx', session.levelMax, v => { session.levelMax = v; }))),
            h('div', {}, h('span', {}, 'Listado há'), picker('Listado há', LISTED, session.listedOption, filter('listedOption')))),
          h('section', { 'aria-label': 'Afixos' },
            rows.length === 0 && !shield ? h('p', { class: 'hint' }, 'Este item não tem afixos. A busca será só pelo nome ou tipo.')
              : [h('div', { class: 'trade-mods-head' }, rows.length > 0 ? all : h('span', {}), h('span', {}, 'mín'), h('span', {}, 'máx')),
                h('ul', { class: 'trade-mods' }, [shield, ...rows].filter(Boolean).map(row => h('li', {},
                  h('label', {}, h('input', { type: 'checkbox', checked: row.on, onchange: e => { row.on = e.target.checked; syncAll(); } }), h('span', {}, row.text)),
                  row.value != null && field('Mínimo de ' + row.text, 'mín', row.min, v => { row.min = v; }),
                  row.value != null && field('Máximo de ' + row.text, 'máx', row.max, v => { row.max = v; }))))]),
          h('div', { class: 'trade-modes', role: 'group', 'aria-label': 'Valores pedidos' },
            h('button', { 'aria-pressed': String(!session.broad), onclick: () => setBroad(false) }, 'Preço rápido'),
            h('button', { 'aria-pressed': String(session.broad), onclick: () => setBroad(true) }, 'Amplo (-10%)')),
          h('div', { class: 'trade-actions' },
            h('button', { class: 'trade-go', disabled: waiting, onclick: () => search() }, icon('search'), 'Pesquisar'),
            onBrowser && h('button', { class: 'trade-browser', disabled: waiting, title: 'Abre esta busca na página de trade dentro do app, para você mudar os filtros lá.', onclick: () => search(true) }, icon('out'), 'Abrir no navegador')),
          h('section', { 'aria-label': 'Anúncios', class: 'trade-results' },
            h('div', { class: 'trade-filters' },
              picker('Moeda', CURRENCY.map(([id, text, coins]) => [id, text, coins.map(c => coinImage(c, ''))]), session.currencyOption, filter('currencyOption')),
              picker('Venda', STATUS, session.status, filter('status'))),
            answer?.listings?.length > 0 && h('div', { class: 'trade-count' }, h('span', {}, `${answer.listings.length} mais baratos de ${answer.total.toLocaleString('pt-BR')}`), h('span', {}, 'Liga ' + answer.league),
              h('button', { class: 'trade-tool', 'aria-label': 'Buscar de novo', title: 'Buscar de novo', onclick: () => search() }, icon('reload'))),
            listings())));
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
