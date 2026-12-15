// The engine folder for tests and tools: the version in engine-version.txt, or OFICINA_ENGINE to try another one.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ENGINE_VERSION = process.env.OFICINA_ENGINE ?? readFileSync(new URL('../engine-version.txt', import.meta.url), 'utf8').trim();
export const ENGINE = fileURLToPath(new URL(`../../motores/${ENGINE_VERSION}/`, import.meta.url));
