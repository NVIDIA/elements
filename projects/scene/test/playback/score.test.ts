// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'vitest';

import { createRows, type SampleRow } from './sample-rows.ts';
import {
  calibrationCount,
  evaluate,
  evaluateCalibration,
  formatReport,
  profileFor,
  sizes,
  slowdownMs,
  validateStreamRun
} from './score.ts';
import { requireEntry } from './test-data.ts';

function createCalibrationInput() {
  return {
    baseline: { hash: 'identical' },
    candidate: { hash: 'identical' },
    rows: Array.from({ length: 5 }, (_, index) =>
      createRows('calibrate').map(row => ({ ...row, comparison: index + 1 }))
    ).flat()
  };
}

function setCamera(rows: SampleRow[], side: string, values: readonly number[]) {
  for (const row of rows) {
    if (row.side === side && row.points === 1_000_000)
      requireEntry(row.camera).fill(requireEntry(values[row.round - 1]));
  }
}

function cloudRows(rows: SampleRow[], side: string) {
  return rows.filter(row => row.points === 2_000_000 && row.side === side);
}

function preparedRows(): SampleRow[] {
  return createRows('quick').map(row => ({
    ...row,
    preparation:
      row.side === 'baseline'
        ? { mode: 'synchronous', durations: [], published: 0, canceled: 0, fallback: 0 }
        : { mode: 'prepared', durations: Array<number>(79).fill(6), published: 79, canceled: 0, fallback: 1 }
  }));
}

test('reports the cost and use of prepared snapshots separately from release latency', () => {
  const input = { mode: 'quick', prepared: true, rows: preparedRows() };
  const result = evaluate(input);
  const size = requireEntry(result.metrics[1]);
  assert.equal(size.candidate.cloud.latency.p95, 4);
  assert.equal(requireEntry(size.candidate.preparation).duration.p95, 6);
  assert.equal(requireEntry(size.candidate.preparation).published, 79);
  assert.equal(requireEntry(size.baseline.preparation).mode, 'synchronous');
  const markdown = formatReport({ ...input, ...result });
  assert.match(markdown, /candidate \| prepared \| 79 \| 79 \| 79 \| 0 \| 0 \| 1 \| 6\.00 \| 32,000,000/u);
});

test('counts unsupported baseline preparation and requires prepared publication of shorter candidate clouds', () => {
  const rows = createRows('quick').filter(row => row.points === 2_000_000);
  const baseline = requireEntry(rows[0]);
  const candidate = requireEntry(rows[1]);
  baseline.preparation = {
    mode: 'prepared',
    attempts: 80,
    succeeded: 40,
    published: 40,
    shorterPublished: 0,
    canceled: 0,
    fallback: 40,
    durations: Array<number>(80).fill(5)
  };
  candidate.preparation = {
    ...baseline.preparation,
    succeeded: 80,
    published: 80,
    shorterPublished: 40,
    fallback: 0
  };
  const input = { mode: 'quick', prepared: true, rows, scenario: 'alternating' as const };
  const result = evaluate(input);
  assert.equal(result.metrics.length, 1);
  const size = requireEntry(result.metrics[0]);
  assert.equal(requireEntry(size.baseline.preparation).attempts, 80);
  assert.equal(requireEntry(size.baseline.preparation).succeeded, 40);
  assert.equal(requireEntry(size.baseline.preparation).fallback, 40);
  assert.equal(requireEntry(size.candidate.preparation).shorterPublished, 40);
  const markdown = formatReport({ ...input, ...result });
  assert.match(markdown, /2,000,000, 1,999,999 active points/u);
  candidate.preparation.shorterPublished = 0;
  assert.throws(() => evaluate(input), /No prepared shorter clouds/u);
  candidate.preparation = { ...baseline.preparation, shorterPublished: 1 };
  assert.throws(() => evaluate(input), /Invalid preparation/u);
});

test('rejects missing, inconsistent or unexercised preparation in a comparison', () => {
  const rows = preparedRows();
  assert.throws(() => evaluate({ mode: 'quick', rows }), /preparation/u);
  const candidate = requireEntry(requireEntry(rows[1]).preparation);
  for (const invalid of [
    undefined,
    requireEntry(rows[0]).preparation,
    { ...candidate, published: 78 },
    { ...candidate, fallback: 0 },
    { ...candidate, fallback: 2 },
    { ...candidate, durations: Array<number>(79).fill(NaN) }
  ]) {
    requireEntry(rows[1]).preparation = invalid;
    assert.throws(() => evaluate({ mode: 'quick', prepared: true, rows }), /preparation/u);
  }
});

test('computes nearest-rank timing, gaps, missed slots, and cloud coincidence', () => {
  const mode = 'quick';
  const rows = createRows(mode);
  const row = requireEntry(rows[1]);
  row.cloud.splice(0, 2, [1, 201]);
  row.cloud.pop();
  row.boxes = row.boxes.map(([generation, elapsed]) => [generation, elapsed + (generation % 3 === 0 ? 2 : 0)]);
  row.camera = [5, 45, 15, 35, 25];
  const result = evaluate({ mode, rows });
  const round = requireEntry(requireEntry(result.metrics[0]).candidate.rounds[0]);
  assert.equal(result.verdict, 'provisional');
  assert.equal(result.exitCode, 2);
  assert.equal(round.cloud.scheduled, 80);
  assert.equal(round.cloud.skipped, 2);
  assert.equal(round.cloud.late, 1);
  assert.equal(round.cloud.missed, 3);
  assert.equal(round.cloud.longestStallMs, 196);
  assert.equal(round.boxes.coincident.count, 80);
  assert.equal(round.boxes.coincident.p95, 6);
  assert.equal(round.boxes.isolated.p95, 4);
  assert.ok(Math.abs(requireEntry(round.boxes.gap.p95) - (1000 / 30 + 2)) < 0.000001);
  assert.deepEqual(round.camera, { count: 5, p50: 25, p95: 45, p99: 45, max: 45 });
});

test('keeps quick outcomes provisional even when all observed targets pass', () => {
  const result = evaluate({ mode: 'quick', rows: createRows('quick') });
  assert.equal(result.verdict, 'provisional');
  assert.equal(result.exitCode, 0);
  assert.equal(requireEntry(result.metrics[0]).candidate.cloud.scheduled, 80);
  assert.equal(requireEntry(result.metrics[0]).candidate.cloud.onTimePercent, 100);
});

test('shares the workload sizes and sampling windows with the runner', () => {
  assert.deepEqual(sizes, [1_000_000, 2_000_000]);
  assert.deepEqual(profileFor('quick'), {
    rounds: 1,
    durationMs: 8_000,
    warmupMs: 2_000,
    samples: { camera: 5, pick: 5, seek: 4, scrub: 2 }
  });
  assert.deepEqual(profileFor('verify'), {
    rounds: 3,
    durationMs: 30_000,
    warmupMs: 5_000,
    samples: { camera: 300, pick: 300, seek: 200, scrub: 200 }
  });
  assert.deepEqual(profileFor('reference'), profileFor('verify'));
  assert.deepEqual(profileFor('calibrate'), profileFor('verify'));
});

for (const [metric, oldCount] of [
  ['camera', 100],
  ['pick', 100],
  ['seek', 40],
  ['scrub', 20]
] as const) {
  test(`rejects the old ${metric} sample count in full comparisons`, () => {
    const rows = createRows();
    requireEntry(requireEntry(rows[0])[metric]).length = oldCount;
    for (const mode of ['verify', 'reference']) {
      assert.throws(() => evaluate({ mode, rows }), new RegExp(`Invalid ${metric} samples`, 'u'));
    }
  });

  test(`uses the nearest rank for paired ${metric} p95`, () => {
    const rows = createRows();
    const candidateRows = rows.filter(row => row.points === 1_000_000 && row.side === 'candidate');
    const tail = requireEntry(profileFor('verify').samples[metric]) / 20;
    for (const row of candidateRows) requireEntry(row[metric]).fill(100, 0, tail);

    const stable = evaluate({ mode: 'verify', rows });
    assert.equal(stable.verdict, 'pass');
    assert.equal(requireEntry(requireEntry(requireEntry(stable.metrics[0]).candidate.rounds[0])[metric]).p95, 10);
    assert.equal(requireEntry(requireEntry(requireEntry(stable.metrics[0]).candidate.rounds[0])[metric]).p99, 100);

    for (const row of candidateRows.slice(0, 2)) requireEntry(row[metric])[tail] = 11.5;
    const regression = evaluate({ mode: 'verify', rows });
    assert.equal(regression.verdict, 'regression');
    const comparison = requireEntry(
      requireEntry(regression.metrics[0]).comparisons.find(item => item.metric === metric)
    );
    assert.equal(comparison.verdict, 'regression');
    assert.deepEqual(
      comparison.pairs.map(({ delta }) => delta),
      [1.5, 1.5, 0]
    );
  });
}

test('pairs each workload by round even when the builds finish in different orders', () => {
  const rows = createRows();
  setCamera(rows, 'baseline', [10, 20, 30]);
  setCamera(rows, 'candidate', [11, 18, 33]);
  const shuffled = [
    ...rows.filter(row => row.side === 'candidate').reverse(),
    ...rows.filter(row => row.side === 'baseline')
  ];
  const { metrics } = evaluate({ mode: 'verify', rows: shuffled });
  const camera = requireEntry(requireEntry(metrics[0]).comparisons.find(item => item.metric === 'camera'));
  assert.deepEqual(
    camera.pairs.map(({ round, delta }) => [round, delta]),
    [
      [1, 1],
      [2, -2],
      [3, 3]
    ]
  );
  assert.ok(requireEntry(metrics[1]).comparisons.every(item => item.pairs.every(pair => pair.delta === 0)));
});

test('requires repeated paired latency changes and the two effect thresholds', () => {
  const rows = createRows();
  setCamera(rows, 'candidate', [13, 13, 7]);
  const regression = evaluate({ mode: 'verify', rows });
  assert.equal(regression.verdict, 'regression');
  assert.equal(regression.exitCode, 1);
  const change = requireEntry(
    requireEntry(regression.metrics[0]).comparisons.find(({ metric }) => metric === 'camera')
  );
  assert.ok('medianDelta' in change && 'medianPercent' in change);
  assert.equal(change.medianDelta, 3);
  assert.equal(change.medianPercent, 30);
  assert.deepEqual(
    change.pairs.map(({ delta }) => delta),
    [3, 3, -3]
  );

  setCamera(rows, 'candidate', [8, 8, 10]);
  assert.equal(evaluate({ mode: 'verify', rows }).verdict, 'improved');
  setCamera(rows, 'candidate', [11, 11, 11]);
  assert.equal(evaluate({ mode: 'verify', rows }).verdict, 'pass');
  setCamera(rows, 'baseline', [40, 40, 40]);
  setCamera(rows, 'candidate', [42, 42, 42]);
  assert.equal(evaluate({ mode: 'verify', rows }).verdict, 'pass');
});

test('reports conflicting paired latency changes and tolerates an isolated outlier', () => {
  const rows = createRows();
  setCamera(rows, 'candidate', [13, 7, 10]);
  const noisy = evaluate({ mode: 'verify', rows });
  assert.equal(noisy.verdict, 'inconclusive');
  assert.equal(noisy.exitCode, 2);

  setCamera(rows, 'candidate', [13, 10, 10]);
  assert.equal(evaluate({ mode: 'verify', rows }).verdict, 'pass');
});

for (const [measuredVerdict, timings] of [
  ['pass', [10, 10, 10]],
  ['regression', [13, 13, 7]],
  ['improved', [8, 8, 10]],
  ['inconclusive', [13, 7, 10]]
] as const) {
  test(`reports identical-build measured ${measuredVerdict} as calibration`, () => {
    const mode = 'verify';
    const rows = createRows(mode);
    setCamera(rows, 'candidate', timings);
    const baseline = { hash: 'identical' };
    const candidate = { hash: 'identical' };
    const result = evaluate({ mode, rows, baseline, candidate });
    const stable = measuredVerdict === 'pass';
    assert.equal(result.calibration, true);
    assert.equal(result.measuredVerdict, measuredVerdict);
    assert.equal(result.verdict, stable ? 'pass' : 'inconclusive');
    assert.equal(result.exitCode, stable ? 0 : 2);

    const comparison = requireEntry(
      requireEntry(result.metrics[0]).comparisons.find(({ metric }) => metric === 'camera')
    );
    assert.equal(comparison.verdict, stable ? 'stable' : 'noise');
    assert.deepEqual(
      comparison.pairs.map(({ delta }) => delta),
      timings.map(timing => timing - 10)
    );
    const output = formatReport({ mode, baseline, candidate, ...result });
    assert.ok(output.includes(`Measured outcome **${measuredVerdict}**`));
    if (!stable) assert.match(output, /Repeat calibration under stable conditions/);
  });
}

test('requires a nonempty matching build hash for calibration', () => {
  const rows = createRows();
  setCamera(rows, 'candidate', [13, 13, 7]);
  const result = evaluate({ mode: 'verify', rows, baseline: { hash: '' }, candidate: { hash: '' } });
  assert.equal(result.calibration, false);
  assert.equal(result.verdict, 'regression');
});

test('scores five independent three-pair controls without mutating samples', () => {
  const input = createCalibrationInput();
  input.rows.reverse();
  for (const row of input.rows) {
    requireEntry(row.camera).fill(4 + row.round);
    requireEntry(row.pick).fill(6 + row.comparison);
    requireEntry(row.seek)
      .fill(9 + row.round)
      .fill(50, 0, 10);
    requireEntry(row.scrub).fill(9 + row.comparison);
  }
  const originalRows = structuredClone(input.rows);
  const result = evaluateCalibration(input);
  assert.equal(calibrationCount, 5);
  assert.equal(slowdownMs, 1.5);
  assert.equal(result.verdict, 'pass');
  assert.equal(result.exitCode, 0);
  assert.deepEqual(
    result.summary,
    ['camera', 'pick', 'seek', 'scrub'].map(metric => ({ metric, stable: 5, detected: 5, verdict: 'pass' }))
  );
  assert.deepEqual(input.rows, originalRows);
  assert.deepEqual(
    result.controls.map(({ comparison, metric }) => [comparison, metric]),
    [1, 2, 3, 4, 5].flatMap(comparison => ['camera', 'pick', 'seek', 'scrub'].map(metric => [comparison, metric]))
  );
  for (const { comparison, metric, observed, slowdown } of result.controls) {
    assert.equal(observed.verdict, 'stable');
    assert.equal(observed.medianDelta, 0);
    assert.equal(slowdown.verdict, 'regression');
    assert.equal(slowdown.medianDelta, 1.5);
    assert.deepEqual(
      slowdown.pairs.map(({ round, baseline, candidate }) => [round, baseline, candidate]),
      [1, 2, 3].map(round => {
        assert.ok(metric === 'camera' || metric === 'pick' || metric === 'seek' || metric === 'scrub');
        const p95 = { camera: 4 + round, pick: 6 + comparison, seek: 9 + round, scrub: 9 + comparison }[metric];
        return [round, p95, p95 + 1.5];
      })
    );
  }
});

test('calibration flags conflicting camera deltas and a missed picking slowdown separately', () => {
  const input = createCalibrationInput();
  for (const row of input.rows) {
    if (row.side !== 'candidate') continue;
    if (row.comparison === 1) requireEntry(row.camera).fill(requireEntry([11.5, 8.5, 10][row.round - 1]));
    if (row.comparison === 2) requireEntry(row.pick).fill(9.5);
  }
  const result = evaluateCalibration(input);
  assert.equal(result.exitCode, 2);
  assert.deepEqual(result.summary, [
    { metric: 'camera', stable: 4, detected: 5, verdict: 'inconclusive' },
    { metric: 'pick', stable: 5, detected: 4, verdict: 'inconclusive' },
    { metric: 'seek', stable: 5, detected: 5, verdict: 'pass' },
    { metric: 'scrub', stable: 5, detected: 5, verdict: 'pass' }
  ]);
  const camera = requireEntry(result.controls.find(control => control.metric === 'camera' && control.comparison === 1));
  const pick = requireEntry(result.controls.find(control => control.metric === 'pick' && control.comparison === 2));
  assert.equal(camera.observed.verdict, 'inconclusive');
  assert.equal(pick.observed.verdict, 'stable');
  assert.equal(pick.slowdown.medianDelta, 1);
  assert.equal(pick.slowdown.verdict, 'stable');
});

test('calibration is inconclusive when one slowdown reaches exactly the relative threshold', () => {
  const input = createCalibrationInput();
  for (const row of input.rows) {
    if (row.comparison === 4) requireEntry(row.seek).fill(30);
  }
  const result = evaluateCalibration(input);
  assert.equal(result.verdict, 'inconclusive');
  assert.equal(result.exitCode, 2);
  const missed = result.controls.filter(({ slowdown }) => slowdown.verdict !== 'regression');
  assert.equal(missed.length, 1);
  const { comparison, metric, observed, slowdown } = requireEntry(missed[0]);
  assert.equal(comparison, 4);
  assert.equal(metric, 'seek');
  assert.equal(observed.verdict, 'stable');
  assert.equal(slowdown.medianDelta, 1.5);
  assert.equal(slowdown.medianPercent, 5);
  assert.equal(slowdown.verdict, 'stable');
});

for (const [verdict, timings] of [
  ['regression', [13, 13, 10]],
  ['improved', [8, 8, 10]],
  ['inconclusive', [13, 7, 10]]
] as const) {
  test(`calibration is inconclusive when one observed comparison is scored ${verdict}`, () => {
    const input = createCalibrationInput();
    for (const row of input.rows) {
      if (row.comparison === 5 && row.side === 'candidate')
        requireEntry(row.scrub).fill(requireEntry(timings[row.round - 1]));
    }
    const result = evaluateCalibration(input);
    assert.equal(result.verdict, 'inconclusive');
    assert.equal(result.exitCode, 2);
    const unstable = result.controls.filter(({ observed }) => observed.verdict !== 'stable');
    assert.equal(unstable.length, 1);
    assert.equal(requireEntry(unstable[0]).comparison, 5);
    assert.equal(requireEntry(unstable[0]).metric, 'scrub');
    assert.equal(requireEntry(unstable[0]).observed.verdict, verdict);
  });
}

test('rejects calibration without identical nonempty build hashes', () => {
  const input = createCalibrationInput();
  assert.throws(() => evaluateCalibration({ ...input, candidate: { hash: 'other' } }), /identical build hashes/u);
  assert.throws(() => evaluateCalibration({ ...input, baseline: undefined }), /identical build hashes/u);
  const empty = { hash: '' };
  assert.throws(() => evaluateCalibration({ ...input, baseline: empty, candidate: empty }), /identical build hashes/u);
});

for (const [label, mutate] of [
  ['missing row', rows => rows.pop()],
  ['duplicate row', rows => (rows[1] = requireEntry(rows[0]))],
  ['out-of-range comparison', rows => (requireEntry(rows[0]).comparison = 0)],
  ['out-of-range round', rows => (requireEntry(rows[0]).round = 4)],
  ['other workload size', rows => (requireEntry(rows[0]).points = 2_000_000)],
  ['old scrub sample count', rows => (requireEntry(requireEntry(rows[0]).scrub).length = 20)],
  ['short camera series', rows => (requireEntry(requireEntry(rows[0]).camera).length = 5)],
  ['old pick sample count', rows => (requireEntry(requireEntry(rows[0]).pick).length = 100)],
  ['missing pick samples', rows => delete requireEntry(rows[0]).pick],
  ['invalid cloud stream', rows => (requireEntry(requireEntry(rows[0]).cloud[0])[1] = NaN)]
] satisfies [string, (rows: ReturnType<typeof createCalibrationInput>['rows']) => unknown][]) {
  test(`rejects calibration with ${label}`, () => {
    const input = createCalibrationInput();
    mutate(input.rows);
    assert.throws(() => evaluateCalibration(input), TypeError);
  });
}

test('rejects calibration mode in the release evaluator', () => {
  assert.throws(() => evaluate({ mode: 'calibrate', ...createCalibrationInput() }), /Invalid performance mode/u);
});

test('scores missed updates against the scheduled count across rounds', () => {
  const rows = createRows();
  for (const row of cloudRows(rows, 'candidate')) row.cloud.pop();
  const regression = evaluate({ mode: 'verify', rows });
  assert.equal(regression.verdict, 'regression');
  const { candidate, comparisons, targets } = requireEntry(regression.metrics[1]);
  assert.equal(candidate.cloud.scheduled, 900);
  assert.equal(candidate.cloud.missed, 3);
  const misses = comparisons.find(({ metric }) => metric === 'cloudMisses');
  assert.ok(misses && 'delta' in misses && misses.delta > 0.1);
  assert.equal(targets.find(({ metric }) => metric === 'cloudOnTime')?.candidate.met, false);

  for (const row of cloudRows(rows, 'baseline')) row.cloud.pop();
  assert.equal(evaluate({ mode: 'reference', rows }).verdict, 'pass');
});

test('reports an isolated missed-rate increase above the aggregate threshold as inconclusive', () => {
  const rows = createRows();
  requireEntry(cloudRows(rows, 'candidate')[0]).cloud.pop();
  const result = evaluate({ mode: 'verify', rows });
  assert.equal(result.verdict, 'inconclusive');
  const assessment = requireEntry(result.metrics[1]).comparisons.find(({ metric }) => metric === 'cloudMisses');
  assert.ok(assessment && 'delta' in assessment && assessment.delta >= 0.1);
  assert.equal(assessment.medianDelta, 0);
});

test('scores the final scheduled generation even when submission is past the drain window', () => {
  const rows = createRows();
  const cloud = requireEntry(cloudRows(rows, 'candidate')[0]).cloud;
  requireEntry(cloud[0])[1] = 99.9995;
  requireEntry(cloud[1])[1] = 300;
  requireEntry(cloud.at(-1))[1] = 30_150;
  const result = evaluate({ mode: 'verify', rows });
  const summary = requireEntry(requireEntry(result.metrics[1]).candidate.rounds[0]).cloud;
  assert.equal(summary.missed, 1);
  assert.equal(summary.late, 1);
  assert.equal(summary.skipped, 0);
  assert.equal(summary.longestStallMs, 246);
});

test('regresses when a paired round loses passing capacity and is inconclusive below it on both sides', () => {
  const rows = createRows();
  requireEntry(cloudRows(rows, 'candidate')[0]).cloud.splice(-4);
  assert.equal(evaluate({ mode: 'verify', rows }).verdict, 'regression');
  requireEntry(cloudRows(rows, 'baseline')[0]).cloud.splice(-4);
  assert.equal(evaluate({ mode: 'verify', rows }).verdict, 'inconclusive');
});

test('scores an empty observed stream as lost capacity', () => {
  const rows = createRows();
  requireEntry(cloudRows(rows, 'candidate')[0]).cloud = [];
  const result = evaluate({ mode: 'verify', rows });
  assert.equal(result.verdict, 'regression');
  assert.equal(requireEntry(requireEntry(result.metrics[1]).candidate.rounds[0]).cloud.missed, 300);
  assert.equal(requireEntry(requireEntry(result.metrics[1]).candidate.rounds[0]).cloud.latency.p95, null);
});

const invalidCases = [
  ['missing row', rows => rows.pop()],
  ['duplicate row', rows => (rows[1] = requireEntry(rows[0]))],
  ['wrong duration', rows => (requireEntry(rows[0]).durationMs = 50)],
  ['invalid refresh rate', rows => (requireEntry(rows[0]).refreshHz = Number.NaN)],
  ['missing interaction', rows => delete requireEntry(rows[0]).seek],
  ['invalid interaction', rows => (requireEntry(requireEntry(rows[0]).seek)[0] = -1)],
  ['sparse interaction', rows => Reflect.deleteProperty(requireEntry(requireEntry(rows[0]).seek), 199)],
  ['nonfinite interaction', rows => (requireEntry(requireEntry(rows[0]).scrub)[199] = Infinity)],
  ['nonnumeric interaction', rows => Reflect.set(requireEntry(requireEntry(rows[0]).scrub), 199, '10')],
  ['extra interaction sample', rows => requireEntry(requireEntry(rows[0]).scrub).push(10)],
  ['missing stream', rows => Reflect.deleteProperty(requireEntry(rows[0]), 'boxes')],
  ['duplicate generation', rows => (requireEntry(requireEntry(rows[0]).cloud[1])[0] = 1)],
  ['early submission', rows => (requireEntry(requireEntry(rows[0]).cloud[0])[1] = 99.99)],
  ['backward submission', rows => (requireEntry(requireEntry(rows[0]).cloud[0])[1] = 205)],
  ['generation beyond schedule', rows => (requireEntry(requireEntry(rows[0]).cloud.at(-1))[0] += 1)]
] satisfies [string, (rows: SampleRow[]) => unknown][];

for (const [label, mutate] of invalidCases) {
  test(`rejects ${label}`, () => {
    const rows = createRows();
    mutate(rows);
    assert.throws(() => evaluate({ mode: 'verify', rows }), TypeError);
  });
}

test('formats comparison, target, and diagnostic information in Markdown', () => {
  const mode = 'verify';
  const rows = createRows(mode);
  const report = {
    mode,
    baseline: { hash: 'baseline-sha' },
    candidate: { hash: 'candidate-sha' },
    harnessHash: 'harness-sha',
    environment: { browser: { version: 'Chrome 140' }, host: { cpu: 'Apple M4' }, refreshHz: 120, powerState: 'AC' },
    ...evaluate({ mode, rows })
  };
  const output = formatReport(report);
  assert.match(output, /baseline-sha/);
  assert.match(output, /candidate-sha/);
  assert.match(output, /harness-sha/);
  assert.match(output, /300 camera moves, 300 picks, 200 seeks and 200 scrub bursts per round/u);
  assert.match(output, /Chrome 140/);
  assert.match(output, /120 Hz/);
  assert.match(output, /Refresh by round.*round 1 60\.00 Hz/);
  assert.match(output, /99\.9%/);
  assert.match(output, /99%/);
  assert.match(output, /p50.*p95.*p99.*max/);
  assert.match(output, /Cloud-coincident/);
});

test('quick interaction timing deltas are advisory and do not change the exit status', () => {
  const mode = 'quick';
  const rows = createRows(mode);
  setCamera(rows, 'candidate', [15]);
  requireEntry(requireEntry(rows[1]).pick).fill(5);
  const result = evaluate({ mode, rows });
  assert.equal(result.exitCode, 0);
  const { comparisons, candidate } = requireEntry(result.metrics[0]);
  assert.equal(candidate.camera?.p95, 15);
  assert.equal(candidate.pick?.p95, 5);
  assert.equal(comparisons.find(({ metric }) => metric === 'camera')?.verdict, 'advisory');
  const pick = comparisons.find(({ metric }) => metric === 'pick');
  assert.ok(pick && 'medianDelta' in pick);
  assert.equal(pick.medianDelta, -5);
  const output = formatReport({ mode, ...result });
  assert.match(output, /Quick interaction timings are advisory/);
  assert.doesNotMatch(output, /potential (regression|improvement)/);
});

test('quick playback uses potential findings and retains the playback gate', () => {
  const mode = 'quick';
  const rows = createRows(mode);
  requireEntry(rows[1]).cloud = requireEntry(rows[1]).cloud.map(([generation, elapsed]) => [generation, elapsed + 2]);
  requireEntry(rows[1]).boxes = requireEntry(rows[1]).boxes.map(([generation, elapsed]) => [generation, elapsed - 2]);
  const result = evaluate({ mode, rows });
  assert.equal(result.verdict, 'provisional');
  assert.equal(result.exitCode, 2);
  const output = formatReport({ mode, ...result });
  assert.match(output, /potential regression/);
  assert.match(output, /potential improvement/);

  const baseline = { hash: 'identical' };
  const candidate = { hash: 'identical' };
  const calibration = evaluate({ mode, rows, baseline, candidate });
  assert.equal(calibration.calibration, true);
  assert.equal(calibration.measuredVerdict, 'regression');
  assert.equal(calibration.exitCode, 2);
  assert.match(formatReport({ mode, baseline, candidate, ...calibration }), /calibration noise/);
});

test('checks interaction counts, preparation and both submission streams for a single build', () => {
  const row = requireEntry(createRows('quick')[1]);
  validateStreamRun(row, 'fixed', false);
  assert.throws(() => validateStreamRun({ ...row, camera: [] }, 'fixed', false), /camera samples/u);
  assert.throws(() => validateStreamRun({ ...row, pick: Array<number>(5).fill(NaN) }, 'fixed', false), /pick samples/u);
  assert.throws(() => validateStreamRun(row, 'fixed', true), /preparation/u);
  assert.throws(() => validateStreamRun({ ...row, boxes: [] }, 'fixed', false), /below 99%/u);
  assert.throws(() => validateStreamRun({ ...row, cloud: [[1, 0]] }, 'fixed', false), /before schedule/u);
  assert.throws(() => validateStreamRun({ ...row, cloud: row.cloud.slice(1) }, 'fixed', false), /below 99%/u);
});
