// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs, { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { onTestFinished, test, vi } from 'vitest';

import { buildPerformanceFixtures } from '@internals/vite/performance';
import type * as buildsModule from './builds.ts';
import { createRows } from './sample-rows.ts';
import { requireEntry } from './test-data.ts';

test('accepts calibration without flags, records failures, and rejects promoting its results', async () => {
  const { runner, perfRoot } = await createBuildFixture();
  const result = spawnSync(process.execPath, [runner, '--', 'calibrate'], {
    encoding: 'utf8',
    env: { ...process.env, WEBGPU_TEST_POWER_STATE: '' }
  });
  assert.equal(result.status, 3);
  const id = requireEntry((await readdir(join(perfRoot, 'runs')))[0]);
  const output = join(perfRoot, 'runs', id);
  const results = join(output, 'results.json');
  const report = await readReport(results);
  assert.equal(report.mode, 'calibrate');
  assert.equal(report.verdict, 'invalid');
  assert.equal(report.exitCode, 3);
  assert.match(String(report.error), /WEBGPU_TEST_POWER_STATE=AC/u);
  assert.match(await readFile(join(output, 'report.md'), 'utf8'), /WEBGPU_TEST_POWER_STATE=AC/u);

  await writeFile(results, JSON.stringify({ ...report, exitCode: 0 }));
  const refused = spawnSync(process.execPath, [runner, 'promote', id], { encoding: 'utf8' });
  assert.equal(refused.status, 3);
  assert.match(refused.stderr, /Only a passing verify run/u);
  await assert.rejects(readFile(join(perfRoot, 'reference.json')), { code: 'ENOENT' });

  for (const flag of ['--prepared', '--variable', '--alternating']) {
    const extra = spawnSync(process.execPath, [runner, 'calibrate', flag], { encoding: 'utf8' });
    assert.equal(extra.status, 3);
    assert.match(extra.stderr, /Use .*calibrate/u);
  }
  assert.deepEqual(await readdir(join(perfRoot, 'runs')), [id]);
});

async function createBuildFixture() {
  // Keep test captures local to a disposable project inside the checkout so Git provenance is real.
  const scratch = join(import.meta.dirname, '../../.webgpu');
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'capture-test-'));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const tools = join(root, 'test/playback');
  const harness = join(root, 'test/fixtures/playback');
  await Promise.all([
    cp(import.meta.dirname, tools, { recursive: true }),
    cp(join(import.meta.dirname, '../fixtures/playback'), harness, { recursive: true })
  ]);
  await Promise.all(
    ['workload', 'labels', 'scattered', 'trajectories'].map(name =>
      writeFile(join(harness, `${name}.ts`), `export { fixtureValue as sample } from './fixture-value.ts';`)
    )
  );
  await writeFile(join(harness, 'fixture-value.ts'), 'export function fixtureValue() { return 1; }');
  const builds = (await import(/* @vite-ignore */ pathToFileURL(join(tools, 'builds.ts')).href)) as typeof buildsModule;
  const bundle = join(root, 'dist/bundles');
  await mkdir(bundle, { recursive: true });
  await writeFile(join(bundle, 'index.js'), 'original');
  return { ...builds, bundle, harness, tools, runner: join(tools, 'run.ts') };
}

test('stages the same complete current browser workload for both saved builds', async () => {
  const { bundle, capture, harness, resolveBuilds } = await createBuildFixture();
  await capture();
  await writeFile(join(bundle, 'index.js'), 'updated');
  const original = await resolveBuilds('verify');
  onTestFinished(original.cleanup);

  const helper = join(harness, 'fixture-value.ts');
  await writeFile(helper, 'export function fixtureValue() { return 2; }');
  const updated = await resolveBuilds('verify');
  onTestFinished(updated.cleanup);
  assert.notEqual(updated.harnessHash, original.harnessHash);
  assert.equal(requireEntry(updated.baseline).hash, requireEntry(original.baseline).hash);
  assert.equal(updated.candidate.hash, original.candidate.hash);

  const stagedBaseline = join(requireEntry(updated.baseline).root, 'test/fixtures/playback');
  const stagedCandidate = join(updated.candidate.root, 'test/fixtures/playback');
  const files = (await readdir(stagedBaseline)).sort();
  const entries = ['workload', 'labels', 'scattered', 'trajectories'].map(name => join(harness, `${name}.ts`));
  const expected = await buildPerformanceFixtures({
    entries,
    production: { '@nvidia-elements/scene/bundle.js': '/dist/bundles/index.js' }
  });
  assert.equal(updated.harnessHash, expected.hash);
  assert.deepEqual(files, expected.files.map(([name]) => name).sort());
  for (const [name, bytes] of expected.files) {
    assert.deepEqual(await readFile(join(stagedBaseline, name)), Buffer.from(bytes));
  }
  assert.deepEqual((await readdir(stagedCandidate)).sort(), files);
  assert.deepEqual(
    await Promise.all(files.map(file => readFile(join(stagedBaseline, file)))),
    await Promise.all(files.map(file => readFile(join(stagedCandidate, file))))
  );
});

test('uses the current bundle for both calibration sides without changing saved builds', async () => {
  const { bundle, capture, perfRoot, promote, resolveBuilds } = await createBuildFixture();
  const first = await resolveBuilds('calibrate');
  onTestFinished(first.cleanup);
  assert.equal(requireEntry(first.baseline).hash, first.candidate.hash);
  const capturePath = join(perfRoot, 'capture.json');
  const referencePath = join(perfRoot, 'reference.json');
  for (const file of [capturePath, referencePath]) {
    await assert.rejects(readFile(file), { code: 'ENOENT' });
  }

  const saved = await capture();
  await promote(saved.hash, saved);
  const pointers = await Promise.all([readFile(capturePath), readFile(referencePath)]);
  await writeFile(join(bundle, 'index.js'), 'updated');
  const calibrated = await resolveBuilds('calibrate');
  onTestFinished(calibrated.cleanup);
  const { root: baselineRoot, ...baseline } = requireEntry(calibrated.baseline);
  const { root: candidateRoot, ...candidate } = calibrated.candidate;
  assert.deepEqual(baseline, candidate);
  assert.notEqual(candidate.hash, saved.hash);
  assert.notEqual(baselineRoot, candidateRoot);
  for (const root of [baselineRoot, candidateRoot]) {
    assert.equal(await readFile(join(root, 'dist/bundles/index.js'), 'utf8'), 'updated');
  }
  assert.equal(await readFile(join(perfRoot, 'builds', candidate.hash, 'bundles/index.js'), 'utf8'), 'updated');
  assert.equal(await readFile(join(perfRoot, 'builds', saved.hash, 'bundles/index.js'), 'utf8'), 'original');
  assert.deepEqual(await Promise.all([readFile(capturePath), readFile(referencePath)]), pointers);
});

test('isolates candidate changes, explicit reference promotion and corruption from the saved baseline', async () => {
  const { bundle, capture, perfRoot, promote, resolveBuilds, runner } = await createBuildFixture();
  const diagnostic = await resolveBuilds('diagnose');
  onTestFinished(diagnostic.cleanup);
  assert.equal(diagnostic.baseline, undefined);
  assert.equal(await readFile(join(diagnostic.candidate.root, 'dist/bundles/index.js'), 'utf8'), 'original');
  await assert.rejects(resolveBuilds('quick'), /capture/);
  const saved = await capture();
  assert.equal((await capture()).hash, saved.hash);
  await writeFile(join(bundle, 'index.js'), 'updated');
  const pair = await resolveBuilds('verify');
  onTestFinished(pair.cleanup);
  assert.equal(requireEntry(pair.baseline).hash, saved.hash);
  assert.notEqual(pair.candidate.hash, saved.hash);
  for (const [side, content] of [
    ['baseline', 'original'],
    ['candidate', 'updated']
  ] as const) {
    assert.equal(await readFile(join(requireEntry(pair[side]).root, 'dist/bundles/index.js'), 'utf8'), content);
  }
  await assert.rejects(resolveBuilds('reference'), /promote/);
  const id = '2026-12-14T12-00-00.000Z';
  const run = join(perfRoot, 'runs', id);
  await mkdir(run, { recursive: true });
  const quick = { id, mode: 'quick', exitCode: 0, candidate: pair.candidate };
  await writeFile(join(run, 'results.json'), JSON.stringify(quick));
  const refused = spawnSync(process.execPath, [runner, 'promote', id], { encoding: 'utf8' });
  assert.equal(refused.status, 3);
  assert.match(refused.stderr, /Only a passing verify run/);
  await assert.rejects(resolveBuilds('reference'), /promote/);
  await promote(pair.candidate.hash, pair.candidate);
  const reference = await resolveBuilds('reference');
  onTestFinished(reference.cleanup);
  assert.equal(requireEntry(reference.baseline).hash, pair.candidate.hash);
  await writeFile(join(perfRoot, 'builds', saved.hash, 'bundles/index.js'), 'corrupt');
  await assert.rejects(resolveBuilds('quick'), /integrity/);
});

async function assertClean(perfRoot: string) {
  assert.deepEqual(
    (await readdir(perfRoot)).filter(name => /^(pair-|\.pointer-)/u.test(name)),
    []
  );
  assert.deepEqual(
    (await readdir(join(perfRoot, 'builds'))).filter(name => name.startsWith('.incoming-')),
    []
  );
}

test('waits for outstanding writes before cleaning up a failed pair', async () => {
  const { capture, perfRoot, resolveBuilds } = await createBuildFixture();
  await capture();
  const events: string[] = [];
  const write = fs.writeFile;
  const remove = fs.rm;
  const mockWrite = vi.spyOn(fs, 'writeFile').mockImplementation(async (file, bytes, options) => {
    const name = typeof file === 'string' ? file : '';
    if (name.endsWith(join('baseline', 'test/fixtures/playback', 'labels.js'))) throw new Error('staging failed');
    if (name.endsWith(join('baseline', 'test/fixtures/playback', 'workload.js'))) {
      await new Promise(resolve => setImmediate(resolve));
      await write(file, bytes, options);
      events.push('sibling');
      return;
    }
    return write(file, bytes, options);
  });
  const mockRemove = vi.spyOn(fs, 'rm').mockImplementation((path, options) => {
    if (String(path).startsWith(join(perfRoot, 'pair-'))) events.push('cleanup');
    return remove(path, options);
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(resolveBuilds('verify'), /staging failed/u);
  } finally {
    mockWrite.mockRestore();
    mockRemove.mockRestore();
    syncBuiltinESMExports();
  }
  assert.deepEqual(events, ['sibling', 'cleanup']);
  await assertClean(perfRoot);
});

test('retains completed rows and identifies a failed candidate after staging both builds', async () => {
  const { bundle, capture, tools, perfRoot, runner } = await createBuildFixture();
  const saved = await capture();
  await writeFile(join(bundle, 'index.js'), 'updated');
  const stub = join(tools, 'failed-browser.mjs');
  await writeFile(
    stub,
    `
    import { readFile, readdir } from 'node:fs/promises';
    import { join } from 'node:path';
    import { WebGPUTestRunner } from '@internals/vite/webgpu';
    import { perfRoot } from './builds.ts';
    Object.assign(WebGPUTestRunner.prototype, {
      open() {},
      close() {},
      async measure({profile}) {
        const source = await readFile(join(this.projectRoot, 'dist/bundles/index.js'), 'utf8');
        if (source === 'original') return {environment: {refreshHz: 60}, result: {source, profile}};
        const [id] = await readdir(join(perfRoot, 'runs'));
        const checkpoint = await readFile(join(perfRoot, 'runs', id, 'results.json'), 'utf8');
        if (JSON.parse(checkpoint).rows.length === 1 && source === 'updated') throw new Error('device lost');
        throw new Error('unexpected checkpoint or build');
      }
    });
  `
  );
  const result = spawnSync(process.execPath, ['--import', stub, runner, 'verify'], {
    encoding: 'utf8',
    env: { ...process.env, WEBGPU_TEST_POWER_STATE: 'AC' }
  });
  assert.equal(result.status, 3, result.stderr);
  const id = requireEntry((await readdir(join(perfRoot, 'runs')))[0]);
  const output = join(perfRoot, 'runs', id);
  const report = await readReport(join(output, 'results.json'));
  assert.equal(report.verdict, 'invalid');
  assert.equal(report.exitCode, 3);
  assert.deepEqual(report.baseline, saved);
  const candidate = report.candidate;
  assert.ok(candidate && typeof candidate === 'object' && 'hash' in candidate);
  assert.notEqual(candidate.hash, saved.hash);
  assert.match(String(report.harnessHash), /^[a-f0-9]{64}$/u);
  assert.deepEqual(report.rows, [
    { side: 'baseline', round: 1, points: 1_000_000, source: 'original', profile: '1000000' }
  ]);
  assert.match(String(report.error), /Round 1.*1000000 points.*candidate.*device lost/u);
  assert.ok((await readFile(join(output, 'report.md'), 'utf8')).includes(String(report.error)));
  assert.deepEqual(JSON.parse(await readFile(join(perfRoot, 'capture.json'), 'utf8')), saved);
  await assert.rejects(readFile(join(perfRoot, 'reference.json')), { code: 'ENOENT' });
  await assertClean(perfRoot);
});

test('preserves both pointers when a saved chunk is missing or metadata is malformed', async () => {
  const { bundle, capture, perfRoot, promote, resolveBuilds } = await createBuildFixture();
  const saved = await capture();
  await promote(saved.hash, saved);
  const reference = join(perfRoot, 'reference.json');
  const pointer = join(perfRoot, 'capture.json');
  const original = await readFile(reference);
  for (const change of [{ commit: [saved.commit] }, { createdAt: 1 }, { status: null }, { dirty: !saved.dirty }]) {
    await assert.rejects(promote(saved.hash, { ...saved, ...change }), /metadata/u);
    assert.deepEqual(await readFile(reference), original);
  }
  await writeFile(pointer, 'null');
  await assert.rejects(resolveBuilds('quick'), /metadata.*capture.json/u);
  await writeFile(pointer, original);
  await writeFile(join(bundle, 'chunk.js'), 'other chunk');
  const pair = await resolveBuilds('verify');
  await pair.cleanup();
  const { candidate } = pair;
  await rm(join(perfRoot, 'builds', candidate.hash, 'bundles/chunk.js'));
  await assert.rejects(promote(candidate.hash, candidate), /integrity/u);
  await assert.rejects(capture(), /integrity/u);
  assert.deepEqual(await readFile(reference), original);
  assert.deepEqual(await readFile(pointer), original);
  await assertClean(perfRoot);
});

test('promotes only a complete passing fixed-size verification with valid provenance', async () => {
  const { bundle, capture, perfRoot, resolveBuilds, runner } = await createBuildFixture();
  const baseline = await capture();
  await writeFile(join(bundle, 'index.js'), 'updated');
  const pair = await resolveBuilds('verify');
  await pair.cleanup();
  const { root: _root, ...candidate } = pair.candidate;
  const id = '2026-12-14T12-00-00.000Z';
  const output = join(perfRoot, 'runs', id);
  await mkdir(output, { recursive: true });
  const report = {
    id,
    mode: 'verify',
    exitCode: 0,
    verdict: 'pass',
    baseline,
    candidate,
    harnessHash: pair.harnessHash,
    rows: createRows()
  };
  const promoteRun = async (changes: Record<string, unknown>) => {
    await writeFile(join(output, 'results.json'), JSON.stringify({ ...report, ...changes }));
    return spawnSync(process.execPath, [runner, 'promote', id], { encoding: 'utf8' });
  };
  const reference = join(perfRoot, 'reference.json');
  for (const change of [
    { harnessHash: 'bad' },
    { baseline: null },
    { candidate: { ...candidate, commit: '' } },
    { verdict: 'invalid' },
    { verdict: 'improved' },
    { error: 'interrupted' },
    { rows: report.rows.slice(1) },
    { scenario: 'alternating' }
  ]) {
    assert.equal((await promoteRun(change)).status, 3);
    await assert.rejects(readFile(reference), { code: 'ENOENT' });
  }
  const result = await promoteRun({});
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(await readFile(reference, 'utf8')), candidate);
  assert.deepEqual(JSON.parse(await readFile(join(perfRoot, 'capture.json'), 'utf8')), baseline);
  await assertClean(perfRoot);
});

async function readReport(path: string): Promise<Record<string, unknown>> {
  const report: unknown = JSON.parse(await readFile(path, 'utf8'));
  assert.ok(report && typeof report === 'object');
  return { ...report };
}
