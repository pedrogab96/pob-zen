// Drives the app's real window (WebView2) for tests, through the browser's debugging port. The person's own app data is not used,
// unless OFICINA_PROFILE names a folder (a copy of the app profile, for a test that needs the trade site sign-in).
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = ms => new Promise(r => setTimeout(r, ms));
// exe may be a window that is already open ({ child }): then only another page of the same app is attached (match = part of its address).
export async function openWindow(exe, args = [], port = 9333, match = 'index.html') {
  const started = performance.now();
  const attached = typeof exe !== 'string', child = attached ? exe.child : spawn(exe, args, { env: { ...process.env, OFICINA_NO_RESTORE: process.env.OFICINA_RESTORE ? "" : "1", WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}${process.env.EXTRA_ARGS ? " " + process.env.EXTRA_ARGS : ""}`, WEBVIEW2_USER_DATA_FOLDER: process.env.OFICINA_PROFILE ?? mkdtempSync(join(tmpdir(), 'pobzen-')) } });
  let page;
  for (let i = 0; !page && i < 300; i++) { await sleep(50); page = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(t => t.type === 'page' && t.url.includes(match)), () => null); }
  if (!page) { child.kill(); throw new Error('the window did not open'); }
  const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(), problems = [];
  await new Promise(r => ws.addEventListener('open', r));
  let n = 0;
  ws.addEventListener('message', m => {
    const d = JSON.parse(m.data);
    if (d.id) { waiting.get(d.id)?.(d); waiting.delete(d.id); }
    else if (d.method === 'Runtime.exceptionThrown') problems.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') problems.push(d.params.entry.text + ' ' + (d.params.entry.url ?? ''));
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') problems.push(d.params.args.map(a => a.value ?? a.description).join(' '));
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++n; waiting.set(id, d => (d.error ? reject(new Error(d.error.message)) : resolve(d.result))); ws.send(JSON.stringify({ id, method, params })); });
  for (const d of ['Runtime', 'Log', 'Page']) await send(d + '.enable');
  const run = async code => { const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const again = code => run(code).catch(e => { if (/context was destroyed|Cannot find context|navigated or closed/.test(e.message)) return sleep(100).then(() => again(code)); throw e; }); // the page was still loading
  // Waits for a condition of the page. Answers how long it took, measured in the page itself.
  const until = (cond, what = cond, limit = 60000) => again(`new Promise((ok, no) => { const t = performance.now(); (function look() { let y = false; try { y = !!(${cond}); } catch {} if (y) ok(performance.now() - t); else if (performance.now() - t > ${limit}) no(new Error(${JSON.stringify('waited too long: ' + what)})); else setTimeout(look, 8); })(); })`);
  const KEYS = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, ' ': 32 };
  const key = async (k, modifiers = 0) => { const p = { key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: KEYS[k], modifiers }; await send('Input.dispatchKeyEvent', { type: 'keyDown', ...p, ...(k === 'Enter' ? { text: '\r' } : k === ' ' ? { text: ' ' } : {}) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); };
  const find = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(x => x.offsetParent !== null && (${JSON.stringify(text ?? '')} === '' || x.textContent.trim().startsWith(${JSON.stringify(text ?? '')})))`;
  const mouse = async (selector, text, click = true) => {
    const at = await run(`(() => { const x = ${find(selector, text)}; if (!x) return null; x.scrollIntoView({ block: 'nearest' }); const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, off: x.disabled }; })()`);
    if (!at) throw new Error(`could not find ${selector} ${text ?? ''}`);
    if (at.off) throw new Error(`desativado: ${selector} ${text ?? ''}`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    if (click) for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  };
  return {
    child, started, problems, send, run, until, key, sleep, click: (s, t) => mouse(s, t), hover: (s, t) => mouse(s, t, false),
    type: text => send('Input.insertText', { text }),
    size: (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }),
    shot: async file => writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')),
    close: () => { try { ws.close(); } catch {} if (!attached) child.kill(); },
  };
}
