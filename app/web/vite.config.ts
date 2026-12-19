import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The window only accepts files from its own origin (CSP default-src 'self'), so nothing may be inlined as data: or as inline script.
// Two pages: the app itself and the small price window that opens over the game (Ctrl+D).
export default defineConfig({
  base: '/app/',
  plugins: [react()],
  build: {
    outDir: '../screen/app', emptyOutDir: true, assetsInlineLimit: 0, modulePreload: false, target: 'chrome120',
    rollupOptions: { input: { index: 'index.html', 'trade-overlay': 'trade-overlay.html' } },
  },
});
