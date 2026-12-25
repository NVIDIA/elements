import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, symlink, readFile, rm, writeFile } from 'node:fs/promises';
import { matchesGlob, dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { libraryBenchConfig } from './bench.js';
import { libraryPerformanceTestConfig } from './performance.js';
import { libraryRenderTestConfig } from './render.js';

async function createConsumer(t) {
  const root = await mkdtemp(resolve('.performance-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const create = async (name, source) => {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), source);
  };
  await create('package.json', JSON.stringify({ name: 'suite-probe', type: 'module', version: '0.0.0' }));
  await mkdir(join(root, 'node_modules/@internals'), { recursive: true });
  await symlink(resolve('.'), join(root, 'node_modules/@internals/vite'), 'dir');
  return { root, create };
}

test('runs only colocated performance files and respects a Vitest file filter', async t => {
  const { root, create } = await createConsumer(t);
  const files = ['src/grid/grid.test.performance.ts', 'src/list/list.test.performance.ts'];
  await create('vitest.performance.ts', "export { libraryPerformanceTestConfig as default } from '@internals/vite';");
  for (const file of files) await create(file, "import { test } from 'vitest'; test('measures', () => {});");
  for (const suffix of ['', '.bench', '.render', '.webgpu', '.visual', '.ssr', '.axe', '.lighthouse']) {
    await create('src/grid/grid.test' + suffix + '.ts', "throw Error('wrong suite');");
  }
  await create('test/fixtures/grid.test.performance.ts', "throw Error('fixture');");
  const vitest = join(dirname(fileURLToPath(import.meta.resolve('vitest/package.json'))), 'vitest.mjs');
  for (const filter of [[], [files[0]]]) {
    execFileSync(process.execPath, [vitest, 'run', '--config=vitest.performance.ts', ...filter], {
      cwd: root,
      timeout: 30000
    });
    const output = join(root, 'coverage/performance');
    const { testResults } = JSON.parse(await readFile(join(output, 'summary.json'), 'utf8'));
    assert.deepEqual(
      testResults.map(row => row.name).sort(),
      (filter.length ? filter : files).map(file => join(root, file))
    );
    assert.match(await readFile(join(output, 'junit.xml'), 'utf8'), /measures/);
  }
  const { test: options } = libraryPerformanceTestConfig;
  assert.equal(options.retry, 0);
  assert.equal(options.fileParallelism, false);
  assert.equal(options.maxWorkers, 1);
  assert.equal(options.maxConcurrency, 1);
});

test('isolates operation benchmarks and render tests from sustained workloads', () => {
  for (const [suffix, patterns] of [
    ['bench', libraryBenchConfig.test.benchmark.include],
    ['render', libraryRenderTestConfig.test.include]
  ]) {
    const selects = name =>
      patterns.some(pattern => matchesGlob('src/grid/grid.test.' + name + '.ts', pattern.replace(/^\.\//u, '')));
    assert.equal(selects(suffix), true);
    assert.equal(selects('performance'), false);
  }
});

test('retains fixture parameters and results in DOM and GPU sessions', async t => {
  const { root, create } = await createConsumer(t);
  await create('fixture.ts', 'export async function sample(count: number) { return { count }; }');
  await create(
    'consumer.ts',
    `
    import { performanceFixture, runPerformance } from '@internals/vite/performance';
    import type * as Fixture from './fixture.js';

    const fixture = performanceFixture<typeof Fixture>('fixture.ts');
    const options = { name: 'rows', fixture, units: 'records', timing: 'after update' };
    runPerformance({
      ...options,
      measure(session) {
        // @ts-expect-error The fixture only accepts a number.
        session.call('sample', 'wrong');
        return session.call('sample', 10);
      },
      validate(sample) {
        const count: number = sample.count;
        // @ts-expect-error No such field in the result.
        sample.missing;
      }
    });
    runPerformance({
      ...options,
      webgpu: 'observe',
      async measure(session) {
        await session.resetObserver();
        // @ts-expect-error The WebGPU session must preserve the fixture operation names.
        await session.call('missing');
        // @ts-expect-error The count is required.
        await session.call('sample');
        return session.call('sample', 12);
      },
      validate(sample) {
        const count: number = sample.count;
        // @ts-expect-error The GPU result is typed.
        sample.missing;
      }
    });
  `
  );
  const tsc = join(dirname(fileURLToPath(import.meta.resolve('typescript-7/package.json'))), 'bin/tsc');
  execFileSync(
    process.execPath,
    [
      tsc,
      '--strict',
      '--noEmit',
      '--skipLibCheck',
      '--module',
      'esnext',
      '--moduleResolution',
      'bundler',
      '--target',
      'esnext',
      'consumer.ts'
    ],
    { cwd: root, timeout: 30000 }
  );
});

test('diagnostics and lifecycle runs preserve deterministic WebGPU reports', async () => {
  for (const mode of ['check', 'diagnostic', 'lifecycle']) {
    const script =
      "import { libraryWebGPUTestConfig as config } from './src/configs/webgpu.js'; console.log(JSON.stringify(config.test.outputFile))";
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      env: { ...process.env, WEBGPU_TEST_MODE: mode },
      encoding: 'utf8'
    });
    const root = mode === 'check' ? './coverage/webgpu' : './coverage/webgpu-' + mode;
    assert.deepEqual(JSON.parse(output), { json: root + '/summary.json', junit: root + '/junit.xml' });
  }
});
