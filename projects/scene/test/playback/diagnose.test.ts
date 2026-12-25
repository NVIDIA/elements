// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'vitest';

import { diagnosticSizes, formatDiagnostics, summarizeDiagnostics } from './diagnose.ts';
import { requireEntry } from './test-data.ts';

function createRows() {
  return [100_000, 500_000, 1_000_000, 2_000_000].map(points => ({
    points,
    refreshHz: 120,
    samples: Array.from({ length: 30 }, (_, index) => ({
      generation: 6 + index,
      releaseMs: index / 10,
      publishMs: 1.5,
      beforeCopyMs: 0.375,
      copyMs: 1,
      afterCopyMs: 0.125,
      boxesMs: 0.5,
      waitMs: index,
      prepareMs: 1,
      uploadMs: 1,
      encodeMs: 0.5,
      submitMs: 0.25,
      afterSubmitMs: 0.25,
      totalMs: 5 + index,
      copyCalls: 2,
      copyBytes: points * 16,
      storageWrites: 3,
      storageBytes: points * 16 + 4_800
    }))
  }));
}

test('summarizes all sizes and uses nearest-rank p50 and p95 for each stage', () => {
  const summary = summarizeDiagnostics(createRows().reverse());
  assert.deepEqual(
    summary.map(({ points }) => points),
    diagnosticSizes
  );
  const first = requireEntry(summary[0]);
  assert.equal(first.refreshHz, 120);
  assert.equal(first.count, 30);
  assert.equal(Object.keys(first.measurements).length, 17);
  assert.deepEqual(first.measurements.releaseMs, { p50: 1.4, p95: 2.8 });
  assert.deepEqual(first.measurements.beforeCopyMs, { p50: 0.375, p95: 0.375 });
  assert.deepEqual(first.measurements.afterCopyMs, { p50: 0.125, p95: 0.125 });
  assert.deepEqual(first.measurements.waitMs, { p50: 14, p95: 28 });
  assert.deepEqual(first.measurements.totalMs, { p50: 19, p95: 33 });
  assert.deepEqual(first.measurements.copyCalls, { p50: 2, p95: 2 });
  assert.deepEqual(first.measurements.storageBytes, { p50: 1_604_800, p95: 1_604_800 });
});

test('accepts complete timings with sub-precision clock differences or long intervals', () => {
  const rows = createRows();
  const sample = requireEntry(requireEntry(rows[0]).samples[0]);
  sample.waitMs = 1_000;
  sample.totalMs = 1_005.001;
  assert.doesNotThrow(() => summarizeDiagnostics(rows));
});

const invalidCases = [
  ['missing size', rows => rows.pop(), /all four sizes/u],
  [
    'duplicate size',
    rows => (requireEntry(rows[1]).points = requireEntry(rows[0]).points),
    /duplicate diagnostic size/u
  ],
  ['unknown size', rows => (requireEntry(rows[0]).points = 65_536), /diagnostic size/u],
  ['invalid refresh rate', rows => (requireEntry(rows[0]).refreshHz = Number.NaN), /diagnostic refresh rate/u],
  ['missed sample', rows => requireEntry(rows[0]).samples.pop(), /30 samples/u],
  [
    'duplicated generation',
    rows => (requireEntry(requireEntry(rows[0]).samples[1]).generation = 6),
    /diagnostic generation/u
  ],
  [
    'missing stage',
    rows => Reflect.deleteProperty(requireEntry(requireEntry(rows[0]).samples[0]), 'waitMs'),
    /diagnostic waitMs/u
  ],
  [
    'missing pre-copy stage',
    rows => Reflect.deleteProperty(requireEntry(requireEntry(rows[0]).samples[0]), 'beforeCopyMs'),
    /diagnostic beforeCopyMs/u
  ],
  [
    'nonfinite stage',
    rows => (requireEntry(requireEntry(rows[0]).samples[0]).copyMs = Number.POSITIVE_INFINITY),
    /diagnostic copyMs/u
  ],
  [
    'negative remaining publication time',
    rows => (requireEntry(requireEntry(rows[0]).samples[0]).afterCopyMs = -0.1),
    /diagnostic afterCopyMs/u
  ],
  ['negative stage', rows => (requireEntry(requireEntry(rows[0]).samples[0]).submitMs = -0.1), /diagnostic submitMs/u],
  [
    'fractional count',
    rows => (requireEntry(requireEntry(rows[0]).samples[0]).storageWrites = 0.5),
    /diagnostic storageWrites/u
  ],
  [
    'incorrect publication split',
    rows => (requireEntry(requireEntry(rows[0]).samples[0]).copyMs = 0.75),
    /Inconsistent point publication/u
  ],
  [
    'incorrect total',
    rows => (requireEntry(requireEntry(rows[0]).samples[0]).totalMs = 0),
    /Inconsistent total duration/u
  ]
] satisfies [string, (rows: ReturnType<typeof createRows>) => unknown, RegExp][];

for (const [label, mutate, expected] of invalidCases) {
  test(`rejects ${label}`, () => {
    const rows = createRows();
    mutate(rows);
    assert.throws(() => summarizeDiagnostics(rows), { name: 'TypeError', message: expected });
  });
}

test('reports each stage with its measurement boundary and the measured environment', () => {
  const output = formatDiagnostics({
    summary: summarizeDiagnostics(createRows()),
    candidate: { hash: 'sample-build' },
    environment: {
      browser: { name: 'Chromium', version: '147' },
      host: { cpu: 'Apple M4 Pro' },
      adapter: { description: '', architecture: 'metal', vendor: 'apple' },
      viewport: { width: 1280, height: 720 },
      devicePixelRatio: 1,
      powerState: 'AC'
    }
  });
  assert.match(output, /sample-build/u);
  assert.match(output, /Chromium 147 · Apple M4 Pro · GPU apple metal · 1280 × 720 at DPR 1 · Power AC/u);
  assert.match(output, /Stage \(p50 \/ p95\).*100,000.*500,000.*1,000,000.*2,000,000/u);
  assert.match(output, /Wait for the submitting animation frame \(ms\) \| 14\.000 \/ 28\.000/u);
  assert.match(output, /Display refresh \(Hz\) \| 120\.00/u);
  assert.match(output, /Clouds publish at 10 Hz and boxes at 30 Hz/u);
  assert.match(output, /before the first snapshot copy includes validation and opacity classification/u);
  assert.match(output, /remaining publication interval includes bookkeeping between and after those calls/u);
  assert.match(output, /Publication start → first snapshot copy \(ms\) \| 0\.375 \/ 0\.375/u);
  assert.match(output, /WebGPU timings measure time inside the CPU API calls/u);
  assert.match(output, /before GPU completion or display presentation/u);
});
