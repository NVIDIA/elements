// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { buildPerformanceFixtures, performanceFixture, runPerformance } from '@internals/vite/performance';
import { BrowserTestRunner } from './browser-session.js';

async function createProject(t) {
  const previous = process.cwd();
  const root = await mkdtemp(join(tmpdir(), 'performance-'));
  t.after(() => {
    process.chdir(previous);
    return rm(root, { recursive: true, force: true });
  });
  process.chdir(root);
  await mkdir('dist');
  await mkdir('dist/chunks');
  await writeFile('dist/chunks/prefix.mjs', 'export const prefix = "production";');
  await writeFile('dist/index.js', "export { prefix } from './chunks/prefix.mjs';");
  await writeFile('helper.ts', 'export const count: number = 3;');
  await writeFile(
    'grid.ts',
    `
    import { prefix } from 'grid';
    import { count } from './helper.ts';
    let current = 0;
    export const ready = Promise.resolve().then(() => { current = count; });
    export function sample(increment: number) {
      if (increment < 0) throw new RangeError('negative increment');
      return [prefix, current += increment];
    }
    export function teardown() { console.info('fixture closed'); }
  `
  );
  return {
    fixture: performanceFixture('grid.ts'),
    production: { grid: '/dist/index.js' },
    name: 'grid',
    units: 'records',
    timing: 'after update',
    measure: session => session.call('sample', 2),
    validate: value => assert.deepEqual(value, ['production', 5])
  };
}

test('hashes the compiled fixture graph independently of the measured artifact', async t => {
  const { production } = await createProject(t);
  const compile = () => buildPerformanceFixtures({ entries: ['grid.ts'], production });
  const first = await compile();
  await writeFile('dist/index.js', 'export const prefix = "new";');
  assert.equal((await compile()).hash, first.hash);
  await writeFile('helper.ts', 'export const count: number = 4;');
  assert.notEqual((await compile()).hash, first.hash);
  await assert.rejects(buildPerformanceFixtures({ entries: [] }), /distinct/);
  await assert.rejects(buildPerformanceFixtures({ entries: ['grid.ts', 'grid.ts'] }), /distinct/);
});

test('rejects invalid round counts and missing validators before opening a browser', async t => {
  const options = await createProject(t);
  for (const override of [{ warmup: -1 }, { rounds: 0 }, { rounds: NaN }, { validate: undefined }]) {
    await assert.rejects(runPerformance({ ...options, ...override }), /Expected|Supply/);
  }
});

test('loads a fresh DOM fixture, preserves partial samples and closes the page on failures', async t => {
  const options = await createProject(t);
  // This test verifies orchestration only. Supply a deterministic refresh clock in Chromium.
  await writeFile(
    'clock.ts',
    `
    let time = 0;
    globalThis.requestAnimationFrame = callback => { callback(time += 16); return 1; };
  `
  );
  const source = "import './clock.ts';\n" + (await readFile('grid.ts', 'utf8'));
  await writeFile('grid.ts', source);
  const pages = [];
  const closed = new Set();
  const run = overrides =>
    runPerformance({
      ...options,
      ...overrides,
      measure(session) {
        const page = session.page;
        if (!pages.includes(page))
          page.on('console', message => {
            if (message.text() === 'fixture closed') closed.add(page);
          });
        pages.push(page);
        return (overrides.measure ?? options.measure)(session);
      }
    });
  const result = await run({ rounds: 2, warmup: 1, validate: value => assert.equal(value[0], 'production') });
  assert.deepEqual(result.samples, [
    ['production', 7],
    ['production', 7]
  ]);
  assert.equal(result.samples.length, 2);
  assert.equal(result.environment.refreshHz, 62.5);
  assert.equal(result.environment.adapter, undefined);
  assert.equal(pages.length, 4);
  assert.equal(pages[0], pages[1]);
  assert.notEqual(pages[1], pages[2]);
  await assert.rejects(run({ measure: session => session.call('sample', -1) }), /negative increment/);
  await assert.rejects(run({ measure: async () => undefined }), /Missing workload/);
  await assert.rejects(
    run({
      validate() {
        throw new Error('wrong output');
      }
    }),
    /wrong output/
  );
  await assert.rejects(run({ measure: async () => 1n }), /JSON-compatible/);
  await assert.rejects(run({ measure: async () => NaN }), /finite/);
  await writeFile('grid.ts', "export const ready = Promise.reject(new Error('bad setup'));");
  await assert.rejects(run({}), /bad setup/);
  assert.ok(pages.every(page => page.isClosed()));
  assert.equal(closed.size, new Set(pages).size);
  const directory = 'coverage/performance/runs';
  const reports = await Promise.all(
    (await readdir(directory)).map(async name => JSON.parse(await readFile(join(directory, name), 'utf8')))
  );
  assert.equal(reports.filter(report => report.status === 'failed').length, 6);
  assert.deepEqual(reports.find(report => report.error?.includes('wrong output')).samples, [['production', 5]]);
});

test('loads the same lazy TypeScript fixture against isolated production builds', async t => {
  const { production } = await createProject(t);
  await writeFile(
    'grid.ts',
    "import { prefix } from 'grid'; export async function sample() { return [prefix, (await import('./helper.ts')).count]; }"
  );
  const { files } = await buildPerformanceFixtures({ entries: ['grid.ts'], production });
  for (const value of ['baseline', 'candidate']) {
    const root = join(process.cwd(), value);
    await mkdir(join(root, 'dist'), { recursive: true });
    await mkdir(join(root, 'fixtures'));
    for (const [name, bytes] of files) await writeFile(join(root, 'fixtures', name), bytes);
    await writeFile(join(root, 'dist/index.js'), 'export const prefix = ' + JSON.stringify(value));
    const runner = new BrowserTestRunner({
      projectRoot: root,
      fixture: 'fixtures/grid.js',
      launch: { headless: true }
    });
    try {
      await runner.open();
      const session = await runner.load();
      assert.deepEqual(await session.call('sample'), [value, 3]);
      assert.deepEqual(session.errors, []);
      await session.close();
    } finally {
      await runner.close();
    }
  }
});

test('tears down the fixture and closes the page when session inspection fails', async t => {
  await createProject(t);
  let page;
  let closed = false;
  const runner = new BrowserTestRunner({
    fixture: 'grid.ts',
    launch: { headless: true },
    inspect(session) {
      page = session.page;
      page.on('console', message => {
        if (message.text() === 'fixture closed') closed = true;
      });
      throw new Error('inspection failed');
    }
  });
  await writeFile('grid.ts', "export function teardown() { console.info('fixture closed'); }");
  await runner.open();
  try {
    await assert.rejects(runner.load(), /inspection failed/);
    assert.ok(page.isClosed());
    assert.equal(closed, true);
  } finally {
    await runner.close();
  }
});
