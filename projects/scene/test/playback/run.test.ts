// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'vitest';

import { cloudSizes } from '../fixtures/playback/cloud-sizes.ts';
import { measureLabels } from './label-measure.ts';
import { runRow, schedule } from './run.ts';
import { requireEntry } from './test-data.ts';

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
  const pair = (round: number, points: number, sides: string[]) => sides.map(side => ({ round, points, side }));
  assert.deepEqual(rows, [
    ...pair(1, 1_000_000, ['baseline', 'candidate']),
    ...pair(1, 2_000_000, ['baseline', 'candidate']),
    ...pair(2, 1_000_000, ['candidate', 'baseline']),
    ...pair(2, 2_000_000, ['candidate', 'baseline']),
    ...pair(3, 1_000_000, ['baseline', 'candidate']),
    ...pair(3, 2_000_000, ['baseline', 'candidate'])
  ]);
});

test('rejects measurements that contradict the scheduled build or workload', async () => {
  const slot = requireEntry([...schedule('calibrate')][0]);
  for (const result of [{ side: 'candidate' }, { round: 2 }, { comparison: 2 }, { points: 2_000_000 }]) {
    const report = { mode: 'calibrate', rows: [] as [] } as const;
    const runner = {
      async open() {},
      async close() {},
      measure: async () => ({ result: { ...result, refreshHz: 60 } })
    };
    await assert.rejects(runRow(runner, report, { slot, measureSlot: async () => ({ refreshHz: 60 }) }), /scheduled/u);
    assert.deepEqual(report.rows, []);
  }
});

test('discards a timed row if its observation identifies a different build', async () => {
  const report = { mode: 'labels', rows: [] as [] } as const;
  const runner = {
    async open() {},
    async close() {},
    async measure({ observeWebGPU }: { observeWebGPU?: boolean }) {
      return { result: { refreshHz: 60, side: observeWebGPU ? 'candidate' : 'baseline', samples: [] } };
    }
  };
  const slot = requireEntry([...schedule('labels')][0]);
  await assert.rejects(runRow(runner, report, { slot, measureSlot: measureLabels }), /scheduled/u);
  assert.deepEqual(report.rows, []);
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
  for (const mode of ['labels', 'scattered', 'markers', 'trajectories'] as const) {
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

test('rejects extra options for the paired diagnostics', () => {
  const runner = join(import.meta.dirname, 'run.ts');
  for (const mode of ['labels', 'scattered', 'markers', 'trajectories'] as const) {
    const result = spawnSync(process.execPath, [runner, mode, '--prepared'], { encoding: 'utf8' });
    assert.equal(result.status, 3);
    assert.match(result.stderr, /labels, scattered, markers, trajectories/u);
  }
});

test('compares changing active counts on one fixed two-million-point allocation', () => {
  const points = 2_000_000;
  const [baseline, candidate] = [
    { side: 'baseline', round: 1, points },
    { side: 'candidate', round: 1, points }
  ];
  for (const scenario of ['variable', 'alternating'] as const) {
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
  const runner = join(import.meta.dirname, 'run.ts');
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
