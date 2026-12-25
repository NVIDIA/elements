// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  WEBGPU_BUFFER_USAGE,
  type WebGPUObservedBuffer,
  type WebGPUObservedWrite,
  type WebGPUObserverSnapshot
} from '@internals/vite/webgpu';
import { boxCount, selectChangedBoxes, type BoxDistribution } from '../fixtures/playback/box-patterns.ts';
import type { MarkerProfile } from '../fixtures/playback/markers.ts';
import type { prepare as prepareMarkers } from '../fixtures/playback/scattered.ts';
import type * as Fixture from '../fixtures/playback/scattered.ts';
import type { SamplingWindow } from '../fixtures/playback/scene-fixture.ts';
import type { ProfileSession } from './profile-measure.ts';
import { schedule } from './run.ts';
import { formatMarkers, measureMarkers, summarizeMarkerPairs } from './scattered-measure.ts';
import { observerSnapshot, requireEntry } from './test-data.ts';

type MarkerPreparation = ['prepare', number[], BoxDistribution, MarkerProfile];

const epoch = 3;
const stride = 48;

function observeBuffer(createdAt: number): WebGPUObservedBuffer {
  return {
    id: 2,
    epoch: createdAt,
    usage: WEBGPU_BUFFER_USAGE.vertex,
    deviceId: 1,
    destroyed: false,
    destroyedEpoch: null,
    label: 'static geometry',
    size: 48
  };
}

function observeWrite(offset: number, options: Partial<Omit<WebGPUObservedWrite, 'offset'>> = {}): WebGPUObservedWrite {
  return { epoch, usage: WEBGPU_BUFFER_USAGE.storage, bufferId: 1, deviceId: 1, offset, size: stride, ...options };
}

function recordingSession(traffic: Partial<Pick<WebGPUObserverSnapshot, 'buffers' | 'writes'>> = {}) {
  const calls: unknown[][] = [];
  let indices: number[] = [];

  function invoke(method: string, args: unknown[]): unknown {
    if (method === 'readRefreshRate') return 120;
    if (method === 'prepare') {
      // Simulate the matching fixture operation at the browser serialization boundary.
      const [slots, distribution] = args as Parameters<typeof prepareMarkers>;
      indices = slots;
      return { stride, supportsBatch: true, mode: distribution === 'contiguous' ? 'single range' : 'batched ranges' };
    }
    if (method === 'sample') {
      const { rate, scheduled } = args[0] as SamplingWindow;
      return {
        rate,
        scheduled,
        edits: Array.from({ length: scheduled }, (_, index) => ({ index, submittedMs: 33 * index + 1, editMs: 2 }))
      };
    }
    assert.equal(method, 'checkOutput');
    return undefined;
  }

  return {
    calls,
    errors: [],
    async call<Result = unknown>(method: string, ...args: unknown[]): Promise<Result> {
      calls.push([method, ...args]);
      return invoke(method, args) as Result;
    },
    async resetObserver() {
      calls.push(['resetObserver']);
    },
    async snapshotObserver() {
      calls.push(['snapshotObserver']);
      return observerSnapshot({
        epoch,
        buffers: [observeBuffer(epoch - 1), ...(traffic.buffers ?? [])],
        submits: [{ epoch, deviceId: 1, count: 1 }],
        writes: [
          ...indices.map(index => observeWrite(index * stride)),
          observeWrite(0, { epoch: epoch - 1, usage: WEBGPU_BUFFER_USAGE.vertex, bufferId: 2 }),
          ...(traffic.writes ?? [])
        ]
      });
    }
  } satisfies ProfileSession<typeof Fixture> & { calls: unknown[][] };
}

test('measures both marker layers for every field and distribution without observing native runs', async () => {
  const session = recordingSession();
  const { refreshHz, samples } = await measureMarkers(session, false, 'candidate');
  assert.equal(refreshHz, 120);
  assert.equal(samples.length, 18);
  assert.equal(session.calls.length, 1 + 18 * 4);
  const tested = new Set();
  const profiles = session.calls.slice(1);
  for (let index = 0; index < profiles.length; index += 4) {
    const [prepare, warmup, sample, check] = profiles.slice(index, index + 4);
    const [method, indices, distribution, { tag, edit }] = requireEntry(prepare) as MarkerPreparation;
    assert.equal(method, 'prepare');
    assert.deepEqual(indices, selectChangedBoxes(distribution, 100));
    assert.equal(new Set(indices).size, 100);
    assert.ok(indices.every(slot => slot >= 0 && slot < boxCount));
    assert.deepEqual(warmup, ['sample', { rate: 30, scheduled: 8, refreshHz }]);
    assert.deepEqual(sample, [
      'sample',
      { rate: 30, scheduled: 60, refreshHz, ...(edit === 'color' && { verifyOutput: true }) }
    ]);
    assert.deepEqual(check, ['checkOutput']);
    tested.add(`${tag}/${edit}/${distribution}`);
  }
  assert.deepEqual(
    tested,
    new Set(
      ['nve-scene-arrows', 'nve-scene-mesh'].flatMap(tag =>
        ['position', 'orientation', 'color'].flatMap(edit =>
          ['contiguous', 'evenly spaced', 'random'].map(distribution => `${tag}/${edit}/${distribution}`)
        )
      )
    )
  );
});

test('observes one marker update separately before checking pixels or picking and reports paired traffic', async () => {
  const session = recordingSession();
  const native = await measureMarkers(recordingSession(), false, 'candidate');
  const { refreshHz, samples: observed } = await measureMarkers(session, true, 'candidate');
  assert.deepEqual(session.calls.slice(2, 7), [
    ['sample', { rate: 30, scheduled: 8, refreshHz }],
    ['resetObserver'],
    ['sample', { rate: 30, scheduled: 1, refreshHz }],
    ['snapshotObserver'],
    ['checkOutput']
  ]);
  const rows = [...schedule('markers')].map(slot => ({ ...slot, ...native, observed }));
  const summary = summarizeMarkerPairs(rows);
  assert.equal(summary.length, 18);
  const mesh = requireEntry(
    summary.find(
      ({ marker, distribution }) =>
        marker?.tag === 'nve-scene-mesh' && marker.edit === 'color' && distribution === 'random'
    )
  );
  assert.equal(mesh.pairs.length, 3);
  assert.deepEqual(requireEntry(mesh.pairs[2]).candidate.traffic, {
    bytes: 4800,
    expectedBytes: 4800,
    writes: 100,
    submissions: 1,
    staticWrites: 0,
    geometryAllocations: 0
  });
  const markdown = formatMarkers({
    baseline: { hash: 'old' },
    candidate: { hash: 'new' },
    harnessHash: 'test',
    summary
  });
  assert.match(markdown, /nve-scene-mesh \| color \| 100 \| random \| 100 \| 4800 \| 4800 \| 1 \| 0 \| 0/u);
  assert.match(markdown, /Static writes \| Geometry allocations/u);

  const scattering = requireEntry(requireEntry(observed[1]).traffic);
  const write = requireEntry(scattering.writes[0]);
  scattering.writes[0] = { ...write, offset: write.offset + 48 };
  assert.throws(() => summarizeMarkerPairs(rows), /omitted dirty marker 0/u);
  scattering.writes[0] = { ...write, size: 2 * write.size };
  assert.throws(() => summarizeMarkerPairs(rows), /exceeding the 1× budget/u);
});

test('rejects static mesh index uploads and geometry allocations after warmup', async () => {
  const native = await measureMarkers(recordingSession(), false, 'candidate');
  const cases: [Partial<Pick<WebGPUObserverSnapshot, 'buffers' | 'writes'>>, RegExp][] = [
    [{ writes: [observeWrite(0, { usage: 0x10, bufferId: 2 })] }, /rewrote static geometry/u],
    [{ buffers: [observeBuffer(epoch)] }, /allocated a geometry buffer/u]
  ];
  for (const [traffic, message] of cases) {
    const { samples: observed } = await measureMarkers(recordingSession(traffic), true, 'candidate');
    const rows = [...schedule('markers')].map(slot => ({ ...slot, ...native, observed }));
    assert.throws(() => summarizeMarkerPairs(rows), message);
  }
});
