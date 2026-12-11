import { readdirSync } from 'fs';
import { cwd } from 'process';

import { archiveStarter } from '@internals/tools/project';

/**
 * Export starters
 * - clean up package.json files to be externalized from pnpm workspace
 * - inline wireit scripts
 * - zip compress for easy download
 */
const root = cwd();
const dirs = readdirSync(root, { withFileTypes: true });
for (const dir of dirs) {
  if (
    dir.isDirectory() &&
    !dir.name.startsWith('.') &&
    dir.name !== 'dist' &&
    dir.name !== 'node_modules' &&
    existsSync(join(root, dir.name, 'package.json'))
  ) {
    await archiveStarter(dir.name, 'dist');
  }
}
