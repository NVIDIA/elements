// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'vitest';

import { schedule } from './run.ts';
import { requireEntry } from './test-data.ts';
import {
  formatTrajectories,
  summarizeTrajectoryObservation,
  summarizeTrajectoryPairs,
  trajectoryProfiles
} from './trajectory-measure.ts';

const stride = 40;

test('reports a full baseline upload on append and rejects an upload that misses the new vertex', () => {
  const sample = {
    stride,
    edits: [{ start: 1000, count: 1, previousCount: 1000, activeCount: 1001 }],
    traffic: {
      writes: [{ bufferId: 1, offset: 0, size: 1001 * stride }],
      allocations: [{ size: 1001 * stride }],
      submissions: 1
    }
  };
  assert.deepEqual(summarizeTrajectoryObservation(sample), {
    count: 1,
    bytes: 40_040,
    geometryAllocations: 1,
    geometryAllocationBytes: 40_040,
    previousCount: 1000,
    activeCount: 1001
  });
  requireEntry(sample.traffic.writes[0]).size -= stride;
  assert.throws(() => summarizeTrajectoryObservation(sample), /omitted edited trajectory vertices/u);
});

test('pairs six trajectory profiles with separate preparation, publication, and observed traffic', () => {
  const rows = [...schedule('trajectories')].map(({ round, side }) => {
    const baseline = side === 'baseline';
    const samples = trajectoryProfiles.map(({ vertices, operation }) => ({
      stride,
      edits: Array.from({ length: 60 }, (_, index) => {
        const append = operation === 'append';
        const previousCount = vertices + (append ? index : 0);
        return {
          previousCount,
          activeCount: previousCount + Number(append),
          start: requireEntry({ append: previousCount, edit: vertices - 9, replace: 0 }[operation]),
          count: requireEntry({ append: 1, edit: 8, replace: vertices }[operation]),
          prepMs: 0.25,
          publicationMs: baseline ? 0.5 : 0.2
        };
      })
    }));
    const observed = samples.map(({ edits }) => {
      const edit = requireEntry(edits[0]);
      return {
        stride,
        edits: [edit],
        traffic: {
          writes: [{ bufferId: 1, offset: edit.start * stride, size: edit.count * stride }],
          allocations: [],
          submissions: 1
        }
      };
    });
    return { round, side, samples, observed };
  });
  const summary = summarizeTrajectoryPairs(rows);
  assert.equal(summary.length, 6);
  assert.equal(requireEntry(summary[5]).pairs.length, 3);
  const report = formatTrajectories({
    baseline: { hash: 'old' },
    candidate: { hash: 'new' },
    harnessHash: 'workload',
    summary
  });
  assert.match(report, /1000 \| edit \| 0\.250 \| 0\.250 \| 0\.500 \| 0\.200 \| -0\.300/u);
  assert.match(report, /3 \| candidate \| 10000 \| append \| 10000 → 10001 \| 1 \| 40 \| 0 \| 0/u);

  requireEntry(requireEntry(rows[0]).observed[0]).edits[0] = requireEntry(
    requireEntry(requireEntry(rows[0]).samples[0]).edits.at(-1)
  );
  assert.throws(() => summarizeTrajectoryPairs(rows), /Unexpected active counts/u);
});
