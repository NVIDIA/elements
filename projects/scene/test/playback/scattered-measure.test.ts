// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'vitest';

import { boxCount, selectChangedBoxes } from '../fixtures/playback/box-patterns.ts';
import { schedule } from './run.ts';
import {
  formatScattered,
  scatteredProfiles,
  summarizeScattered,
  summarizeScatteredPairs,
  validateScatteredWrites
} from './scattered-measure.ts';
import { requireEntry } from './test-data.ts';

test('uses stable unique slots at both edit counts and covers the box buffer in scattered profiles', () => {
  assert.equal(scatteredProfiles.length, 6);
  for (const { changes, distribution, indices } of scatteredProfiles) {
    assert.equal(indices.length, changes);
    assert.equal(new Set(indices).size, changes);
    assert.equal(
      indices.every(index => index >= 0 && index < boxCount),
      true
    );
    assert.deepEqual(selectChangedBoxes(distribution, changes), indices);
    if (distribution === 'contiguous') assert.equal(indices.at(-1), changes - 1);
    if (distribution === 'evenly spaced') assert.equal(indices.at(-1), boxCount - boxCount / changes);
    if (distribution === 'random') {
      assert.ok(Math.max(...indices) - Math.min(...indices) > boxCount * 0.95);
      assert.ok(indices.some((index, slot) => slot > 0 && index < requireEntry(indices[slot - 1])));
    }
  }
});

test('includes skipped, superseded, and late edits alongside CPU and submission interval percentiles', () => {
  const edits = [
    { index: 0, editMs: 1, submittedMs: 5 },
    { index: 1, editMs: 4, submittedMs: null },
    { index: 3, editMs: 2, submittedMs: 145 },
    { index: 4, editMs: 3, submittedMs: 155 }
  ];
  assert.deepEqual(summarizeScattered({ rate: 30, scheduled: 5, edits, mode: 'individual ranges' }), {
    mode: 'individual ranges',
    scheduled: 5,
    skipped: 1,
    dropped: 1,
    late: 1,
    cpu: { count: 4, p50: 2, p95: 4, p99: 4, max: 4 },
    interval: { count: 2, p50: 10, p95: 140, p99: 140, max: 140 }
  });
});

test('requires coverage of each dirty record even when the byte count matches', () => {
  const stride = 48;
  const sample = {
    stride,
    edits: [{ submittedMs: 2 }],
    traffic: {
      writes: [{ bufferId: 1, offset: 2 * stride, size: 2 * stride }],
      submissions: 1
    }
  };
  assert.deepEqual(validateScatteredWrites(sample, [2, 3]), {
    bytes: 96,
    expectedBytes: 96,
    writes: 1,
    submissions: 1
  });
  assert.throws(() => validateScatteredWrites(sample, [2, 4]), /omitted dirty cube 4/u);
  assert.throws(() => validateScatteredWrites(sample, [2]), /exceeding the 1.05× budget/u);
  assert.throws(() => validateScatteredWrites({ ...sample, edits: [{ submittedMs: null }] }, [2, 3]), /must submit/u);
  const extraSubmission = { ...sample, traffic: { ...sample.traffic, submissions: 2 } };
  assert.throws(() => validateScatteredWrites(extraSubmission, [2, 3]), /must submit/u);
});

test('reports paired timings with actual publishing modes and independent observed traffic', () => {
  const stride = 48;
  const rows = [...schedule('scattered')].map(({ side, round }) => {
    const baseline = side === 'baseline';
    const samples = scatteredProfiles.map(({ distribution }) => ({
      rate: 30,
      scheduled: 60,
      mode: distribution === 'contiguous' ? 'single range' : baseline ? 'individual ranges' : 'batched ranges',
      edits: [
        { index: 0, editMs: baseline ? 5 : 2, submittedMs: 12 },
        { index: 1, editMs: 1, submittedMs: 45 }
      ]
    }));
    const observed = scatteredProfiles.map(({ indices }, index) => ({
      ...requireEntry(samples[index]),
      stride,
      edits: requireEntry(samples[index]).edits.slice(0, 1),
      traffic: { submissions: 1, writes: indices.map(slot => ({ bufferId: 1, offset: slot * stride, size: stride })) }
    }));
    return { side, round, samples, observed };
  });
  const summary = summarizeScatteredPairs(rows);
  assert.deepEqual(
    requireEntry(summary[1]).pairs.map(pair => pair.round),
    [1, 2, 3]
  );
  const markdown = formatScattered({
    baseline: { hash: 'old' },
    candidate: { hash: 'new' },
    harnessHash: 'workload',
    summary
  });
  assert.match(
    markdown,
    /100 \| evenly spaced \| individual ranges \| 5\.00 \| 33\.00 \| 174\/0\/0 of 180 \| batched ranges \| 2\.00.*-3\.00/u
  );
  assert.match(markdown, /2 \| candidate \| 100 \| evenly spaced \| 100 \| 4800 \| 4800 \| 1/u);
  requireEntry(requireEntry(rows[0]).samples[1]).edits.pop();
  assert.throws(() => summarizeScatteredPairs(rows), /produced no submission intervals/u);
});
