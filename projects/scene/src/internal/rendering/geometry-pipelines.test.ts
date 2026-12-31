// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { createGpu } from '../../../test/rendering.js';
import { createColorPipelines, createGeometryPipeline, CULLED_TRIANGLES } from './geometry-pipelines.js';
import { MARKER_VERTEX_LAYOUTS } from './vertex-layouts.js';

describe(createGeometryPipeline.name, () => {
  it('keeps the selected vertex layout and depth comparison across color and ID passes', () => {
    const { device } = createGpu();
    const createPipeline = vi.spyOn(device, 'createRenderPipeline');
    const module = device.createShaderModule({ code: '' });
    const settings = {
      shader: module,
      sampleCount: 4,
      buffers: MARKER_VERTEX_LAYOUTS,
      depthCompare: 'less-equal',
      depthBias: 3000,
      primitive: CULLED_TRIANGLES
    } as const;

    createColorPipelines(device, {
      ...settings,
      format: 'bgra8unorm-srgb',
      opaqueEntry: 'fragmentUnlit',
      transparentEntry: 'fragmentUnlitOit'
    });
    createGeometryPipeline(device, settings, { kind: 'pick' });

    const descriptors = createPipeline.mock.calls.map(([descriptor]) => descriptor);
    expect(descriptors.map(descriptor => descriptor.fragment?.entryPoint)).toEqual([
      'fragmentUnlit',
      'fragmentUnlitOit',
      'fragmentMain'
    ]);
    expect(descriptors.map(descriptor => descriptor.multisample?.count ?? 1)).toEqual([4, 4, 1]);
    expect(descriptors.map(descriptor => descriptor.depthStencil?.depthWriteEnabled)).toEqual([true, false, true]);
    for (const descriptor of descriptors) {
      expect(descriptor.vertex).toEqual({ module, entryPoint: 'vertexMain', buffers: MARKER_VERTEX_LAYOUTS });
      expect(descriptor.primitive).toEqual(CULLED_TRIANGLES);
      expect(descriptor.depthStencil).toMatchObject({ depthCompare: 'less-equal', depthBias: 3000 });
    }
  });
});
