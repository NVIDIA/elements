// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickOffsetMs, frameOffsetMs, waitForCamera, waitForFramePhase } from './browser.js';
import { formatCalibrationReport } from './calibration.mjs';
import { profileFor } from './score.mjs';

test('pick offsets cover five phases without overlapping the next slot', () => {
  const { durationMs, samples } = profileFor('verify');
  assert.equal(samples.camera, samples.pick);
  const offsets = Array.from({ length: samples.pick }, (_, index) => pickOffsetMs(index));
  const groups = Map.groupBy(offsets, value => value);
  assert.equal(groups.size, 5);
  for (const [offset, group] of groups) {
    assert.equal(group.length, samples.pick / 5);
    assert.ok(Math.abs(offset) < durationMs / samples.pick / 4);
  }
  for (const hz of [60, 120]) {
    const phases = new Set([...groups.keys()].map(ms => Math.round(((ms * hz + 1000) % 1000) / 200)));
    assert.deepEqual(phases, new Set([0, 1, 2, 3, 4]));
  }
});

test('both camera directions and resident targets sample all five frame phases', () => {
  for (const mode of ['calibrate', 'verify', 'reference']) {
    for (const metric of ['camera', 'seek', 'scrub']) {
      const count = profileFor(mode).samples[metric];
      for (const target of [0, 1]) {
        const offsets = Array.from({ length: count / 2 }, (_, index) => frameOffsetMs(index * 2 + target, 100));
        const groups = Map.groupBy(offsets, value => value);
        assert.deepEqual([...groups.keys()].sort(), [0, 2, 4, 6, 8]);
        for (const group of groups.values()) assert.equal(group.length, count / 10);
      }
    }
  }
  assert.equal(frameOffsetMs(1, 120), frameOffsetMs(1, 60) / 2);
});

function recordSchedule(t, frameMs) {
  const original = globalThis.requestAnimationFrame;
  t.after(() => {
    if (original) globalThis.requestAnimationFrame = original;
    else delete globalThis.requestAnimationFrame;
  });
  const events = [];
  let now = 0;
  globalThis.requestAnimationFrame = callback => {
    events.push('frame');
    now += frameMs;
    callback(now - 6);
  };
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    events.push(delay);
    now += delay;
    callback();
  });
  return events;
}

test('starts each seek phase from a fresh callback after the pick readback frame', async t => {
  const events = recordSchedule(t, 10);
  await waitForFramePhase(0, 100);
  await waitForFramePhase(2, 100);
  assert.deepEqual(events, ['frame', 'frame', 'frame', 'frame', 4]);
});

for (const hz of [60, 120]) {
  test(`schedules camera moves from each absolute slot and the second callback at ${hz} Hz`, async t => {
    const frameMs = 1000 / hz;
    const events = recordSchedule(t, frameMs);
    await waitForCamera(2, 225, hz);
    await waitForCamera(5, 525, hz);
    const offset = (2 * frameMs) / 5;
    assert.equal(events.length, 7);
    assert.deepEqual(
      events.filter(event => event === 'frame'),
      Array(4).fill('frame')
    );
    assert.ok(Math.abs(events[0] - (225 - 2 * frameMs)) < 0.001);
    assert.ok(Math.abs(events[3] - offset) < 0.001);
    assert.ok(Math.abs(events[4] - (300 - 2 * frameMs - offset)) < 0.001);
  });
}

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
  assert.match(markdown, /scrub \| 1\/5 \| 0\/5 \| inconclusive/u);
  assert.match(markdown, /3 \| scrub \| -0.600, -0.700, 0.100 \| -0.600 \| stable \| 0.900 \| stable/u);
  assert.match(markdown, /0 showed noise and 1 missed the synthetic slowdown/u);
});

test('reports calibration setup failures before any browser session starts', () => {
  const markdown = formatCalibrationReport({ verdict: 'invalid', exitCode: 3, error: 'Connect to power' });
  assert.match(markdown, /invalid[\s\S]*Connect to power/u);
});
