'use strict';
// Bridge with the app (WebView2): sends messages to the window and hands it the replies by type.
const Host = (() => {
  const webview = window.chrome.webview;
  const handlers = {};
  webview.addEventListener('message', ({ data }) => handlers[data.type]?.(data));
  return {
    send(type, body = {}) { webview.postMessage({ type, ...body }); },
    on(type, fn) { handlers[type] = fn; },
  };
})();
