// Local browser review using the real headless engine and a copied test build.
// Does not open or control the Windows application, or save changes to a build.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { ENGINE } from '../tests/engine-path.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const screen = resolve(root, 'app/screen');
const shared = resolve(root, '../../Shared/poe2-app');
const engine = spawn('py', ['-I', resolve(shared, 'prova-motor/run.py'),
  ENGINE, resolve(root, 'app/bridge/bridge.lua')], { windowsHide: true });
const pending = new Map();
let serial = 0;
createInterface({ input: engine.stdout }).on('line', line => {
  if (!line.startsWith('@@')) return;
  const data = JSON.parse(line.slice(2));
  const waiter = pending.get(data.n);
  if (waiter) { clearTimeout(waiter.timer); pending.delete(data.n); waiter.resolve(data); }
});
engine.stderr.on('data', bytes => process.stderr.write(bytes));
engine.on('exit', () => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('Motor encerrado')); } pending.clear(); });
const requestEngine = data => new Promise((resolveReply, reject) => {
  const n = ++serial;
  const timer = setTimeout(() => { pending.delete(n); reject(new Error('Motor demorou demais')); }, 45000);
  pending.set(n, { resolve: reply => resolveReply({ ...reply, n: data.n }), reject, timer });
  engine.stdin.write(JSON.stringify({ ...data, n }) + '\n');
});
const bootstrap = `(() => {
  const listeners = [];
  const emit = data => listeners.forEach(fn => fn({data}));
  window.chrome = { webview: {
    addEventListener: (_, fn) => listeners.push(fn),
    postMessage: async message => {
      if (message.type === 'screenReady' || message.type === 'open') {
        const file = await fetch('/__preview/build').then(r => r.json()); emit({type:'file', ...file});
      } else if (message.type === 'engine') {
        try { const data = await fetch('/__preview/engine', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(message.data)}).then(r => r.json()); emit({type:'engine', data}); }
        catch { emit({type:'engine', data:{n:message.data.n,error:'Falha no motor da prévia.'}}); }
      } else if (message.type === 'poeSession') emit({type:'poeSession', signedIn:true});
      else if (message.type === 'poeCharacters') emit({type:'poeCharacters', at:Date.now(), characters:[{name:'Teste', class:'Acolyte of Chayula', level:90, league:'Standard'}, {name:'Exemplo Bruxa', class:'Witch2', level:92, league:'Standard'}, {name:'Exemplo Caçador', class:'Ranger', level:11, league:'Conquerors of Wraeclast'}, {name:'Exemplo Druida', class:'Druid1', level:96, league:'Standard'}, {name:'Exemplo Mercenário', class:'Mercenary3', level:94, league:'Standard'}, {name:'Exemplo Monge', class:'Monk2', level:91, league:'Standard'}, {name:'Exemplo Feiticeira', class:'Sorceress', level:17, league:'Standard'}]});
      else if (message.type === 'poeSignOut') emit({type:'poeSignedOut'});
      else if (message.type === 'poeUpdate') emit({type:'poeUpdated', who:'Teste', character:window.__poeCharacter});
      else if (message.type === 'poeCharacter') emit({type:'poeCharacter', name:message.name, character:window.__poeCharacter}); // the page puts a made-up character here
      else if (message.type === 'save') emit({type:'error',text:'Prévia no navegador: salvar arquivo está disponível na janela do aplicativo.'});
    }
  }};
})();`;
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.webp':'image/webp' };
const port = Number(process.argv[2] ?? 8792);
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname === '/__preview/host.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bootstrap); return; }
    if (url.pathname === '/__preview/build') {
      res.setHeader('Content-Type', 'application/json');
      const file = process.argv[3] ?? 'Zencritic';  // a file of builds-teste, without .xml
      if (/[\\/]/.test(file)) throw new Error('Nome de build inválido');
      res.end(JSON.stringify({name: file, xml:await readFile(resolve(shared, `builds-teste/${file}.xml`), 'utf8')})); return;
    }
    if (url.pathname === '/__preview/engine' && req.method === 'POST') {
      if (req.headers.origin !== `http://127.0.0.1:${port}`) { res.writeHead(403); res.end(); return; }
      let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 5000000) throw new Error('Pedido grande demais'); }
      const reply = await requestEngine(JSON.parse(body));
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(reply)); return;
    }
    const target = resolve(screen, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!target.startsWith(screen + sep)) { res.writeHead(403); res.end(); return; }
    let data = await readFile(target);
    if (target === resolve(screen, 'index.html')) data = Buffer.from(data.toString().replace('<script src="js/texts.js">', '<script src="/__preview/host.js"></script>\n<script src="js/texts.js">'));
    res.setHeader('Content-Type', mime[extname(target)] ?? 'application/octet-stream'); res.setHeader('Cache-Control', 'no-store'); res.end(data);
  } catch (error) { res.writeHead(500, {'Content-Type':'text/plain'}); res.end(error.message); }
});
server.listen(port, '127.0.0.1', () => console.log(`Equipment preview: http://127.0.0.1:${port}`));
const stop = () => { engine.kill(); server.close(); process.exit(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
