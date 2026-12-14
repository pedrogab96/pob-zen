'use strict';
// Talks to the engine. Each request gets a number, and the reply comes back with the same number.
const Engine = (() => {
  const TIMEOUT_MS = 90000;
  const pending = new Map();
  let lastId = 0;
  let onCrash = () => {}, onBusyChange = () => {};

  // quiet: view request (zoom, drag, hover). It does not show "Calculating" or lock the buttons.
  function request(command, data = {}, { quiet = false } = {}) {
    const n = ++lastId;
    return new Promise((resolve, fail) => {
      const timer = setTimeout(() => onCrash('O motor demorou demais para responder.'), TIMEOUT_MS);
      pending.set(n, { resolve, fail, timer, quiet });
      Host.send('engine', { data: { n, command, ...data } });
      onBusyChange();
    }).finally(onBusyChange);
  }

  function receive(reply) {
    const entry = pending.get(reply.n);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(reply.n);
    if (reply.error !== undefined) entry.fail(new Error(reply.error)); else entry.resolve(reply.ok);
  }

  // Fails every request waiting, with no error text (the caller decides what to show).
  function failAll() {
    for (const entry of pending.values()) { clearTimeout(entry.timer); entry.fail(new Error('')); }
    pending.clear();
  }

  return {
    init(handlers) {
      onCrash = handlers.onCrash;
      onBusyChange = handlers.onBusyChange;
      Host.on('engine', message => receive(message.data));
      Host.on('engineCrashed', () => onCrash('O motor parou de repente.'));
    },
    request,
    failAll,
    busy: () => [...pending.values()].some(entry => !entry.quiet),
  };
})();
