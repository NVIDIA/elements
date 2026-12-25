// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, test, type BenchRunOptions } from 'vitest';

import { LineVertexBuffer, SceneLines } from '@nvidia-elements/scene/lines';

import { takeStreamingLayerRenderData } from '../internal/layers/streaming/layer-state.js';
import { getFieldOffset } from '../internal/records/layouts/define-layout.js';
import type { RecordPublicationRange } from '../internal/records/packed-record-source.js';
import './define.js';

const options = { iterations: 10, throws: true, time: 500, warmupTime: 200 } satisfies BenchRunOptions;
const { stride } = SceneLines.layout;
const positionOffset = getFieldOffset(SceneLines.layout, 'position');
const widthOffset = getFieldOffset(SceneLines.layout, 'width');

describe(SceneLines.metadata.tag, () => {
  for (const vertices of [1_000, 10_000]) {
    const cases = [
      { name: 'appends one vertex', range: { start: vertices, count: 1 }, batch: 32 },
      { name: 'edits eight vertices', range: { start: vertices - 9, count: 8 }, batch: 32 },
      { name: 'replaces the full trajectory', range: { start: 0, count: vertices }, batch: 1 }
    ];

    for (const { name, range, batch } of cases) {
      const workload = `${name} at ${vertices.toLocaleString('en-US')} vertices`;
      // Batch the short coordinate writes to reduce timer rounding in the mean.
      test(`${workload} for coordinate preparation (batch ${batch})`, async ({ bench }) => {
        const trajectories = Array.from({ length: batch }, () => createTrajectory(vertices, range));
        await bench(
          'calculates and packs coordinates',
          { async: false, afterEach: () => trajectories.forEach(trajectory => trajectory.finishPreparation()) },
          () => trajectories.forEach(trajectory => trajectory.prepare())
        ).run(options);
      });

      test(`${workload} for publication`, async ({ bench }) => {
        const trajectory = createTrajectory(vertices, range);
        await bench(
          'publishes packed coordinates',
          {
            async: false,
            beforeEach: () => trajectory.prepare(),
            afterEach: () => trajectory.finishPublication()
          },
          () => trajectory.publish()
        ).run(options);
      });
    }
  }
});

function createTrajectory(vertices: number, range: RecordPublicationRange) {
  const append = range.start === vertices;
  const activeCount = append ? vertices + 1 : vertices;
  const source = new LineVertexBuffer({ capacity: vertices + 60 });
  const { buffer, byteOffset, byteLength } = source.mutableBytes;
  const view = new DataView(buffer, byteOffset, byteLength);
  writeCoordinates({ start: 0, count: vertices }, 0);
  source.setCount(vertices);
  const layer = new SceneLines();
  layer.widthUnit = 'pixel';
  layer.source = source;
  takeStreamingLayerRenderData(layer);

  // The final record in every edit has a base Y of zero in the playback path.
  const probeOffset = (range.start + range.count - 1) * stride + positionOffset + 4;
  let shift = -3;
  return {
    prepare() {
      shift = -shift;
      writeCoordinates(range, shift);
      if (append) source.setCount(activeCount);
    },
    publish() {
      layer.publish(range);
    },
    finishPreparation() {
      if (source.count !== activeCount || view.getFloat32(probeOffset, true) !== shift) {
        throw new Error('Expected the prepared coordinates and active count to change.');
      }
      if (append) source.setCount(vertices);
    },
    finishPublication() {
      const { bytes, count, ready, uploadRanges } = takeStreamingLayerRenderData(layer);
      const [upload] = uploadRanges;
      if (
        !ready ||
        !bytes ||
        count !== activeCount ||
        uploadRanges.length !== 1 ||
        upload?.offset !== range.start * stride ||
        upload.size !== range.count * stride
      ) {
        throw new Error('Expected the trajectory publication to capture the active count and edited range.');
      }
      const captured = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (captured.getFloat32(probeOffset, true) !== shift) {
        throw new Error('Expected the publication to capture the edited coordinates.');
      }
      if (append) {
        source.setCount(vertices);
        layer.publish({ count: 0 });
      }
    }
  };

  // Match the trajectory playback workload's coordinate calculation and packed writes.
  function writeCoordinates({ start, count }: RecordPublicationRange, verticalShift: number) {
    for (let index = start; index < start + count; index += 1) {
      const horizontal = pathX(index, vertices);
      const vertical = index > 1 && index < vertices - 10 ? 2 * Math.sin(horizontal) : 0;
      const offset = index * stride;
      view.setFloat32(offset + positionOffset, horizontal, true);
      view.setFloat32(offset + positionOffset + 4, vertical + verticalShift, true);
      view.setFloat32(offset + widthOffset, 3, true);
    }
  }
}

function pathX(index: number, vertices: number): number {
  if (index >= vertices - 10) return index - vertices;
  return index === 0 ? -55 : -50 + ((index - 1) * 39) / (vertices - 11);
}
