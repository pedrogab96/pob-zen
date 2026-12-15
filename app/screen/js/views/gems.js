'use strict';
// Skill groups and editable gem values belong to PoB. Toolkit supplies local artwork and reference text.
const Gems = (() => {
  const { h, byId } = Dom;
  let selectedGroup = 0, selectedGem = 0;
  let renderedState;
  let detailsOpen = false;
  const key = (group, gem) => `${group.index}:${gem.index}`;
  const kindName = { active: 'Habilidade', spirit: 'Gema de espírito', support: 'Suporte' };

  // The gem window: group null starts a new skill, replacing swaps that gem.
  const pick = (group, replacing) => GemPicker.open({ group, replacing, onClose: changed => { if (changed) reveal(); } });

  // The window rebuilds the list behind it, so the focus goes back to the gem it touched last.
  function reveal() {
    const button = byId('gemSkills').querySelector(`[data-gem="${selectedGroup}:${selectedGem}"]`);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest' });
  }

  function setDetailsOpen(open) {
    detailsOpen = open;
    byId('gemDetail').hidden = !open;
    byId('gems').classList.toggle('gem-details-open', open);
    for (const button of byId('gemSkills').querySelectorAll('.gem-details-link')) {
      button.setAttribute('aria-expanded', String(open && button.dataset.detailGem === `${selectedGroup}:${selectedGem}`));
    }
  }

  function closeDetails() {
    setDetailsOpen(false);
    const button = byId('gemSkills').querySelector(`[data-detail-gem="${selectedGroup}:${selectedGem}"]`);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest' });
  }

  function choose(group, gem, open = true) {
    selectedGroup = group.index; selectedGem = gem.index;
    for (const button of byId('gemSkills').querySelectorAll('[data-gem]')) {
      button.setAttribute('aria-pressed', String(button.dataset.gem === key(group, gem)));
    }
    setDetailsOpen(open);
    if (open) {
      renderDetail(group, gem);
      byId('gemDetail').querySelector('button')?.focus({ preventScroll: true });
      if (window.matchMedia('(max-width: 950px)').matches) byId('gemDetail').scrollIntoView({ block: 'start' });
    }
  }

  function gemButton(group, gem) {
    const name = `${gem.name} no grupo ${group.index}`;
    const level = h('input', { type: 'number', min: '1', max: '40', step: '1', value: gem.level, 'aria-label': 'Nível de ' + name, disabled: gem.readOnly });
    const quality = h('input', { type: 'number', min: '0', max: '100', step: '1', value: gem.quality || 0, 'aria-label': 'Qualidade de ' + name, title: 'Qualidade (%)', disabled: gem.readOnly });
    const apply = event => {
      event.preventDefault();
      if (!level.checkValidity() || !quality.checkValidity()) return;
      const nextLevel = Number(level.value), nextQuality = Number(quality.value);
      if (nextLevel === gem.level && nextQuality === (gem.quality || 0)) return;
      Build.change(`${gem.name}: nível e qualidade alterados`, 'gem_update', { group: group.index, gem: gem.index, level: nextLevel, quality: nextQuality });
    };
    const slot = h('button', { class: 'gem-socket' + (!gem.enabled ? ' gem-disabled' : '') + (gem.error || gem.unsupported ? ' gem-warning' : ''),
      'data-gem': key(group, gem), 'aria-pressed': String(group.index === selectedGroup && gem.index === selectedGem),
      'aria-label': `${gem.name}, ${gem.support ? 'suporte' : 'habilidade'}, nível ${gem.level}${!gem.enabled ? ', desativada' : ''}`,
      title: gem.readOnly ? 'Ver ' + gem.name : 'Trocar ' + gem.name, onclick: () => { choose(group, gem, gem.readOnly); if (!gem.readOnly) pick(group, gem); } },
      GemIcon(gem), h('span', { class: 'gem-socket-name' }, gem.name),
      h('small', {}, !gem.enabled ? 'Desativada' : `Nível ${gem.level}`));
    return h('div', { class: 'gem-entry', 'data-gem-entry': key(group, gem) },
      !gem.readOnly && h('button', { class: 'gem-remove', 'aria-label': 'Remover ' + name, title: 'Remover ' + gem.name,
        onclick: () => Build.change(`${gem.name}: gema removida`, 'gem_remove', { group: group.index, gem: gem.index }) }, '×'),
      slot,
      h('form', { class: 'gem-inline-edit', onsubmit: apply }, h('label', {}, 'Nível', level), h('label', { title: 'Qualidade (%)' }, 'Qual.', quality),
        h('button', { type: 'submit', 'aria-label': 'Aplicar valores de ' + name, title: 'Aplicar nível e qualidade', disabled: gem.readOnly }, '✓')),
      h('button', { class: 'gem-details-link', 'data-detail-gem': key(group, gem), 'aria-controls': 'gemDetail',
        'aria-expanded': String(detailsOpen && group.index === selectedGroup && gem.index === selectedGem),
        onclick: () => choose(group, gem), 'aria-label': 'Detalhes de ' + name }, 'Detalhes'));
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
        h('div', { class: 'gem-support-list', 'aria-label': 'Suportes deste grupo' }, supports.map(gem => gemButton(group, gem)),
          h('button', { class: 'gem-add-socket', 'aria-label': 'Adicionar gema ao grupo ' + group.index, onclick: () => pick(group) },
            h('span', { 'aria-hidden': 'true' }, '+'), h('small', {}, 'Adicionar')))),
      group.source && h('p', { class: 'hint gem-source' }, 'Origem: ' + group.source.replace(/^Item:\d+:/, '')));
  }

  function renderDetail(group, gem) {
    const reference = h('div', { class: 'gem-reference' }, h('p', { class: 'hint' }, 'Carregando descrição…'));
    const enabled = h('input', { type: 'checkbox', 'aria-label': 'Gema ativada', disabled: gem.readOnly });
    enabled.checked = gem.enabled;
    enabled.addEventListener('change', () => Build.change(`${gem.name}: ${enabled.checked ? 'gema ativada' : 'gema desativada'}`,
      'gem_update', { group: group.index, gem: gem.index, enabled: enabled.checked }));
    const req = gem.requirements || {};
    const requirements = [[req.level, 'nível'], [req.strength, 'Strength'], [req.dexterity, 'Dexterity'], [req.intelligence, 'Intelligence']]
      .filter(([value]) => value > 0).map(([value, label]) => `${value} ${label}`).join(' · ');
    byId('gemDetail').replaceChildren(...[
      h('button', { class: 'gem-close-details', onclick: closeDetails }, 'Fechar detalhes'),
      h('div', { class: 'gem-detail-heading' }, h('small', {}, gem.support ? 'SUPORTE' : 'HABILIDADE'), h('h2', {}, gem.name),
        h('p', { class: 'hint' }, `Grupo ${group.index}${group.main ? ' · Usado no cálculo atual' : ''}`),
        h('p', { class: 'hint' }, `Nível ${gem.level} · Qualidade ${gem.quality || 0}%`)),
      GemIcon(gem, true), reference,
      requirements && h('p', { class: 'gem-requirements' }, 'Requisitos da gema: ' + requirements),
      (!group.enabled || !gem.enabled) && h('p', { class: 'gem-alert' }, !group.enabled ? 'Este grupo está desativado na build.' : 'Esta gema está desativada na build.'),
      gem.error && h('p', { class: 'gem-alert' }, gem.error),
      gem.unsupported && h('p', { class: 'gem-alert' }, 'O motor atual não calcula esta habilidade.'),
      group.source && h('p', { class: 'hint gem-detail-note' }, 'Origem: ' + group.source.replace(/^Item:\d+:/, '')),
      h('div', { class: 'gem-edit' },
        h('label', { class: 'gem-enabled' }, enabled, 'Ativada na build'),
        gem.readOnly && h('p', { class: 'hint' }, 'Habilidade concedida por item ou passiva. Altere a origem dela.')),
      h('p', { class: 'hint gem-detail-note' }, 'Os suportes pertencem ao grupo da build. O motor decide quais se aplicam a cada habilidade.')].filter(child => child != null && child !== false));
    Catalog.buildGem(gem).then(data => {
      reference.replaceChildren(data ? h('div', {},
        h('p', { class: 'gem-tags' }, [kindName[data.kind], ...(data.tags || [])].filter(Boolean).join(' · ')),
        h('p', {}, data.description || 'O jogo não traz descrição para esta gema.')) : h('p', { class: 'hint' }, 'Sem descrição no catálogo local.'));
    }).catch(() => reference.replaceChildren(h('p', { class: 'hint' }, 'Descrição indisponível.')));
  }

  function render() {
    if (renderedState !== State.current && State.current.gemSelection) {
      selectedGroup = State.current.gemSelection.group; selectedGem = State.current.gemSelection.gem;
    }
    renderedState = State.current;
    const groups = State.current.skillGroups || [];
    let group = groups.find(g => g.index === selectedGroup) || groups.find(g => g.main && g.gems.length) || groups.find(g => g.gems.length);
    const gem = group?.gems.find(g => g.index === selectedGem) || group?.gems[0];
    if (gem) { selectedGroup = group.index; selectedGem = gem.index; }
    const requirements = State.current.gemRequirements;
    byId('gemSkills').replaceChildren(
      h('div', { class: 'gem-page-heading' }, h('small', {}, 'SEU PERSONAGEM'), h('h2', {}, 'Gemas e habilidades'),
        h('p', { class: 'hint' }, 'Clique na gema para trocar, use + para adicionar e × para remover.'),
        h('button', { class: 'gem-new-skill', onclick: () => pick(null) }, 'Adicionar habilidade')),
      h('section', { class: 'gem-requirements-bar', 'aria-label': 'Requisitos das gemas' }, h('h3', {}, 'Requisitos das gemas'),
        h('p', { class: 'hint' }, requirements?.ignored ? 'O motor informa que os requisitos de atributos são ignorados nesta build.' : 'Habilidades e suportes considerados pelo motor. Equipamentos ficam fora desta faixa.'),
        requirements ? h('div', { class: 'gem-attributes' }, requirements.attributes.map((attr, index) =>
          h('span', { class: 'gem-attribute-' + (index + 1), 'data-gem-requirement': attr.name, title: attr.sources.join('\n') },
            h('small', {}, attr.name), h('b', {}, Dom.formatNumber(attr.required, 0)),
            h('small', { class: attr.met ? 'gem-requirement-met' : 'gem-requirement-unmet' }, attr.met ? 'Atendido' : 'Não atendido')))) :
          h('p', { class: 'hint' }, 'O motor não informou os requisitos das gemas.')),
      h('div', { class: 'gem-groups' }, groups.map(groupRow)));
    setDetailsOpen(detailsOpen && !!gem);
    if (detailsOpen) renderDetail(group, gem);
    else byId('gemDetail').replaceChildren();
  }

  return { render };
})();
