// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as gpu from '../gpu/platform.js';
import { oitTargetStates } from './transparency.js';

export interface PipelinePair {
  readonly opaque: gpu.SceneGPURenderPipeline;
  readonly transparent: gpu.SceneGPURenderPipeline;
}

type PrimitiveState = NonNullable<gpu.SceneGPURenderPipelineDescriptor['primitive']>;

export const TRIANGLE_PRIMITIVE = { topology: 'triangle-list', frontFace: 'ccw', cullMode: 'none' } as const;
export const CULLED_TRIANGLES = { ...TRIANGLE_PRIMITIVE, cullMode: 'back' } as const;

interface GeometryPipelineSettings {
  readonly sampleCount?: gpu.SceneSampleCount;
  readonly shader: gpu.SceneGPUShaderModule | string;
  readonly buffers?: readonly gpu.SceneGPUVertexBufferLayout[];
  readonly depthBias?: number;
  readonly depthCompare?: 'less' | 'less-equal';
  readonly primitive?: PrimitiveState;
}

type GeometryPass =
  | { readonly kind: 'pick' }
  | { readonly kind: 'opaque'; readonly format: string; readonly entryPoint?: string }
  | { readonly kind: 'transparent'; readonly entryPoint?: string };

/** Builds the shared vertex and depth descriptors for Scene geometry passes. */
export function createGeometryPipeline(
  device: gpu.SceneGPURenderPipelineDevice,
  settings: GeometryPipelineSettings,
  pass: GeometryPass
): gpu.SceneGPURenderPipeline {
  const { buffers, depthBias, depthCompare = 'less', primitive = TRIANGLE_PRIMITIVE } = settings;
  const module = resolveShaderModule(device, settings.shader);
  const transparent = pass.kind === 'transparent';
  return device.createRenderPipeline({
    layout: 'auto',
    multisample: colorSamples(pass, settings.sampleCount),
    vertex: { module, entryPoint: 'vertexMain', ...(buffers ? { buffers } : {}) },
    fragment: {
      module,
      entryPoint:
        pass.kind === 'pick' ? 'fragmentMain' : (pass.entryPoint ?? (transparent ? 'fragmentOit' : 'fragmentMain')),
      targets:
        pass.kind === 'pick'
          ? [{ format: 'rgba8uint' }, { format: 'r32float' }]
          : transparent
            ? oitTargetStates()
            : [{ format: pass.format }]
    },
    primitive: { ...primitive },
    depthStencil: {
      format: 'depth24plus',
      depthWriteEnabled: !transparent,
      depthCompare,
      ...(depthBias === undefined ? {} : { depthBias, depthBiasClamp: 0, depthBiasSlopeScale: 0 })
    }
  });
}

function colorSamples(pass: GeometryPass, count?: gpu.SceneSampleCount) {
  return pass.kind !== 'pick' && count === 4 ? ({ count } as const) : undefined;
}

export function createColorPipelines(
  device: gpu.SceneGPURenderPipelineDevice,
  settings: GeometryPipelineSettings & {
    readonly format: string;
    readonly opaqueEntry?: string;
    readonly transparentEntry?: string;
  }
): PipelinePair {
  const { format, opaqueEntry, transparentEntry, shader } = settings;
  const compiled = typeof shader === 'string' ? { ...settings, shader: resolveShaderModule(device, shader) } : settings;
  return {
    opaque: createGeometryPipeline(device, compiled, { kind: 'opaque', format, entryPoint: opaqueEntry }),
    transparent: createGeometryPipeline(device, compiled, { kind: 'transparent', entryPoint: transparentEntry })
  };
}

function resolveShaderModule(
  device: gpu.SceneGPURenderPipelineDevice,
  shader: GeometryPipelineSettings['shader']
): gpu.SceneGPUShaderModule {
  return typeof shader === 'string' ? device.createShaderModule({ code: shader }) : shader;
}
