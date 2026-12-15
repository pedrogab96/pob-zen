// Test client: talks to the app's engine process without opening the window.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

// OFICINA_EXE overrides the path, to test a package built somewhere else.
export const EXE = process.env.OFICINA_EXE ?? fileURLToPath(new URL('../dist/OficinaDeBuilds/OficinaDeBuilds.exe', import.meta.url));

// Starts one engine process (of the given package). request(name, data) returns a promise with the reply; close() stops the process.
export function startEngine(exe = EXE) {
  const child = spawn(exe, ['--engine']), waiting = new Map();
  let lastId = 0;
  createInterface({ input: child.stdout }).on('line', line => {
    if (!line.startsWith('@@')) return;
    const reply = JSON.parse(line.slice(2));
    waiting.get(reply.n)?.(reply);
  });
  return {
    request: (name, data = {}) => new Promise((resolve, reject) => {
      const id = ++lastId;
      waiting.set(id, reply => reply.error !== undefined ? reject(new Error(reply.error)) : resolve(reply.ok));
      child.stdin.write(JSON.stringify({ n: id, command: name, ...data }) + '\n');
    }),
    close: () => child.kill(),
  };
}
