// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'vitest';

import { associateTextFrames, classifyText } from '../fixtures/playback/label-text.ts';
import { summarizeLabelPairs, summarizeLabels } from './label-measure.ts';
import { requireEntry } from './test-data.ts';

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
    { origin: 1000, initialText: 0 }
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
    { index: 0, textIndex: 1, publishMs: 1, submittedMs: null },
    { index: 1, textIndex: 0, publishMs: 2, submittedMs: null },
    { index: 0, textIndex: 1, publishMs: 17, submittedMs: null }
  ];
  associateTextFrames(
    edits,
    [
      [16, 0],
      [32, 1],
      [48, 1]
    ],
    { origin: 0, initialText: 0 }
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
  const sample = (submittedMs: number) => ({
    rate: 10,
    scheduled: 2,
    edits: [{ index: 0, publishMs: 0, submittedMs }]
  });
  const row = (round: number, side: string, submittedMs: number) => ({
    round,
    side,
    samples: Array<ReturnType<typeof sample>>(3).fill(sample(submittedMs)),
    observed: Array<ReturnType<typeof sample>>(3).fill(sample(1))
  });
  const single = requireEntry(
    summarizeLabelPairs([
      row(1, 'baseline', 30),
      row(1, 'candidate', 10),
      row(2, 'candidate', 20),
      row(2, 'baseline', 120),
      row(3, 'baseline', 40),
      row(3, 'candidate', 70)
    ])[0]
  );
  assert.deepEqual(
    single.pairs.map(pair => pair.p95DeltaMs),
    [-20, -100, 30]
  );
  assert.equal(single.p95DeltaMs, -20);
  assert.equal(single.baselineMisses, 4);
  assert.equal(single.candidateMisses, 3);
});
