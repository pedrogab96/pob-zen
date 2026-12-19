// Copies the item frames from the local engine folder. The art belongs to the game; the copies in public/moldura are kept in the repository on purpose (decided by the project owner).
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const version = readFileSync(join(here, '../../engine-version.txt'), 'utf8').trim();
const from = join(here, '../../../motores', version, 'src/Assets');
const to = join(here, '../public/moldura');
mkdirSync(to, { recursive: true });
for (const kind of ['rare', 'unique', 'magic', 'white', 'gem']) {
  for (const name of [`itemsheader${kind}left`, `itemsheader${kind}right`, `itemsheader${kind}middle`, `itemsseparator${kind}`]) copyFileSync(join(from, name + '.png'), join(to, name + '.png'));
}
