// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test, type BenchRunOptions } from 'vitest';

import { required } from '@internals/testing';
import { boxCount as RECORD_COUNT, selectChangedBoxes } from '../../../../test/fixtures/playback/box-patterns.ts';
import '../../../arrows/define.js';
import '../../../cubes/define.js';
import '../../../mesh/define.js';
import type { Vec3 } from '../../math/types.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import { getFieldOffset } from '../../records/layouts/define-layout.js';
import { RangeSet } from '../../structures/range-set.js';
import { MarkerBuffer } from './buffer.js';
import { takeMarkerLayerRenderData } from './layer-state.js';
import { ArrowBuffer, CubeBuffer } from './semantic-buffer.js';

const MUTATION_BATCH = 32;
const options = { iterations: 10, throws: true, time: 200, warmupTime: 100 } satisfies BenchRunOptions;
const distributions = ['contiguous', 'evenly spaced', 'random'] as const;
type Kind = 'cubes' | 'arrows' | 'mesh';
type Field = 'position' | 'orientation' | 'color';

describe('marker publication', () => {
  describe('cubes', () => {
    for (const count of [100, 1_000]) registerEdits('cubes', 'position', count);
  });
  for (const kind of ['arrows', 'mesh'] as const) {
    describe(kind, () => {
      for (const field of ['position', 'orientation', 'color'] as const) registerEdits(kind, field, 100);
    });
  }
});

function registerEdits(kind: Kind, field: Field, count: number): void {
  for (const distribution of distributions) {
    test(`${count.toLocaleString('en-US')} ${distribution} ${field} edits across 10,000 records`, async ({ bench }) => {
      const indices = selectChangedBoxes(distribution, count);
      const { layer, bytes } = createLayer(kind);
      const edit = createEditor(bytes, { kind, field, indices });
      const ranges = indices.map(start => ({ start, count: 1 }));
      const batch = { ranges };
      const expected = new RangeSet();
      for (const index of indices) expected.add(index * MARKER.stride, MARKER.stride);
      const expectedRanges = expected.drain();
      const afterEach = () => {
        const capture = takeMarkerLayerRenderData(layer);
        if (capture.count !== RECORD_COUNT || capture.uploadRanges.length !== expectedRanges.length) {
          throw new Error('Marker publication produced an unexpected record or upload range count.');
        }
        for (const [index, range] of capture.uploadRanges.entries()) {
          if (range.offset !== expectedRanges[index]?.offset || range.size !== expectedRanges[index].size) {
            throw new Error('Marker publication produced an unexpected upload range.');
          }
        }
      };

      const initial = takeMarkerLayerRenderData(layer);
      expect(initial.count).toBe(RECORD_COUNT);
      const firstOffset = required(indices[0], 'Expected at least one changed marker.') * MARKER.stride;
      const firstRecord = bytes.slice(firstOffset, firstOffset + MARKER.stride);
      edit();
      expect(bytes.subarray(firstOffset, firstOffset + MARKER.stride)).not.toEqual(firstRecord);
      layer.publish(batch);
      const captured = takeMarkerLayerRenderData(layer).bytes;
      expect(bytes.every((byte, index) => byte === captured?.[index])).toBe(true);

      // Batch short edits to reduce the effect of timer rounding on the mean.
      await bench(`mutates packed bytes (${MUTATION_BATCH} passes)`, () => {
        for (let pass = 0; pass < MUTATION_BATCH; pass++) edit();
      }).run(options);
      const hooks = { async: false, beforeEach: edit, afterEach };
      if (distribution === 'contiguous') {
        const contiguous = { start: 0, count };
        await bench('publishes a single contiguous range', hooks, () => layer.publish(contiguous)).run(options);
      }
      await bench('publishes individual ranges', hooks, () => {
        for (const range of ranges) layer.publish(range);
      }).run(options);
      await bench('publishes batched ranges', hooks, () => layer.publish(batch)).run(options);
    });
  }
}

function createLayer(kind: Kind) {
  const positions = Array.from({ length: RECORD_COUNT }, (_, index): Vec3 => [
    ((index % 125) - 62) * 0.91,
    6 + Math.floor(index / 125) * 0.29,
    12
  ]);
  if (kind === 'arrows') {
    const layer = document.createElement('nve-scene-arrows');
    const source = new ArrowBuffer({
      records: positions.map(origin => ({ origin, vector: [0.56, 0, 0], shaftDiameter: 0.182, color: '#be8e64' }))
    });
    const bytes = source.mutableBytes;
    layer.source = source;
    return { layer, bytes };
  }
  if (kind === 'mesh') {
    const layer = document.createElement('nve-scene-mesh');
    const source = new MarkerBuffer({
      records: positions.map(position => ({ position, scale: [0.28, 0.28, 0.28], color: '#be8e64' }))
    });
    const bytes = source.mutableBytes;
    layer.source = source;
    return { layer, bytes };
  }
  const layer = document.createElement('nve-scene-cubes');
  const source = new CubeBuffer({ records: positions.map(position => ({ position, size: [0.5, 0.5, 0.5] })) });
  const bytes = source.mutableBytes;
  layer.source = source;
  return { layer, bytes };
}

function createEditor(bytes: Uint8Array, input: { kind: Kind; field: Field; indices: readonly number[] }) {
  const { kind, field, indices } = input;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fieldOffset = getFieldOffset(MARKER, field) + (kind === 'cubes' ? 8 : 0);
  const offsets = indices.map(index => index * MARKER.stride + fieldOffset);
  let alternate = false;
  if (field === 'position') {
    const entries = offsets.map(offset => ({ offset, initial: view.getFloat32(offset, true) }));
    const step = kind === 'cubes' ? 0.02 : 5;
    return () => {
      const delta = (alternate = !alternate) ? step : 2 * step;
      for (const { offset, initial } of entries) view.setFloat32(offset, initial + delta, true);
    };
  }
  if (field === 'color') {
    return () => {
      const color = (alternate = !alternate) ? 0xff00ff00 : 0xff0000ff;
      for (const offset of offsets) view.setUint32(offset, color, true);
    };
  }
  const orientations =
    kind === 'arrows'
      ? ([
          [0, Math.SQRT1_2, 0, Math.SQRT1_2],
          [0, -Math.SQRT1_2, 0, Math.SQRT1_2]
        ] as const)
      : ([
          [0, 0, 0, 1],
          [0, 0, 1, 0]
        ] as const);
  return () => {
    const quaternion = orientations[(alternate = !alternate) ? 1 : 0];
    for (const offset of offsets) {
      view.setFloat32(offset, quaternion[0], true);
      view.setFloat32(offset + 4, quaternion[1], true);
      view.setFloat32(offset + 8, quaternion[2], true);
      view.setFloat32(offset + 12, quaternion[3], true);
    }
  };
}
