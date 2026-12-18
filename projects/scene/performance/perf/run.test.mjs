// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { associateTextFrames, classifyText } from './browser.js';
import { cloudSizes } from './cloud-sizes.js';
import { summarizeLabelPairs, summarizeLabels } from './label-measure.mjs';
import { checkEnvironment, schedule } from './run.mjs';

test('diagnoses the current build once at each scale without a comparison', () => {
  assert.deepEqual(
    [...schedule('diagnose')],
    [100_000, 500_000, 1_000_000, 2_000_000].map(points => ({ side: 'candidate', points }))
  );
});

test('keeps each pair adjacent and alternates the first build between rounds', () => {
  const rows = [...schedule('verify')];
  assert.deepEqual([...schedule('quick')], rows.slice(0, 4));
  assert.deepEqual([...schedule('reference')], rows);
  for (const points of [1_000_000, 2_000_000]) {
    assert.deepEqual(
      rows.filter(row => row.points === points).map(row => row.side),
      ['baseline', 'candidate', 'candidate', 'baseline', 'baseline', 'candidate']
    );
  }
});

test('calibrates five times at one million points and alternates the first build across all pairs', () => {
  const pairs = Array.from({ length: 15 }, (_, index) => {
    const slot = { comparison: Math.floor(index / 3) + 1, round: (index % 3) + 1, points: 1_000_000 };
    const baseline = { ...slot, side: 'baseline' };
    const candidate = { ...slot, side: 'candidate' };
    return index % 2 === 0 ? [baseline, candidate] : [candidate, baseline];
  });
  assert.deepEqual([...schedule('calibrate')], pairs.flat());
});

test('alternates the starting build in three adjacent diagnostic comparisons', () => {
  for (const mode of ['labels', 'scattered', 'markers', 'trajectories']) {
    assert.deepEqual(
      [...schedule(mode)],
      [
        { side: 'baseline', round: 1 },
        { side: 'candidate', round: 1 },
        { side: 'candidate', round: 2 },
        { side: 'baseline', round: 2 },
        { side: 'baseline', round: 3 },
        { side: 'candidate', round: 3 }
      ]
    );
  }
});

test('times the first current text submission and counts superseded, skipped, and late edits as misses', () => {
  const edits = [
    { index: 0, textIndex: 1, publishMs: 1, submittedMs: null },
    { index: 1, textIndex: 2, publishMs: 101, submittedMs: null },
    { index: 3, textIndex: 3, publishMs: 301, submittedMs: null }
  ];
  associateTextFrames(
    edits,
    [
      [1010, 0],
      [1025, 1],
      [1045, 1],
      [1120, 1],
      [1310, 2],
      [1410, 3]
    ],
    1000,
    0
  );
  assert.deepEqual(
    edits.map(edit => edit.submittedMs),
    [25, null, 410]
  );
  assert.deepEqual(summarizeLabels({ rate: 10, scheduled: 4, edits }), {
    submitted: 2,
    missed: 3,
    timing: { count: 2, p50: 24, p95: 109, p99: 109, max: 109 }
  });
});

test('ignores unchanged text after two rapid publications', () => {
  const edits = [
    { textIndex: 1, publishMs: 1, submittedMs: null },
    { textIndex: 0, publishMs: 2, submittedMs: null },
    { textIndex: 1, publishMs: 17, submittedMs: null }
  ];
  associateTextFrames(
    edits,
    [
      [16, 0],
      [32, 1],
      [48, 1]
    ],
    0,
    0
  );
  assert.deepEqual(
    edits.map(edit => edit.submittedMs),
    [null, null, 32]
  );
});

test('requires visible, distinguishable reference pixels and allows a small rasterization difference', () => {
  const blank = new Uint8Array(24);
  const first = blank.slice().fill(1, 0, 8);
  const second = blank.slice().fill(1, 8, 16);
  for (const pair of [
    [blank, first],
    [first, first]
  ]) {
    assert.throws(() => classifyText(pair), /visible and distinct/);
  }
  const classify = classifyText([first, second]);
  assert.deepEqual([classify(first.slice().fill(0, 0, 1)), classify(second), classify(blank)], [0, 1, -1]);
});

test('summarizes paired p95 changes in the same order both builds ran', () => {
  const sample = submittedMs => ({
    rate: 10,
    scheduled: 2,
    edits: [{ index: 0, publishMs: 0, submittedMs }]
  });
  const row = (round, side, submittedMs) => ({ round, side, samples: Array(3).fill(sample(submittedMs)) });
  const [single] = summarizeLabelPairs([
    row(1, 'baseline', 30),
    row(1, 'candidate', 10),
    row(2, 'candidate', 20),
    row(2, 'baseline', 120),
    row(3, 'baseline', 40),
    row(3, 'candidate', 70)
  ]);
  assert.deepEqual(
    single.pairs.map(pair => pair.p95DeltaMs),
    [-20, -100, 30]
  );
  assert.equal(single.p95DeltaMs, -20);
  assert.equal(single.baselineMisses, 4);
  assert.equal(single.candidateMisses, 3);
});

test('rejects extra options for the paired diagnostics', () => {
  const runner = join(import.meta.dirname, 'run.mjs');
  for (const mode of ['labels', 'scattered', 'markers', 'trajectories']) {
    const result = spawnSync(process.execPath, [runner, mode, '--prepared'], { encoding: 'utf8' });
    assert.equal(result.status, 3);
    assert.match(result.stderr, /labels, scattered, markers, trajectories/u);
  }
});

test('accepts calibration without flags, records failures, and rejects promoting its results', async t => {
  const { runner, perfRoot } = await createBuildFixture(t);
  const result = spawnSync(process.execPath, [runner, '--', 'calibrate'], {
    encoding: 'utf8',
    env: { ...process.env, WEBGPU_TEST_POWER_STATE: '' }
  });
  assert.equal(result.status, 3);
  const [id] = await readdir(join(perfRoot, 'runs'));
  const output = join(perfRoot, 'runs', id);
  const results = join(output, 'results.json');
  const report = JSON.parse(await readFile(results, 'utf8'));
  assert.equal(report.mode, 'calibrate');
  assert.equal(report.verdict, 'invalid');
  assert.equal(report.exitCode, 3);
  assert.match(report.error, /WEBGPU_TEST_POWER_STATE=AC/u);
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

test('compares changing active counts on one fixed two-million-point allocation', () => {
  const points = 2_000_000;
  const [baseline, candidate] = [
    { side: 'baseline', round: 1, points },
    { side: 'candidate', round: 1, points }
  ];
  for (const scenario of ['variable', 'alternating']) {
    assert.deepEqual([...schedule('quick', scenario)], [baseline, candidate]);
    assert.deepEqual(
      [...schedule('verify', scenario)].map(row => row.side),
      ['baseline', 'candidate', 'candidate', 'baseline', 'baseline', 'candidate']
    );
  }
  assert.deepEqual(cloudSizes(points, 'variable'), [points, 1_600_000, 1_900_000, 1_800_000]);
  assert.deepEqual(cloudSizes(points, 'alternating'), [points, points - 1]);
});

test('rejects conflicting count scenarios and duplicate preparation flags', () => {
  const runner = join(import.meta.dirname, 'run.mjs');
  for (const flags of [
    ['--variable', '--alternating'],
    ['--prepared', '--prepared'],
    ['--alternating', '--alternating']
  ]) {
    const result = spawnSync(process.execPath, [runner, 'quick', ...flags], { encoding: 'utf8' });
    assert.equal(result.status, 3);
    assert.match(result.stderr, /--variable\|--alternating/);
  }
});

test('rejects changed hardware, browser and display cadence', () => {
  const first = { browser: { version: '158' }, adapter: { vendor: 'apple' }, refreshHz: 120 };
  checkEnvironment(first, { ...first, refreshHz: 119.95 });
  for (const change of [{ refreshHz: 60 }, { refreshHz: NaN }, { adapter: {} }, { browser: { version: '159' } }]) {
    assert.throws(() => checkEnvironment(first, { ...first, ...change }));
  }
});

async function createBuildFixture(t) {
  // Keep test captures local to a disposable project inside the checkout so Git provenance is real.
  const scratch = join(import.meta.dirname, '../../.webgpu');
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'capture-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const harness = join(root, 'performance/perf');
  await cp(import.meta.dirname, harness, { recursive: true });
  const builds = await import(pathToFileURL(join(harness, 'builds.mjs')));
  const bundle = join(root, 'dist/bundles');
  await mkdir(bundle, { recursive: true });
  await writeFile(join(bundle, 'index.js'), 'original');
  return { ...builds, bundle, runner: join(harness, 'run.mjs') };
}

test('uses the current bundle for both calibration sides without changing saved builds', async t => {
  const { bundle, capture, perfRoot, promote, resolveBuilds } = await createBuildFixture(t);
  const first = await resolveBuilds('calibrate');
  t.after(first.cleanup);
  assert.equal(first.baseline.hash, first.candidate.hash);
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
  t.after(calibrated.cleanup);
  const { root: baselineRoot, ...baseline } = calibrated.baseline;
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

test('isolates candidate changes, explicit reference promotion and corruption from the saved baseline', async t => {
  const { bundle, capture, perfRoot, promote, resolveBuilds, runner } = await createBuildFixture(t);
  const diagnostic = await resolveBuilds('diagnose');
  t.after(diagnostic.cleanup);
  assert.equal(diagnostic.baseline, undefined);
  assert.equal(await readFile(join(diagnostic.candidate.root, 'dist/bundles/index.js'), 'utf8'), 'original');
  await assert.rejects(resolveBuilds('quick'), /capture/);
  const saved = await capture();
  assert.equal((await capture()).hash, saved.hash);
  await writeFile(join(bundle, 'index.js'), 'updated');
  const pair = await resolveBuilds('verify');
  t.after(pair.cleanup);
  assert.equal(pair.baseline.hash, saved.hash);
  assert.notEqual(pair.candidate.hash, saved.hash);
  for (const [side, content] of [
    ['baseline', 'original'],
    ['candidate', 'updated']
  ]) {
    assert.equal(await readFile(join(pair[side].root, 'dist/bundles/index.js'), 'utf8'), content);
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
  t.after(reference.cleanup);
  assert.equal(reference.baseline.hash, pair.candidate.hash);
  await writeFile(join(perfRoot, 'builds', saved.hash, 'bundles/index.js'), 'corrupt');
  await assert.rejects(resolveBuilds('quick'), /integrity/);
});
