// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneGPURenderPipelineDevice, SceneSampleCount } from '../../gpu/platform.js';
import { CULLED_TRIANGLES, createColorPipelines, type PipelinePair } from '../../rendering/geometry-pipelines.js';
import { instanceVertexShader } from '../../rendering/instance-shader.js';
import { createPickFragment } from '../../rendering/picking/wgsl.js';
import { createAlphaFragments } from '../../rendering/transparency.js';
import { MESH_VERTEX_LAYOUTS } from '../../rendering/vertex-layouts.js';

export interface MeshPipelines {
  readonly lit: PipelinePair;
  readonly unlit: PipelinePair;
}

/** Creates the mesh pipelines only after a scene first contains a mesh. */
export function createMeshPipelines(
  device: SceneGPURenderPipelineDevice,
  format: string,
  sampleCount: SceneSampleCount = 1
): MeshPipelines {
  const settings = {
    shader: device.createShaderModule({ code: MESH_SHADER }),
    format,
    sampleCount,
    buffers: MESH_VERTEX_LAYOUTS,
    primitive: CULLED_TRIANGLES
  };
  return {
    lit: createColorPipelines(device, settings),
    unlit: createColorPipelines(device, {
      ...settings,
      opaqueEntry: 'fragmentUnlit',
      transparentEntry: 'fragmentUnlitOit'
    })
  };
}

/** Composes mesh color and ID/depth shaders from one vertex implementation. */
export function createMeshShader(options: { readonly pass: 'color' | 'pick' }): string {
  const pick = options.pass === 'pick';
  const fragment = pick
    ? createPickFragment({
        input: 'VertexOutput',
        setup: 'let texel = textureSample(baseTexture, textureSampler, input.uv);',
        discard: 'input.color.a * texel.a <= 0.0'
      })
    : createMeshColorFragments('fragmentMain', 'fragmentOit', 'lit') +
      createMeshColorFragments('fragmentUnlit', 'fragmentUnlitOit', 'unlit');
  return instanceVertexShader('mesh', options.pass) + fragment;
}

function createMeshColorFragments(opaque: string, transparent: string, shading: 'lit' | 'unlit'): string {
  const lighting = shading === 'lit' ? ' * nve_default_lighting(input.normal)' : '';
  return createAlphaFragments({
    input: 'VertexOutput',
    entries: { opaque, transparent },
    setup: 'let texel = textureSample(baseTexture, textureSampler, input.uv); let color = input.color * texel;',
    alpha: 'color.a',
    color: `vec4f(color.rgb${lighting} * color.a, color.a)`
  });
}

const MESH_SHADER = createMeshShader({ pass: 'color' });
