import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * This script checks that after running the CI pipeline that subsequent runs are fully cached across the entire repo.
 * This is critical to keeping the CI pipeline and local builds fast.
 *
 * If this script fails, check which script is running without a wireit cache. This typically means
 * as script is executing without any `files` or `output` options defined.
 */

const cacheEvents = new Set([
  '<info> analysis-started',
  '<info> analysis-completed',
  '<success> cached',
  '<success> no-command',
  '<success> fresh',
  '<success> exit-zero'
]);

for (const task of process.argv.slice(2)) {
  try {
    validateCache(task);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    break;
  }
}

function validateCache(task) {
  const directory = mkdtempSync(join(tmpdir(), 'elements-wireit-cache-'));
  const logFile = join(directory, 'wireit.log');
  try {
    const result = spawnSync('pnpm', ['run', task], {
      env: { ...process.env, WIREIT_DEBUG_LOG_FILE: logFile, WIREIT_LOGGER: 'quiet-ci' },
      stdio: 'inherit'
    });

    if (result.error) throw new Error(`Could not run pnpm run ${task}: ${result.error.message}`);
    if (result.status !== 0) {
      const reason = result.signal ? `signal ${result.signal}` : `code ${result.status}`;
      throw new Error(`Cache validation could not finish: pnpm run ${task} exited with ${reason}.`);
    }
    if (!existsSync(logFile)) throw new Error(`pnpm run ${task} did not produce a Wireit debug log.`);

    const lines = readFileSync(logFile, 'utf8').split(/\r?\n/);
    if (!lines.includes('<info> analysis-completed')) {
      throw new Error(`pnpm run ${task} did not complete Wireit analysis.`);
    }
    const unexpectedEvents = lines.filter(line => /^<(?:info|success|failure)> /.test(line) && !cacheEvents.has(line));
    if (unexpectedEvents.length) {
      const reruns = lines.filter(line => line.startsWith('🏃 ')).map(line => line.slice('🏃 '.length));
      throw new Error(
        [
          '🛑 Wireit cache failed! Verify all scripts cache subsequent results.',
          'https://github.com/google/wireit?tab=readme-ov-file#caching',
          ...(reruns.length ? reruns : unexpectedEvents)
        ].join('\n')
      );
    }
    console.log(`✅ wireit cache successful! (${task})`);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
