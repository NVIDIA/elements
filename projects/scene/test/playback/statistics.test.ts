// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'vitest';

import { comparePairedLatency, comparePairedRates } from '@internals/testing/performance';
import { median } from '@internals/vite/webgpu';
import { summarizeTimes } from './score.ts';

test('summarizes samples by nearest rank without changing input order', () => {
  for (const [values, p50, p95, p99, max] of [
    [[], null, null, null, null],
    [[42], 42, 42, 42, 42],
    [[4, 1, 3, 2], 2, 4, 4, 4],
    [[3, 1, 1], 1, 3, 3, 3],
    [Array.from({ length: 100 }, (_, index) => 100 - index), 50, 95, 99, 100]
  ] as const) {
    assert.deepEqual(summarizeTimes(Object.freeze(values)), { count: values.length, p50, p95, p99, max });
  }
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test('rejects invalid paired measurements before scoring them', () => {
  const thresholds = { absolute: 1, percent: 5 };
  const pair = { round: 1, baseline: 10, candidate: 12 };
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.throws(() => comparePairedLatency([{ ...pair, candidate: value }], thresholds), /finite/u);
    assert.throws(() => comparePairedRates([{ ...pair, baseline: value }], 2, 1), /finite/u);
    assert.throws(() => comparePairedRates([pair], value, 1), /finite/u);
  }
  assert.throws(() => comparePairedLatency([pair, pair], thresholds), /distinct/u);
  assert.equal(comparePairedLatency([{ ...pair, baseline: null }], thresholds).verdict, 'inconclusive');
});
