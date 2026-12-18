// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { motionOffsetMs, readRefreshRate, seekOffsetMs } from './browser.js';
import { formatCalibrationReport } from './calibration.mjs';
import { profileFor } from './score.mjs';

test('refresh measurement outlasts a short burst of startup jitter and tracks a new display', async t => {
  const previous = globalThis.requestAnimationFrame;
  t.after(() => {
    if (previous) globalThis.requestAnimationFrame = previous;
    else delete globalThis.requestAnimationFrame;
  });
  for (const hz of [60, 120]) {
    let timestamp = 0;
    let frames = 0;
    globalThis.requestAnimationFrame = callback => {
      timestamp += 1000 / (frames++ < 26 ? 127 : hz);
      callback(timestamp);
    };
    assert.ok(Math.abs((await readRefreshRate()) - hz) < 0.01);
  }
});

test('camera directions and picks cover the same five offsets without overlapping the next slot', () => {
  const { durationMs, samples } = profileFor('verify');
  assert.equal(samples.camera, samples.pick);
  const period = durationMs / samples.camera;
  for (const direction of [0, 1]) {
    const offsets = Array.from({ length: samples.camera / 2 }, (_, index) => motionOffsetMs(index * 2 + direction));
    const groups = Map.groupBy(offsets, value => value);
    assert.equal(groups.size, 5);
    for (const [offset, group] of groups) {
      assert.equal(group.length, samples.camera / 10);
      assert.ok(Math.abs(offset) < period / 4);
    }
    for (const hz of [60, 120]) {
      const phases = new Set([...groups.keys()].map(ms => Math.round(((ms * hz + 1000) % 1000) / 200)));
      assert.deepEqual(phases, new Set([0, 1, 2, 3, 4]));
    }
  }
});

test('each resident target sees the same spread of request phases across a display interval', () => {
  for (const mode of ['calibrate', 'verify', 'reference']) {
    for (const metric of ['seek', 'scrub']) {
      const count = profileFor(mode).samples[metric];
      for (const target of [0, 1]) {
        const offsets = Array.from({ length: count / 2 }, (_, index) => seekOffsetMs(index * 2 + target, 100));
        const groups = Map.groupBy(offsets, value => value);
        assert.deepEqual([...groups.keys()].sort(), [0, 2, 4, 6, 8]);
        for (const group of groups.values()) assert.equal(group.length, count / 10);
      }
    }
  }
  assert.equal(seekOffsetMs(1, 120), seekOffsetMs(1, 60) / 2);
});

test('distinguishes identical measurements from a missed synthetic slowdown', () => {
  const observed = {
    pairs: [{ delta: -0.6 }, { delta: -0.7 }, { delta: 0.1 }],
    medianDelta: -0.6,
    verdict: 'stable'
  };
  const slowdown = { medianDelta: 0.9, verdict: 'stable' };
  const markdown = formatCalibrationReport({
    candidate: { hash: 'unchanged' },
    harnessHash: 'workload',
    verdict: 'inconclusive',
    exitCode: 2,
    controls: [{ comparison: 3, metric: 'scrub', observed, slowdown }]
  });
  assert.match(markdown, /unchanged/u);
  assert.match(markdown, /workload/u);
  assert.match(markdown, /300 camera moves and 300 picks/u);
  assert.match(markdown, /3 \| scrub \| -0.600, -0.700, 0.100 \| -0.600 \| stable \| 0.900 \| stable/u);
  assert.match(markdown, /0 showed noise and 1 missed the synthetic slowdown/u);
});

test('reports calibration setup failures before any browser session starts', () => {
  const markdown = formatCalibrationReport({ verdict: 'invalid', exitCode: 3, error: 'Connect to power' });
  assert.match(markdown, /invalid[\s\S]*Connect to power/u);
});
