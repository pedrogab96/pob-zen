import type { HostEvents, HostMessages } from './types';

interface WebView { postMessage(data: unknown): void; addEventListener(type: 'message', fn: (event: { data: unknown }) => void): void }
const webview = (): WebView | undefined => (window as unknown as { chrome?: { webview?: WebView } }).chrome?.webview;

const handlers = new Map<string, (message: never) => void>();

export const host = {
  send<K extends keyof HostMessages>(type: K, body: HostMessages[K]) { webview()?.postMessage({ type, ...body }); },
  on<K extends keyof HostEvents>(type: K, handler: (message: HostEvents[K]) => void) { handlers.set(type, handler as (message: never) => void); },
  // Only listens (the small windows over the game have their own ready message).
  listen() {
    webview()?.addEventListener('message', event => {
      const message = event.data as { type: string };
      handlers.get(message.type)?.(message as never);
    });
  },
  start() {
    host.listen();
    host.send('screenReady', {});
  },
};
