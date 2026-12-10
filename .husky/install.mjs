import { execFileSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { join, resolve } from 'node:path';
import husky from 'husky';

if (process.env.NODE_ENV === 'production' || process.env.CI === 'true' || process.env.HUSKY === '0') {
  console.log('Skipped Husky Install');
} else {
  try {
    const issue = husky();
    if (issue) {
      throw new Error(issue.trim());
    }

    const hooksPath = execFileSync('git', ['config', '--get', 'core.hooksPath'], { encoding: 'utf8' }).trim();
    if (resolve(hooksPath) !== resolve('.husky/_')) {
      throw new Error('Git is configured to use a different hooks directory.');
    }
    for (const hook of ['commit-msg', 'pre-push']) {
      accessSync(join('.husky', hook), constants.R_OK);
      accessSync(join(hooksPath, hook), constants.X_OK);
    }
  } catch (error) {
    console.error(`Git hook setup failed. ${error.message}`);
    console.error('Run mise exec -- node .husky/install.mjs from the repository root to repair the hooks.');
    process.exitCode = 1;
  }
}
