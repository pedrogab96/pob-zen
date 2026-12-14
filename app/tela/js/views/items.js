'use strict';
// Equipamento: a grade de espaços da build e o painel do item escolhido (trocar, editar ou colar).
const Items = (() => {
  const { h } = Dom;
  const byId = Dom.byId;
  const FILES = [['Frascos e charms', e => /^(Flask|Charm)/.test(e.slot)], ['Joias', e => e.joia], ['Outros', () => true]];
  const partes = it => it.nome.split(/, (?=[^,]*$)/); // "Nome, Tipo base"

  function render() {
    const atual = State.current;
    const corpo = atual.itens.filter(e => BODY_SLOTS.includes(e.slot));
    let resto = atual.itens.filter(e => !BODY_SLOTS.includes(e.slot));
    byId('espacos').replaceChildren(h('div', { class: 'corpo' }, corpo.map(slotButton)), ...FILES.flatMap(([titulo, serve]) => {
      const meus = resto.filter(serve);
      resto = resto.filter(e => !serve(e));
      return meus.length ? [h('h3', {}, titulo), h('div', { class: 'fileira' }, meus.map(slotButton))] : [];
    }));

    const e = atual.itens.find(x => x.slot === State.slot) ?? atual.itens[0], it = e.item, nome = slotName(e.rotulo);
    const opcoes = e.opcoes.filter(o => o.id !== it?.id);
    const modeButton = (m, texto) => h('button', { id: 'modo-' + m, 'aria-expanded': String(State.mode === m), onclick: () => { State.mode = State.mode === m ? '' : m; render(); byId('textoItem')?.focus(); } }, texto);
    byId('item').replaceChildren(
      h('small', {}, nome),
      h('h3', { class: it && 'r-' + it.raridade }, it ? partes(it)[0] : 'Nenhum item aqui'),
      h('p', { class: 'dica' }, it && partes(it)[1]),
      h('ul', { class: 'linhas' }, it && it.linhas.map(Dom.statLine)),
      h('div', { class: 'modos' }, (it || opcoes.length > 0) && modeButton('trocar', 'Trocar ou tirar'), it && modeButton('editar', 'Editar'), modeButton('colar', 'Colar outro item')),
      State.mode === 'trocar' ? swapPanel(e, nome, opcoes) : State.mode ? textPanel(e, nome) : '');
  }

  function slotButton(e) {
    const [nome, base] = e.item ? partes(e.item) : ['Vazio'];
    return h('button', { 'data-slot': e.slot, 'aria-pressed': String(e.slot === State.slot), title: e.item?.nome, onclick: () => { State.slot = e.slot; State.mode = ''; render(); } },
      h('small', {}, slotName(e.rotulo)), h('span', { class: e.item ? 'r-' + e.item.raridade : 'nada' }, nome), base && h('small', {}, base));
  }

  function swapPanel(e, nome, opcoes) {
    const trocar = (id, frase) => () => Build.change(frase, 'item_trocar', { slot: e.slot, id });
    return h('div', { class: 'acao' },
      h('p', { class: 'dica' }, opcoes.length ? 'Itens desta build que servem aqui. Clique para usar e comparar.' : 'Esta build não tem outro item que sirva aqui.'),
      opcoes.map(o => h('button', { onclick: trocar(o.id, `${nome}: trocado por ${o.nome}`) }, o.nome)),
      e.item && h('button', { onclick: trocar(0, `${nome}: sem item`) }, 'Tirar e deixar vazio'));
  }

  function textPanel(e, nome) {
    const novo = State.mode === 'colar', it = e.item;
    const area = h('textarea', { id: 'textoItem', spellcheck: 'false', 'aria-label': 'Texto do item' });
    area.value = novo ? '' : it.texto;
    const aplicar = () => {
      const t = area.value.trim();
      if (!t) return Dom.notice('Cole o texto do item primeiro.', true);
      if (!novo && t === it.texto.trim()) return Dom.notice('O texto do item está igual. Mude alguma linha primeiro.', true);
      Build.change(r => `${nome}: ${r.itens.find(x => x.slot === e.slot).item.nome} ${novo ? 'colado' : 'editado'}`, 'item_texto', { slot: e.slot, texto: t, novo });
    };
    return h('div', { class: 'acao' },
      h('p', { class: 'dica' }, novo ? 'Cole o texto copiado do jogo em inglês ou exportado do Path of Building.' : 'Mude os números ou as linhas, em inglês. Se apagar ou criar um modificador implícito, acerte também o número em Implicits.'),
      area,
      h('button', { id: 'aplicar', class: 'forte', onclick: aplicar }, 'Usar e comparar'));
  }

  return { render };
})();
