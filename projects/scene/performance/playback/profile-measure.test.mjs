// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WebGPUTestRunner } from '@internals/vite/webgpu';
import { measureLabels, summarizeLabelPairs } from './label-measure.mjs';
import { runRow } from './run.mjs';
import { measureScattered } from './scattered-measure.mjs';
import { measureTrajectories, trajectoryProfiles } from './trajectory-measure.mjs';

function recordingSession() {
  const calls = [];
  return {
    calls,
    errors: [],
    call(method, ...args) {
      calls.push([method, ...args]);
      const [options] = args;
      if (method === 'readRefreshRate') return 120;
      if (method === 'prepare') {
        if (Array.isArray(options)) {
          const mode = args[1] === 'contiguous' ? 'single range' : 'individual ranges';
          return { stride: 48, supportsBatch: false, mode };
        }
        if (typeof options === 'object') return { stride: 40, capacity: options.vertices + 60 };
        return;
      }
      if (method !== 'sample') return;
      if (typeof options === 'number') return Array.from({ length: options }, () => ({}));
      return { ...options, edits: [{ index: 0, submittedMs: 1, publishMs: 0 }] };
    },
    resetObserver() {
      calls.push(['resetObserver']);
    },
    snapshotObserver() {
      calls.push(['snapshotObserver']);
      return { buffers: [], writes: [], submits: [{}] };
    }
  };
}

test('resets label text after warmup and observes only the shorter measurement windows', async () => {
  for (const observed of [false, true]) {
    const session = recordingSession();
    const { samples, refreshHz } = await measureLabels(session, observed);
    const expected = [['readRefreshRate']];
    for (const [changes, rate, count, observe] of [
      [1, 10, 40, 1],
      [100, 10, 60, 20],
      [100, 30, 180, 60]
    ]) {
      expected.push(['prepare', changes], ['sample', { rate, scheduled: rate, refreshHz }], ['reset']);
      if (observed) expected.push(['resetObserver']);
      expected.push(['sample', { rate, scheduled: observed ? observe : count, refreshHz }]);
      if (observed) expected.push(['snapshotObserver']);
    }
    assert.deepEqual(session.calls, expected);
    assert.deepEqual(
      samples.map(sample => 'traffic' in sample),
      Array(3).fill(observed)
    );
  }
});

test('retains trajectory warmup state and snapshots uploads before picking', async () => {
  for (const observed of [false, true]) {
    const session = recordingSession();
    const { samples } = await measureTrajectories(session, observed);
    const expected = [['readRefreshRate']];
    for (const profile of trajectoryProfiles) {
      expected.push(['prepare', profile, 8, 60], ['sample', 8]);
      if (observed) expected.push(['resetObserver']);
      expected.push(['sample', observed ? 1 : 60]);
      if (observed) expected.push(['snapshotObserver']);
      expected.push(['checkOutput']);
    }
    assert.deepEqual(session.calls, expected);
    assert.deepEqual(
      samples.map(sample => sample.edits.length),
      Array(6).fill(observed ? 1 : 60)
    );
  }
});

test('allows individual cube ranges on a saved build and rejects them on the candidate before warmup', async () => {
  const { samples } = await measureScattered(recordingSession(), false, 'baseline');
  assert.equal(samples.length, 6);
  assert.ok(samples.every(sample => sample.scheduled === 60));
  assert.equal(samples[0].mode, 'single range');
  assert.equal(samples[1].mode, 'individual ranges');
  const candidate = recordingSession();
  await assert.rejects(measureScattered(candidate, false, 'candidate'), /lacks batched range publication/u);
  assert.deepEqual(
    candidate.calls.map(([method]) => method),
    ['readRefreshRate', 'prepare']
  );
});

test('rejects incomplete or ambiguous pairs before calculating deltas', () => {
  const sample = { edits: [{ index: 0, submittedMs: 1, publishMs: 0 }], rate: 10, scheduled: 1 };
  const samples = Array(3).fill(sample);
  const baseline = { round: 2, side: 'baseline', samples, observed: samples };
  const candidate = { ...baseline, side: 'candidate' };
  assert.throws(() => summarizeLabelPairs([]), /no rounds/iu);
  assert.throws(() => summarizeLabelPairs([baseline]), /round 2.*candidate/iu);
  assert.throws(() => summarizeLabelPairs([baseline, candidate, candidate]), /round 2.*candidate/iu);
  for (const field of ['samples', 'observed']) {
    const incomplete = { ...candidate, [field]: [sample, undefined, sample] };
    assert.throws(() => summarizeLabelPairs([baseline, incomplete]), /round 2.*candidate.*profile 2/iu);
  }
});

function recordingRunner(fail) {
  const events = [];
  return Object.assign(new WebGPUTestRunner(), {
    events,
    open() {
      events.push('open');
    },
    close() {
      events.push('close');
    },
    environmentReport() {
      return {};
    },
    load({ observeWebGPU }) {
      const pass = observeWebGPU ? 'observed' : 'timed';
      events.push('load ' + pass);
      const session = recordingSession();
      session.page = {
        bringToFront() {},
        evaluate() {
          return true;
        }
      };
      session.close = () => events.push('close ' + pass);
      fail?.(session, pass);
      return session;
    }
  });
}

const slot = { side: 'candidate', round: 1 };

test('closes the clean session before opening the observer and keeps both results separate', async () => {
  const runner = recordingRunner();
  const report = { mode: 'labels', rows: [] };
  await runRow(runner, report, slot);
  assert.deepEqual(runner.events, ['open', 'load timed', 'close timed', 'load observed', 'close observed', 'close']);
  assert.equal(report.rows.length, 1);
  const [row] = report.rows;
  assert.ok(row.samples.every(sample => !('traffic' in sample)));
  assert.ok(row.observed.every(sample => sample.traffic.submissions === 1));
});

test('aborts on a browser error before starting another profile or opening an observer', async () => {
  let calls;
  const runner = recordingRunner(session => {
    calls = session.calls;
    session.errors.push('device lost');
  });
  const report = { mode: 'labels', rows: [] };
  await assert.rejects(runRow(runner, report, slot), /device lost/u);
  assert.deepEqual(report.rows, []);
  assert.deepEqual(runner.events, ['open', 'load timed', 'close timed', 'close']);
  assert.ok(calls.filter(([method]) => method === 'prepare').length <= 1);
});

test('discards partial results and closes both sessions when observation fails', async () => {
  for (const [fail, message] of [
    [
      session => {
        session.snapshotObserver = () => {
          throw new Error('snapshot failed');
        };
      },
      /snapshot failed/u
    ],
    [
      session => {
        const call = session.call.bind(session);
        session.call = (method, ...args) =>
          method === 'sample' && args[0].scheduled === 1 ? undefined : call(method, ...args);
      },
      /Missing measurement for profile 1/u
    ]
  ]) {
    const runner = recordingRunner((session, pass) => {
      if (pass === 'observed') fail(session);
    });
    const report = { mode: 'labels', rows: [] };
    await assert.rejects(runRow(runner, report, slot), message);
    assert.deepEqual(report.rows, []);
    assert.deepEqual(runner.events, ['open', 'load timed', 'close timed', 'load observed', 'close observed', 'close']);
  }
});
