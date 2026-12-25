// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { requiredAt } from '../../../test/values.js';
import { LINE_TOPOLOGY_WGSL } from '../algorithms/line-topology.js';
import type { SceneGPURenderPipelineDescriptor } from '../gpu/platform.js';
import { POLYLINE_WGSL } from '../math/polyline.js';
import { createStreamPipelines, GRID_DEPTH_BIAS, LINE_PICK_SHADER } from './stream-pipelines.js';

describe(createStreamPipelines.name, () => {
  it('should reserve positive depth bias while keeping every transparent pass read-only', () => {
    const descriptors: SceneGPURenderPipelineDescriptor[] = [];
    const shaderSources: string[] = [];
    const pipeline = { getBindGroupLayout: () => ({}) };
    const pipelines = createStreamPipelines(
      {
        createCommandEncoder: () => ({ beginRenderPass: () => ({ end: () => undefined }), finish: () => ({}) }),
        createRenderPipeline: descriptor => {
          descriptors.push(descriptor);
          return pipeline;
        },
        createShaderModule: descriptor => {
          shaderSources.push(descriptor.code);
          return {};
        },
        destroy: () => undefined,
        lost: new Promise(() => undefined),
        queue: { submit: () => undefined }
      },
      'bgra8unorm'
    );

    expect(GRID_DEPTH_BIAS).toBe(3000);
    expect(descriptors).toHaveLength(8);
    const depthStencils = descriptors.map(descriptor => descriptor.depthStencil as Record<string, unknown>);
    expect(
      depthStencils.filter(depthStencil => typeof depthStencil.depthBias === 'number' && depthStencil.depthBias > 0)
    ).toEqual([
      expect.objectContaining({
        depthBiasClamp: 0,
        depthBiasSlopeScale: 0,
        depthCompare: 'less',
        depthWriteEnabled: true,
        format: 'depth24plus'
      }),
      expect.objectContaining({
        depthBiasClamp: 0,
        depthBiasSlopeScale: 0,
        depthCompare: 'less',
        depthWriteEnabled: false,
        format: 'depth24plus'
      })
    ]);
    expect(depthStencils.filter(depthStencil => depthStencil.depthBias === undefined)).toHaveLength(6);
    expect(shaderSources).toHaveLength(4);
    for (const source of [requiredAt(shaderSources, 0), requiredAt(shaderSources, 3), LINE_PICK_SHADER]) {
      expect(source.split(POLYLINE_WGSL)).toHaveLength(2);
      expect(source.split(LINE_TOPOLOGY_WGSL)).toHaveLength(2);
    }
    expect(shaderSources.every(source => source.match(/fn srgbToLinear/g)?.length === 1)).toBe(true);
    expect(depthStencils.slice(0, 6).map(depthStencil => depthStencil.depthWriteEnabled)).toEqual([
      true,
      false,
      true,
      false,
      true,
      false
    ]);
    for (const index of [1, 3, 5, 7]) {
      expect(descriptors[index]?.fragment).toMatchObject({
        entryPoint: 'fragmentOit',
        targets: [{ format: 'rgba16float' }, { format: 'r8unorm' }]
      });
    }

    const checkerboard = pipelines.checkerboard;
    expect(pipelines.checkerboard).toBe(checkerboard);
    expect(descriptors).toHaveLength(10);
    expect(shaderSources).toHaveLength(5);
    expect(descriptors.slice(8).map(descriptor => descriptor.depthStencil)).toEqual([
      expect.objectContaining({ depthBias: GRID_DEPTH_BIAS, depthWriteEnabled: true }),
      expect.objectContaining({ depthBias: GRID_DEPTH_BIAS, depthWriteEnabled: false })
    ]);
    expect(descriptors[9]?.fragment).toMatchObject({ entryPoint: 'fragmentOit' });
  });
});
