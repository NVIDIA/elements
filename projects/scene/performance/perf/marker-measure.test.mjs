// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WEBGPU_BUFFER_USAGE } from '@internals/vite/webgpu';
import { boxCount, selectChangedBoxes } from './box-patterns.js';
import { schedule } from './run.mjs';
import { formatMarkers, measureMarkers, summarizeMarkerPairs } from './scattered-measure.mjs';

function recordingSession(traffic = {}) {
  const calls = [];
  const epoch = 3;
  const stride = 48;
  let indices;
  const methods = {
    prepare(slots, distribution) {
      indices = slots;
      return { stride, supportsBatch: true, mode: distribution === 'contiguous' ? 'single range' : 'batched ranges' };
    },
    sample({ rate, scheduled }) {
      return {
        rate,
        scheduled,
        edits: Array.from({ length: scheduled }, (_, index) => ({ index, submittedMs: 33 * index + 1, editMs: 2 }))
      };
    },
    readRefreshRate: () => 120,
    checkOutput() {}
  };
  return {
    calls,
    errors: [],
    call(method, ...args) {
      calls.push([method, ...args]);
      return methods[method](...args);
    },
    resetObserver() {
      calls.push(['resetObserver']);
    },
    snapshotObserver() {
      calls.push(['snapshotObserver']);
      return {
        epoch,
        buffers: [{ id: 2, epoch: epoch - 1, usage: WEBGPU_BUFFER_USAGE.vertex }, ...(traffic.buffers ?? [])],
        submits: [{ epoch }],
        writes: [
          ...indices.map(index => ({
            epoch,
            usage: WEBGPU_BUFFER_USAGE.storage,
            bufferId: 1,
            offset: index * stride,
            size: stride
          })),
          { epoch: epoch - 1, usage: WEBGPU_BUFFER_USAGE.vertex, bufferId: 2 },
          ...(traffic.writes ?? [])
        ]
      };
    }
  };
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
    const [method, indices, distribution, { tag, edit }] = prepare;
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
  const mesh = summary.find(
    ({ marker, distribution }) =>
      marker.tag === 'nve-scene-mesh' && marker.edit === 'color' && distribution === 'random'
  );
  assert.equal(mesh.pairs.length, 3);
  assert.deepEqual(mesh.pairs[2].candidate.traffic, {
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

  const scattering = observed[1].traffic;
  const write = scattering.writes[0];
  scattering.writes[0] = { ...write, offset: write.offset + 48 };
  assert.throws(() => summarizeMarkerPairs(rows), /omitted dirty marker 0/u);
  scattering.writes[0] = { ...write, size: 2 * write.size };
  assert.throws(() => summarizeMarkerPairs(rows), /exceeding the 1× budget/u);
});

test('rejects static mesh index uploads and geometry allocations after warmup', async () => {
  const native = await measureMarkers(recordingSession(), false, 'candidate');
  for (const [traffic, message] of [
    [{ writes: [{ epoch: 3, usage: 0x10, bufferId: 2, offset: 0, size: 48 }] }, /rewrote static geometry/u],
    [{ buffers: [{ epoch: 3, usage: WEBGPU_BUFFER_USAGE.vertex, id: 2 }] }, /allocated a geometry buffer/u]
  ]) {
    const { samples: observed } = await measureMarkers(recordingSession(traffic), true, 'candidate');
    const rows = [...schedule('markers')].map(slot => ({ ...slot, ...native, observed }));
    assert.throws(() => summarizeMarkerPairs(rows), message);
  }
});
