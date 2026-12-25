// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { median } from '@internals/vite/webgpu';
import { summarizeTimes } from './score.mjs';

test('summarizes samples by nearest rank without changing input order', () => {
  for (const [values, p50, p95, p99, max] of [
    [[], null, null, null, null],
    [[42], 42, 42, 42, 42],
    [[4, 1, 3, 2], 2, 4, 4, 4],
    [[3, 1, 1], 1, 3, 3, 3],
    [Array.from({ length: 100 }, (_, index) => 100 - index), 50, 95, 99, 100]
  ]) {
    assert.deepEqual(summarizeTimes(Object.freeze(values)), { count: values.length, p50, p95, p99, max });
  }
  assert.equal(median([4, 1, 3, 2]), 2.5);
});
