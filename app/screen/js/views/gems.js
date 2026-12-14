'use strict';
// Skill groups and editable gem values belong to PoB. Toolkit supplies local artwork and reference text.
const Gems = (() => {
  const { h, byId } = Dom;
  let selectedGroup = 0, selectedGem = 0;
  let renderedState, pickerVersion = 0, searchTimer;
  const key = (group, gem) => `${group.index}:${gem.index}`;
  const kindName = { active: 'Habilidade', spirit: 'Gema de espírito', support: 'Suporte' };

  function icon(gem, large = false) {
    const frame = h('span', { class: 'gem-icon gem-color-' + (gem.color || 0) + (large ? ' gem-icon-large' : ''), 'aria-hidden': 'true' },
      h('span', { class: 'gem-fallback' }, gem.support ? '◆' : '✦'));
    Catalog.buildGem(gem).then(data => {
      const path = large ? data?.art || data?.image : data?.image;
      if (!path) { frame.title = 'Imagem indisponível'; return; }
      const image = h('img', { src: path, alt: '', draggable: 'false', onerror: () => image.remove() });
      image.addEventListener('load', () => frame.firstElementChild.hidden = true);
      frame.append(image);
    }).catch(() => { frame.title = 'Imagem indisponível'; });
    return frame;
  }

  function choose(group, gem) {
    ++pickerVersion; clearTimeout(searchTimer);
    selectedGroup = group.index; selectedGem = gem.index;
    for (const button of byId('gemSkills').querySelectorAll('[data-gem]')) {
      button.setAttribute('aria-pressed', String(button.dataset.gem === key(group, gem)));
    }
    renderDetail(group, gem);
    if (window.matchMedia('(max-width: 950px)').matches) byId('gemDetail').scrollIntoView({ block: 'start' });
  }

  function gemButton(group, gem) {
    return h('button', { class: 'gem-socket' + (!gem.enabled ? ' gem-disabled' : '') + (gem.error || gem.unsupported ? ' gem-warning' : ''),
      'data-gem': key(group, gem), 'aria-pressed': String(group.index === selectedGroup && gem.index === selectedGem),
      'aria-label': `${gem.name}, ${gem.support ? 'suporte' : 'habilidade'}, nível ${gem.level}${!gem.enabled ? ', desativada' : ''}`,
      title: gem.name, onclick: () => choose(group, gem) },
      icon(gem), h('span', { class: 'gem-socket-name' }, gem.name),
      h('small', {}, !gem.enabled ? 'Desativada' : `Nível ${gem.level}`));
  }

  function groupRow(group) {
    const active = group.gems.filter(gem => !gem.support);
    const supports = group.gems.filter(gem => gem.support);
    return h('article', { class: 'gem-group' + (!group.enabled ? ' gem-group-disabled' : '') },
      h('div', { class: 'gem-group-heading' }, h('span', { class: 'gem-group-index' }, String(group.index).padStart(2, '0')),
        h('span', {}, group.label || active[0]?.name || 'Grupo de gemas'),
        group.main && h('small', { class: 'gem-main-badge' }, 'Em cálculo'),
        !group.enabled && h('small', {}, 'Grupo desativado')),
      h('div', { class: 'gem-group-links' },
        h('div', { class: 'gem-active-list' }, active.map(gem => gemButton(group, gem))),
        supports.length > 0 && h('div', { class: 'gem-support-list', 'aria-label': 'Suportes deste grupo' }, supports.map(gem => gemButton(group, gem)))),
      group.source && h('p', { class: 'hint gem-source' }, 'Origem: ' + group.source.replace(/^Item:\d+:/, '')),
      h('div', { class: 'gem-group-actions' }, h('button', { onclick: () => showPicker(group) }, 'Adicionar gema')));
  }

  function showPicker(group, replacing) {
    clearTimeout(searchTimer);
    const search = h('input', { type: 'search', placeholder: 'Nome da gema, em inglês', 'aria-label': 'Buscar gema', autocomplete: 'off' });
    const kind = h('select', { 'aria-label': 'Tipo de gema' },
      h('option', { value: 'all' }, 'Todas'), h('option', { value: 'active' }, 'Habilidades'), h('option', { value: 'support' }, 'Suportes'));
    kind.value = group.index === 0 ? 'active' : replacing ? replacing.support ? 'support' : 'active' : group.gems.some(g => !g.support) ? 'support' : 'active';
    kind.disabled = group.index === 0;
    const status = h('p', { class: 'hint', role: 'status' });
    const results = h('div', { class: 'gem-picker-results' });
    const load = async () => {
      const version = ++pickerVersion;
      status.textContent = 'Buscando gemas…';
      results.replaceChildren();
      try {
        const reply = await Engine.request('gem_search', { text: search.value.trim(), kind: kind.value }, { quiet: true });
        if (version !== pickerVersion || !results.isConnected) return;
        status.textContent = reply.total ? `${reply.total === 1 ? '1 gema encontrada' : `${reply.total} gemas encontradas`}${reply.total > reply.list.length ? `. Mostrando ${reply.list.length}; refine a busca` : ''}.` : 'Nenhuma gema encontrada.';
        results.replaceChildren(...reply.list.map(gem => h('button', { class: 'gem-picker-option', onclick: () => {
          Build.change(`${gem.name}: ${replacing ? 'gema trocada' : 'gema adicionada'}`, replacing ? 'gem_replace' : 'gem_add',
            { group: group.index, ...(replacing ? { gem: replacing.index } : {}), id: gem.id });
        } }, icon(gem), h('span', {}, h('strong', {}, gem.name), h('small', {}, gem.unsupported ? 'O motor não calcula esta gema' : gem.support ? 'Suporte' : 'Habilidade')))));
      } catch (error) {
        if (version !== pickerVersion || !results.isConnected) return;
        status.textContent = error.message || 'Não consegui buscar as gemas.';
        results.replaceChildren(h('button', { onclick: load }, 'Tentar de novo'));
      }
    };
    search.addEventListener('input', () => { ++pickerVersion; clearTimeout(searchTimer); results.replaceChildren(); status.textContent = 'Buscando gemas…'; searchTimer = setTimeout(load, 180); });
    kind.addEventListener('change', () => { clearTimeout(searchTimer); load(); });
    const close = () => {
      ++pickerVersion; clearTimeout(searchTimer);
      const selected = State.current.skillGroups.find(g => g.index === selectedGroup);
      const gem = selected?.gems.find(g => g.index === selectedGem);
      if (gem) renderDetail(selected, gem); else emptyDetail(selected);
    };
    const panel = h('div', { class: 'gem-picker' },
      h('div', { class: 'gem-picker-heading' }, h('h3', {}, replacing ? 'Trocar ' + replacing.name : group.index ? 'Adicionar ao grupo ' + group.index : 'Adicionar habilidade'), h('button', { onclick: close }, 'Fechar seleção')),
      h('p', { class: 'hint' }, 'Gemas disponíveis no motor atual. Ao trocar, o nível será ajustado para a nova gema; a qualidade é mantida.'),
      h('div', { class: 'gem-picker-search' }, search, kind), status, results);
    const host = replacing && byId('gemPickerHost');
    if (host) host.replaceChildren(panel); else byId('gemDetail').replaceChildren(panel);
    panel.scrollIntoView({ block: window.matchMedia('(max-width: 950px)').matches ? 'start' : 'nearest' });
    search.focus({ preventScroll: true });
    load();
  }

  function emptyDetail(group) {
    byId('gemDetail').replaceChildren(h('p', { class: 'hint' }, group ? 'Este grupo está vazio.' : 'Esta build não tem gemas.'),
      h('button', { onclick: () => showPicker(group || { index: 0, gems: [] }) }, group ? 'Adicionar gema' : 'Adicionar habilidade'));
  }

  function renderDetail(group, gem) {
    const reference = h('div', { class: 'gem-reference' }, h('p', { class: 'hint' }, 'Carregando descrição…'));
    const level = h('input', { type: 'number', min: '1', max: '40', step: '1', value: gem.level, 'aria-label': 'Nível da gema', disabled: gem.readOnly });
    const quality = h('input', { type: 'number', min: '0', max: '100', step: '1', value: gem.quality || 0, 'aria-label': 'Qualidade da gema', disabled: gem.readOnly });
    const enabled = h('input', { type: 'checkbox', 'aria-label': 'Gema ativada', disabled: gem.readOnly });
    enabled.checked = gem.enabled;
    const apply = () => {
      if (!level.checkValidity() || !quality.checkValidity()) { level.reportValidity(); quality.reportValidity(); return; }
      const next = { group: group.index, gem: gem.index, level: Number(level.value), quality: Number(quality.value), enabled: enabled.checked };
      if (next.level === gem.level && next.quality === (gem.quality || 0) && next.enabled === gem.enabled) return Dom.notice('Os valores da gema estão iguais.');
      Build.change(`${gem.name}: gema alterada`, 'gem_update', next);
    };
    const req = gem.requirements || {};
    const requirements = [[req.level, 'nível'], [req.strength, 'Strength'], [req.dexterity, 'Dexterity'], [req.intelligence, 'Intelligence']]
      .filter(([value]) => value > 0).map(([value, label]) => `${value} ${label}`).join(' · ');
    byId('gemDetail').replaceChildren(...[
      h('button', { class: 'gem-back', onclick: () => {
        const button = byId('gemSkills').querySelector('[aria-pressed="true"]');
        button?.scrollIntoView({ block: 'center' }); button?.focus({ preventScroll: true });
      } }, 'Voltar às habilidades'),
      h('div', { class: 'gem-detail-heading' }, h('small', {}, gem.support ? 'SUPORTE' : 'HABILIDADE'), h('h2', {}, gem.name),
        h('p', { class: 'hint' }, `Grupo ${group.index}${group.main ? ' · Usado no cálculo atual' : ''}`)),
      icon(gem, true), reference,
      requirements && h('p', { class: 'gem-requirements' }, 'Requisitos da gema: ' + requirements),
      (!group.enabled || !gem.enabled) && h('p', { class: 'gem-alert' }, !group.enabled ? 'Este grupo está desativado na build.' : 'Esta gema está desativada na build.'),
      gem.error && h('p', { class: 'gem-alert' }, gem.error),
      gem.unsupported && h('p', { class: 'gem-alert' }, 'O motor atual não calcula esta habilidade.'),
      h('div', { class: 'gem-edit' },
        h('div', { class: 'gem-edit-values' }, h('label', {}, 'Nível', level), h('label', {}, 'Qualidade (%)', quality)),
        h('label', { class: 'gem-enabled' }, enabled, 'Ativada na build'),
        gem.readOnly ? h('p', { class: 'hint' }, 'Habilidade concedida por item ou passiva. Altere a origem dela.') : h('button', { class: 'strong', onclick: apply }, 'Aplicar e comparar')),
      !gem.readOnly && h('div', { class: 'gem-detail-actions' },
        h('button', { onclick: () => showPicker(group, gem) }, 'Trocar gema'),
        h('button', { onclick: () => Build.change(`${gem.name}: gema removida`, 'gem_remove', { group: group.index, gem: gem.index }) }, 'Remover gema')),
      h('div', { id: 'gemPickerHost' }),
      h('p', { class: 'hint gem-detail-note' }, 'Os suportes pertencem ao grupo da build. O motor decide quais se aplicam a cada habilidade.')].filter(child => child != null && child !== false));
    Catalog.buildGem(gem).then(data => {
      reference.replaceChildren(data ? h('div', {},
        h('p', { class: 'gem-tags' }, [kindName[data.kind], ...(data.tags || [])].filter(Boolean).join(' · ')),
        h('p', {}, data.description || 'Sem descrição no catálogo local.')) : h('p', { class: 'hint' }, 'Sem descrição no catálogo local.'));
    }).catch(() => reference.replaceChildren(h('p', { class: 'hint' }, 'Descrição indisponível.')));
  }

  function render() {
    ++pickerVersion; clearTimeout(searchTimer);
    if (renderedState !== State.current && State.current.gemSelection) {
      selectedGroup = State.current.gemSelection.group; selectedGem = State.current.gemSelection.gem;
    }
    renderedState = State.current;
    const groups = State.current.skillGroups || [];
    let group = groups.find(g => g.index === selectedGroup) || groups.find(g => g.main && g.gems.length) || groups.find(g => g.gems.length);
    const gem = group?.gems.find(g => g.index === selectedGem) || group?.gems[0];
    if (gem) { selectedGroup = group.index; selectedGem = gem.index; }
    const attrs = State.current.attributes;
    byId('gemSkills').replaceChildren(
      h('div', { class: 'gem-page-heading' }, h('small', {}, 'SEU PERSONAGEM'), h('h2', {}, 'Gemas e habilidades'),
        h('p', { class: 'hint' }, 'Escolha uma gema para ver os detalhes e ajustar a build.'),
        h('button', { class: 'gem-new-skill', onclick: () => showPicker({ index: 0, gems: [] }) }, 'Adicionar habilidade')),
      h('div', { class: 'gem-attributes' }, ...['Strength', 'Dexterity', 'Intelligence'].map((name, i) => h('span', { class: 'gem-attribute-' + (i + 1) }, h('small', {}, name), h('b', {}, attrs[name])))),
      h('div', { class: 'gem-groups' }, groups.map(groupRow)));
    if (gem) renderDetail(group, gem);
    else emptyDetail(group);
  }

  return { render };
})();
