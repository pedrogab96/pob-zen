'use strict';
// Ajudas de tela: achar elementos, montar HTML, formatar números e mostrar avisos.
const Dom = (() => {
  const byId = id => document.getElementById(id);

  // Cria um elemento. Atributo que começa com "on" vira evento; true vira atributo vazio; false e null somem.
  function h(tag, atributos, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(atributos ?? {})) {
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else if (v !== false && v != null) e.setAttribute(k, v);
    }
    e.append(...filhos.flat().filter(f => f != null && f !== false));
    return e;
  }

  const numero = (n, casas) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

  // Quanto mudou entre duas medidas. Sem mudança visível, devolve null.
  function diferenca(agora, era) {
    if (agora?.n === undefined || era?.n === undefined) return agora?.texto === era?.texto ? null : { texto: 'mudou', classe: '' };
    const d = agora.n - era.n;
    if (Math.abs(d) < 0.5 * 10 ** -agora.casas) return null;
    return { texto: (d > 0 ? '+' : '−') + numero(Math.abs(d), agora.casas) + (agora.sufixo ?? ''), classe: d > 0 !== !!agora.menorMelhor ? 'melhor' : 'pior' };
  }
  const marca = d => d ? h('em', { class: d.classe }, d.texto) : '';

  // Uma linha de efeito de item ou passiva. Linha que o motor não calcula sai apagada.
  const statLine = l => h('li', { class: l.fora ? 'naoconta' : null }, l.t, l.fora && h('small', {}, ' (o motor não calcula)'));

  // Faixa de aviso no topo. Texto vazio esconde a faixa.
  function notice(texto, erro = false, acao) {
    const r = byId('recado');
    r.hidden = !texto;
    r.classList.toggle('erro', erro);
    r.firstElementChild.textContent = texto;
    byId('recadoAcao').hidden = !acao;
    if (acao) { byId('recadoAcao').textContent = acao[0]; byId('recadoAcao').onclick = acao[1]; }
  }

  return { byId, h, numero, diferenca, marca, statLine, notice };
})();
