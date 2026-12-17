import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const validator = fileURLToPath(new URL('./cache-validate.js', import.meta.url));
const staleLog = '<info> running\n🏃 [old:build] Running command "old build"\n';

function runValidator(test, outcome) {
  const cwd = mkdtempSync(join(tmpdir(), 'elements-cache-test-'));
  test.after(() => rmSync(cwd, { recursive: true, force: true }));
  const staleFile = join(cwd, '.wireit-cache');
  writeFileSync(staleFile, staleLog);
  writeFileSync(
    join(cwd, 'pnpm'),
    `#!/usr/bin/env node
const { writeFileSync } = require('node:fs');
if (process.env.CACHE_TEST_OUTCOME === 'failed') {
  console.error('pnpm startup failed');
  process.exit(42);
}
if (process.env.CACHE_TEST_OUTCOME === 'missing') process.exit(0);
const log = process.env.CACHE_TEST_OUTCOME === 'reran'
  ? '<info> running\\n🏃 [current:build] Running command "current build"\\n'
  : '<success> fresh\\n';
writeFileSync(process.env.WIREIT_DEBUG_LOG_FILE, '<info> analysis-completed\\n' + log);
`,
    { mode: 0o755 }
  );
  const result = spawnSync(process.execPath, [validator, 'ci'], {
    cwd,
    env: { ...process.env, PATH: [cwd, process.env.PATH].join(delimiter), CACHE_TEST_OUTCOME: outcome },
    encoding: 'utf8'
  });
  return { ...result, staleFile };
}

describe('cache validation', () => {
  it('reports a child failure even when an older Wireit log exists', test => {
    const { status, stderr, stdout } = runValidator(test, 'failed');
    assert.equal(status, 1);
    assert.match(stderr, /pnpm startup failed/);
    assert.match(stderr, /pnpm run ci exited with code 42/);
    assert.doesNotMatch(stdout + stderr, /old:build|cache successful/);
  });

  it('accepts a fresh cache report without replacing the older log', test => {
    const { status, stdout, stderr, staleFile } = runValidator(test, 'fresh');
    assert.equal(status, 0, stderr);
    assert.match(stdout, /wireit cache successful/);
    assert.equal(readFileSync(staleFile, 'utf8'), staleLog);
  });

  it('reports reruns from the current Wireit log', test => {
    const { status, stderr } = runValidator(test, 'reran');
    assert.equal(status, 1);
    assert.match(stderr, /current:build/);
    assert.doesNotMatch(stderr, /old:build/);
  });

  it('rejects a successful child that does not produce a Wireit log', test => {
    const { status, stderr } = runValidator(test, 'missing');
    assert.equal(status, 1);
    assert.match(stderr, /did not produce a Wireit debug log/);
    assert.doesNotMatch(stderr, /old:build/);
  });
});
