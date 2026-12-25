// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'vitest';

import { WebGPUTestRunner, type WebGPUTestSession } from '@internals/vite/webgpu';
import { measureLabels, summarizeLabelPairs } from './label-measure.ts';
import { runRow } from './run.ts';
import { measureScattered } from './scattered-measure.ts';
import { observerSnapshot, requireEntry } from './test-data.ts';
import { measureTrajectories, trajectoryProfiles } from './trajectory-measure.ts';

function prepareResult(options: unknown, distribution: unknown): unknown {
  if (Array.isArray(options)) {
    const mode = distribution === 'contiguous' ? 'single range' : 'individual ranges';
    return { stride: 48, supportsBatch: false, mode };
  }
  if (typeof options === 'object' && options && 'vertices' in options && typeof options.vertices === 'number') {
    return { stride: 40, capacity: options.vertices + 60 };
  }
  return undefined;
}

function recordingSession() {
  const calls: unknown[][] = [];
  const errors: string[] = [];

  function invoke(method: string, args: unknown[]): unknown {
    const [options] = args;
    if (method === 'readRefreshRate') return 120;
    if (method === 'prepare') return prepareResult(options, args[1]);
    if (method !== 'sample') return undefined;
    if (typeof options === 'number') return Array.from({ length: options }, () => ({}));
    assert.ok(typeof options === 'object' && options !== null);
    return { ...options, edits: [{ index: 0, submittedMs: 1, publishMs: 0 }] };
  }

  return {
    calls,
    errors,
    async call<Result = unknown>(method: string, ...args: unknown[]): Promise<Result> {
      calls.push([method, ...args]);
      return invoke(method, args) as Result;
    },
    async resetObserver() {
      calls.push(['resetObserver']);
    },
    async snapshotObserver() {
      calls.push(['snapshotObserver']);
      return observerSnapshot({ submits: [{ count: 1, deviceId: 1, epoch: 1 }] });
    }
  } satisfies Pick<WebGPUTestSession, 'call' | 'errors' | 'resetObserver' | 'snapshotObserver'> & {
    calls: unknown[][];
  };
}

test('resets label text after warmup and observes only the shorter measurement windows', async () => {
  for (const observed of [false, true]) {
    const session = recordingSession();
    const { samples, refreshHz } = await measureLabels(session, observed);
    const expected: unknown[][] = [['readRefreshRate']];
    for (const [changes, rate, count, observe] of [
      [1, 10, 40, 1],
      [100, 10, 60, 20],
      [100, 30, 180, 60]
    ] as const) {
      expected.push(['prepare', changes], ['sample', { rate, scheduled: rate, refreshHz }], ['reset']);
      if (observed) expected.push(['resetObserver']);
      expected.push(['sample', { rate, scheduled: observed ? observe : count, refreshHz }]);
      if (observed) expected.push(['snapshotObserver']);
      expected.push(['checkOutput']);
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
    const expected: unknown[][] = [['readRefreshRate']];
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
  assert.equal(requireEntry(samples[0]).mode, 'single range');
  assert.equal(requireEntry(samples[1]).mode, 'individual ranges');
  const candidate = recordingSession();
  await assert.rejects(measureScattered(candidate, false, 'candidate'), /lacks batched range publication/u);
  assert.deepEqual(
    candidate.calls.map(([method]) => method),
    ['readRefreshRate', 'prepare']
  );
});

test('rejects incomplete or ambiguous pairs before calculating deltas', () => {
  const sample = { edits: [{ index: 0, submittedMs: 1, publishMs: 0 }], rate: 10, scheduled: 1 };
  const samples = Array.from({ length: 3 }, () => sample);
  const baseline = { round: 2, side: 'baseline', samples, observed: samples };
  const candidate = { ...baseline, side: 'candidate' };
  assert.throws(() => summarizeLabelPairs([]), /no rounds/iu);
  assert.throws(() => summarizeLabelPairs([baseline]), /round 2.*candidate/iu);
  assert.throws(() => summarizeLabelPairs([baseline, candidate, candidate]), /round 2.*candidate/iu);
  for (const field of ['samples', 'observed'] as const) {
    const incomplete = { ...candidate, [field]: [sample, undefined, sample] };
    assert.throws(() => summarizeLabelPairs([baseline, incomplete]), /round 2.*candidate.*profile 2/iu);
  }
});

type LabelRun = Awaited<ReturnType<typeof measureLabels>>;
type RecordingSession = ReturnType<typeof recordingSession>;
type SessionFailure = (session: RecordingSession, pass: 'observed' | 'timed') => void;

function recordingRunner(fail?: SessionFailure) {
  const events: string[] = [];
  return Object.assign(new WebGPUTestRunner(), {
    events,
    async open() {
      events.push('open');
    },
    async close() {
      events.push('close');
    },
    async environmentReport() {
      return {
        adapter: { available: true },
        browser: { name: 'Chromium', version: 'test' },
        buildMode: 'production',
        devicePixelRatio: 1,
        host: { architecture: 'test', cpu: 'test', operatingSystem: 'test' },
        powerState: 'AC',
        viewport: { width: 1280, height: 720 },
        worktree: { commit: 'test', status: 'test' }
      };
    },
    async load({ observeWebGPU } = {}) {
      const pass = observeWebGPU ? 'observed' : 'timed';
      events.push('load ' + pass);
      const session = recordingSession();
      fail?.(session, pass);
      // The measurement runner only exercises visibility evaluation and the recorded fixture operations.
      const page: Pick<WebGPUTestSession['page'], 'bringToFront' | 'evaluate'> = {
        async bringToFront() {},
        async evaluate<Result>(): Promise<Awaited<Result>> {
          return true as Awaited<Result>;
        }
      };
      return {
        ...session,
        adapter: { available: true },
        async createCDPSession(): Promise<never> {
          throw new Error('Measurement tests do not open CDP sessions.');
        },
        page: page as WebGPUTestSession['page'],
        async close() {
          events.push('close ' + pass);
        }
      };
    }
  } satisfies Pick<WebGPUTestRunner, 'open' | 'close' | 'environmentReport' | 'load'> & { events: string[] });
}

const slot = { side: 'candidate', round: 1 } as const;

function createReport(): Parameters<typeof runRow<LabelRun>>[1] {
  return { mode: 'labels', rows: [] };
}

test('closes the clean session before opening the observer and keeps both results separate', async () => {
  const runner = recordingRunner();
  const report = createReport();
  await runRow(runner, report, { slot, measureSlot: measureLabels });
  assert.deepEqual(runner.events, ['open', 'load timed', 'close timed', 'load observed', 'close observed', 'close']);
  assert.equal(report.rows.length, 1);
  const row = requireEntry(report.rows[0]);
  assert.ok(requireEntry(row.samples).every(sample => !('traffic' in sample)));
  assert.ok(requireEntry(row.observed).every(sample => sample.traffic?.submissions === 1));
});

test('aborts on a browser error before starting another profile or opening an observer', async () => {
  let calls: unknown[][] = [];
  const runner = recordingRunner(session => {
    calls = session.calls;
    session.errors.push('device lost');
  });
  const report = createReport();
  await assert.rejects(runRow(runner, report, { slot, measureSlot: measureLabels }), /device lost/u);
  assert.deepEqual(report.rows, []);
  assert.deepEqual(runner.events, ['open', 'load timed', 'close timed', 'close']);
  assert.ok(calls.filter(([method]) => method === 'prepare').length <= 1);
});

test('discards partial results and closes both sessions when observation fails', async () => {
  const cases: [(session: RecordingSession) => void, RegExp][] = [
    [
      session => {
        session.snapshotObserver = async () => {
          throw new Error('snapshot failed');
        };
      },
      /snapshot failed/u
    ],
    [
      session => {
        const call = session.call.bind(session);
        session.call = async <Result>(method: string, ...args: unknown[]): Promise<Result> => {
          const [options] = args;
          if (
            method === 'sample' &&
            typeof options === 'object' &&
            options &&
            'scheduled' in options &&
            options.scheduled === 1
          ) {
            return undefined as Result;
          }
          return call<Result>(method, ...args);
        };
      },
      /Missing measurement for profile 1/u
    ]
  ];
  for (const [fail, message] of cases) {
    const runner = recordingRunner((session, pass) => {
      if (pass === 'observed') fail(session);
    });
    const report = createReport();
    await assert.rejects(runRow(runner, report, { slot, measureSlot: measureLabels }), message);
    assert.deepEqual(report.rows, []);
    assert.deepEqual(runner.events, ['open', 'load timed', 'close timed', 'load observed', 'close observed', 'close']);
  }
});
