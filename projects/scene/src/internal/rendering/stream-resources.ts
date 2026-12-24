// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { LINE_TOPOLOGY_CODE } from '../algorithms/line-topology.js';
import type { SceneGeometryDevice, SceneGPUBuffer, SceneGPUIndexedDrawPass } from '../gpu/platform.js';
import { createUploadedBuffer } from '../gpu/uploaded-buffer.js';
import type { LayerPartitionResources } from './partition-resources.js';
import { getStreamSize, type LineRenderItem, type PointRenderItem, type TriangleRenderItem } from './render-items.js';

const BUFFER_VERTEX = 0x20;

export interface PointSizeResources {
  pointSizes?: { readonly values: Float32Array; readonly buffers: readonly SceneGPUBuffer[] };
  readonly partitions: readonly LayerPartitionResources[];
}

export function writeStreamUniforms(
  uniforms: Float32Array,
  item: PointRenderItem | LineRenderItem | TriangleRenderItem,
  { pixelRatio, canvas }: { pixelRatio: number; canvas?: HTMLCanvasElement }
): void {
  // The frame is already in viewProjection. Keep the remaining partition offsets stable.
  uniforms[16] = item.opacity ?? 1;
  if (item.type === 'point') writePointAppearance(uniforms, item);
  uniforms[32] = pixelRatio;
  uniforms[33] = canvas?.width ?? 1;
  uniforms[34] = canvas?.height ?? 1;
  uniforms[35] = getStreamSize(item);
  uniforms[36] = item.data.count;
  uniforms[37] = item.type === 'line' ? LINE_TOPOLOGY_CODE[item.topology] : Number(item.data.planar === true);
  uniforms[38] = Number(usesWorldUnits(item));
}

function usesWorldUnits(item: PointRenderItem | LineRenderItem | TriangleRenderItem): boolean {
  return (item.type === 'point' && item.sizeUnit === 'world') || (item.type === 'line' && item.widthUnit === 'world');
}

function writePointAppearance(uniforms: Float32Array, item: PointRenderItem): void {
  uniforms[17] = Number(item.shape === 'circle');
  uniforms[18] = item.softness ?? 0;
  uniforms[19] = item.minSize ?? 0;
  uniforms[20] = item.maxSize ?? 0;
}

export function drawPoints(
  pass: SceneGPUIndexedDrawPass,
  resources: PointSizeResources,
  { index, count }: { index: number; count: number }
): void {
  const sizes = resources.pointSizes?.buffers[index];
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
      else buffers.push(createUploadedBuffer(device, data, BUFFER_VERTEX));
    });
    resources.pointSizes = { values, buffers: previous?.buffers ?? buffers };
  } catch (error) {
    buffers.forEach(buffer => buffer.destroy());
    throw error;
  }
}
