'use strict';
// Ponte com o app (WebView2): manda mensagens para a janela e entrega a ela as respostas por tipo.
const Host = (() => {
  const webview = window.chrome.webview;
  const handlers = {};
  webview.addEventListener('message', ({ data }) => handlers[data.tipo]?.(data));
  return {
    send(tipo, corpo = {}) { webview.postMessage({ tipo, ...corpo }); },
    on(tipo, fn) { handlers[tipo] = fn; },
  };
})();
