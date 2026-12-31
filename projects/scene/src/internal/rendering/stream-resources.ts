// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { LINE_TOPOLOGY_CODE } from '../algorithms/line-topology.js';
import type { SceneGeometryDevice, SceneGPUBuffer, SceneGPUIndexedDrawPass } from '../gpu/platform.js';
import { BUFFER_USAGE } from '../gpu/platform.js';
import { createUploadedBuffer } from '../gpu/uploaded-buffer.js';
import { POLYLINE_JOIN_VERTEX_COUNT } from '../math/polyline.js';
import { readInBounds } from '../structures/dense-array.js';
import { getActivePartitionRecordCount, type ConnectedLineDrawPartition } from './instance-partitions.js';
import type { LayerPartitionResources } from './partition-resources.js';
import type { FrameViewport, PointRenderItem, StreamRenderItem } from './render-items.js';

export interface PointSizeResources {
  pointSizes?: { readonly values: Float32Array; readonly buffers: readonly SceneGPUBuffer[] };
  readonly partitions: readonly LayerPartitionResources[];
}

export function writeStreamUniforms(
  uniforms: Float32Array,
  item: StreamRenderItem,
  { pixelRatio, viewportHeight, viewportWidth }: FrameViewport
): void {
  // The frame is already in viewProjection. Keep the remaining partition offsets stable.
  uniforms[16] = item.opacity ?? 1;
  if (item.type === 'point') writePointAppearance(uniforms, item);
  uniforms[32] = pixelRatio;
  uniforms[33] = viewportWidth;
  uniforms[34] = viewportHeight;
  uniforms[35] = item.type === 'point' ? item.size : item.type === 'line' ? (item.checkerboard ?? 0) : 0;
  uniforms[36] = item.data.count;
  uniforms[37] = item.type === 'line' ? LINE_TOPOLOGY_CODE[item.topology] : Number(item.data.planar === true);
  uniforms[38] = Number(usesWorldUnits(item));
}

function usesWorldUnits(item: StreamRenderItem): boolean {
  return (item.type === 'point' && item.sizeUnit === 'world') || (item.type === 'line' && item.widthUnit === 'world');
}

function writePointAppearance(uniforms: Float32Array, item: PointRenderItem): void {
  uniforms[17] = Number(item.shape === 'circle');
  uniforms[18] = item.softness ?? 0;
  uniforms[19] = item.minSize ?? 0;
  uniforms[20] = item.maxSize ?? 0;
}

// eslint-disable-next-line max-params -- @hotpath Select an existing partition without a draw wrapper.
export function drawStreamPartition(
  pass: SceneGPUIndexedDrawPass,
  item: StreamRenderItem,
  resources: PointSizeResources & { linePartitions?: readonly ConnectedLineDrawPartition[] },
  index: number
): void {
  const partition = readInBounds(resources.partitions, index);
  if (item.type === 'point')
    return drawPoints(
      pass,
      resources.pointSizes?.buffers[index],
      getActivePartitionRecordCount(item.data.count, partition)
    );
  if (item.type === 'triangle') return pass.draw(partition.recordCount);
  if (item.checkerboard !== undefined) return pass.draw(6);
  const line = resources.linePartitions?.[index];
  if (line) pass.draw(line.segmentCount * 6 + line.joinCount * POLYLINE_JOIN_VERTEX_COUNT);
}

export function drawPoints(pass: SceneGPUIndexedDrawPass, sizes: SceneGPUBuffer | undefined, count: number): void {
  if (!sizes) {
    pass.draw(count * 6);
    return;
  }
  pass.setVertexBuffer(0, sizes);
  pass.draw(6, count);
}

export function updatePointSizes(
  device: SceneGeometryDevice,
  resources: PointSizeResources,
  values?: Float32Array
): void {
  const previous = resources.pointSizes;
  if (previous?.values === values) return;
  if (!values) {
    previous?.buffers.forEach(buffer => buffer.destroy());
    resources.pointSizes = undefined;
    return;
  }
  const buffers: SceneGPUBuffer[] = [];
  try {
    resources.partitions.forEach(({ firstRecord, recordCount }, index) => {
      const slice = values.subarray(firstRecord, firstRecord + recordCount);
      // Pad missing diameters with the shader's zero sentinel for the layer default.
      const data = slice.length === recordCount ? slice : new Float32Array(recordCount);
      if (data !== slice) data.set(slice);
      const buffer = previous?.buffers[index];
      // eslint-disable-next-line local-performance/no-gpu-upload-in-loop -- Each partition owns a separate vertex buffer.
      if (buffer) device.queue.writeBuffer(buffer, 0, data);
      else buffers.push(createUploadedBuffer(device, data, BUFFER_USAGE.VERTEX));
    });
    resources.pointSizes = { values, buffers: previous?.buffers ?? buffers };
  } catch (error) {
    buffers.forEach(buffer => buffer.destroy());
    throw error;
  }
}
