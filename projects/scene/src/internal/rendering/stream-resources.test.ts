// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { createGpu } from '../../../test/rendering.js';
import { drawPoints, updatePointSizes, type PointSizeResources } from './stream-resources.js';

function partitions(): PointSizeResources {
  return {
    partitions: [0, 2].map(firstRecord => ({
      firstRecord,
      recordCount: 2,
      bindGroups: new WeakMap(),
      buffer: { destroy: vi.fn() },
      uniform: { destroy: vi.fn() },
      uniformValues: new Float32Array(40)
    }))
  };
}

describe('point size buffers', () => {
  it('aligns diameters with each partition, pads missing values, and releases optional storage', () => {
    const { buffers, device, pass } = createGpu();
    const resources = partitions();
    const write = vi.spyOn(device.queue, 'writeBuffer');
    const sizes = new Float32Array([1, 2, 3]);
    updatePointSizes(device, resources, sizes);
    updatePointSizes(device, resources, sizes);
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenCalledWith(buffers[0], 0, new Float32Array([1, 2]));
    expect(write).toHaveBeenCalledWith(buffers[1], 0, new Float32Array([3, 0]));
    drawPoints(pass, resources.pointSizes?.buffers[1], 1);
    expect(pass.setVertexBuffer).toHaveBeenCalledWith(0, buffers[1]);
    expect(pass.draw).toHaveBeenCalledWith(6, 1);
    updatePointSizes(device, resources, new Float32Array([4, 5]));
    expect(buffers).toHaveLength(2);
    expect(write).toHaveBeenCalledWith(buffers[1], 0, new Float32Array(2));
    updatePointSizes(device, resources);
    for (const buffer of buffers) expect(buffer.destroy).toHaveBeenCalledOnce();
    drawPoints(pass, resources.pointSizes?.buffers[0], 2);
    expect(pass.draw).toHaveBeenLastCalledWith(12);
  });

  it('releases the first partition when allocating the second fails', () => {
    const { buffers, device } = createGpu();
    const resources = partitions();
    const allocate = device.createBuffer.bind(device);
    device.createBuffer = descriptor => {
      if (buffers.length) throw new Error('allocation failed');
      return allocate(descriptor);
    };
    expect(() => updatePointSizes(device, resources, new Float32Array([1, 2, 3]))).toThrow('allocation failed');
    expect(buffers[0]?.destroy).toHaveBeenCalledOnce();
    expect(resources.pointSizes).toBeUndefined();
  });
});
