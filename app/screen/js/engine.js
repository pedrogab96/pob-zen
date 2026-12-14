'use strict';
// Conversa com o motor. Cada pedido ganha um número, e a resposta volta com o mesmo número.
const Engine = (() => {
  const TIMEOUT_MS = 90000;
  const pending = new Map();
  let lastId = 0;
  let onCrash = () => {}, onBusyChange = () => {};

  // silencioso: pedido de vista (zoom, arraste). Não mostra "Calculando" nem trava os botões.
  function request(pedido, dados = {}, { silencioso = false } = {}) {
    const n = ++lastId;
    return new Promise((ok, falha) => {
      const timer = setTimeout(() => onCrash('O motor demorou demais para responder.'), TIMEOUT_MS);
      pending.set(n, { ok, falha, timer, silencioso });
      Host.send('motor', { dados: { n, pedido, ...dados } });
      onBusyChange();
    }).finally(onBusyChange);
  }

  function receive(r) {
    const e = pending.get(r.n);
    if (!e) return;
    clearTimeout(e.timer);
    pending.delete(r.n);
    if (r.erro !== undefined) e.falha(new Error(r.erro)); else e.ok(r.ok);
  }

  // Desfaz todos os pedidos em espera, sem texto de erro (quem chama decide o que mostrar).
  function failAll() {
    for (const e of pending.values()) { clearTimeout(e.timer); e.falha(new Error('')); }
    pending.clear();
  }

  return {
    init(handlers) {
      onCrash = handlers.onCrash;
      onBusyChange = handlers.onBusyChange;
      Host.on('motor', m => receive(m.dados));
      Host.on('motorCaiu', () => onCrash('O motor parou de repente.'));
    },
    request,
    failAll,
    busy: () => [...pending.values()].some(e => !e.silencioso),
  };
})();
