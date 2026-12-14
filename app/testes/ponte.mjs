// Cliente de teste: fala com o motor do aplicativo sem a janela.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const EXE = fileURLToPath(new URL('../dist/OficinaDeBuilds/OficinaDeBuilds.exe', import.meta.url));
export function motor() {
  const p = spawn(EXE, ['--motor']), espera = new Map();
  let ultimo = 0;
  createInterface({ input: p.stdout }).on('line', l => {
    if (!l.startsWith('@@')) return;
    const r = JSON.parse(l.slice(2));
    espera.get(r.n)?.(r);
  });
  return {
    pedir: (pedido, dados = {}) => new Promise((ok, falha) => {
      const n = ++ultimo;
      espera.set(n, r => r.erro !== undefined ? falha(new Error(r.erro)) : ok(r.ok));
      p.stdin.write(JSON.stringify({ n, pedido, ...dados }) + '\n');
    }),
    fechar: () => p.kill(),
  };
}
