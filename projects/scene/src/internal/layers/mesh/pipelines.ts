// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { SRGB_TO_LINEAR_WGSL } from '../../color/transfer.js';
import type { SceneGPURenderPipelineDevice } from '../../gpu/platform.js';
import { ROTATE_BY_QUATERNION_WGSL } from '../../math/quaternion.js';
import { MARKER_WGSL } from '../../records/layouts/wgsl.js';
import { CULLED_TRIANGLES, createColorPipelines, type PipelinePair } from '../../rendering/geometry-pipelines.js';
import {
  DEFAULT_LIGHTING_WGSL,
  INSTANCE_NORMAL_WGSL,
  INSTANCE_POSITION_WGSL,
  SAFE_INSTANCE_SCALE_WGSL
} from '../../rendering/lighting.js';
import { createPickFragment, PICK_OUTPUT_WGSL } from '../../rendering/picking/wgsl.js';
import { createAlphaFragments, OIT_WGSL } from '../../rendering/transparency.js';
import { MESH_VERTEX_LAYOUTS } from '../../rendering/vertex-layouts.js';

export interface MeshPipelines {
  readonly lit: PipelinePair;
  readonly unlit: PipelinePair;
}

/** Creates the mesh pipelines only after a scene first contains a mesh. */
export function createMeshPipelines(device: SceneGPURenderPipelineDevice, format: string): MeshPipelines {
  const settings = {
    module: device.createShaderModule({ code: MESH_SHADER }),
    buffers: MESH_VERTEX_LAYOUTS,
    primitive: CULLED_TRIANGLES
  };
  return {
    lit: createColorPipelines(device, settings, { format }),
    unlit: createColorPipelines(device, settings, {
      format,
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
  return /* wgsl */ `
struct SceneUniforms { viewProjection: mat4x4f, frameNormalTransform: mat4x4f, baseColor: vec4f, ${pick ? 'pickId: u32,' : ''} }
@group(0) @binding(0) var<uniform> scene: SceneUniforms;
${MARKER_WGSL}
${pick ? PICK_OUTPUT_WGSL : DEFAULT_LIGHTING_WGSL + OIT_WGSL}
${SRGB_TO_LINEAR_WGSL}
@group(2) @binding(0) var textureSampler: sampler;
@group(2) @binding(1) var baseTexture: texture_2d<f32>;
struct VertexInput { @location(0) position: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) color: vec4f, @builtin(vertex_index) vertexIndex: u32, @builtin(instance_index) instanceIndex: u32, }
struct VertexOutput { @builtin(position) position: vec4f, @location(0) normal: vec3f, @location(1) color: vec4f, @location(2) uv: vec2f, ${pick ? '@interpolate(flat) @location(3) id: u32,' : ''} }
${ROTATE_BY_QUATERNION_WGSL}
${SAFE_INSTANCE_SCALE_WGSL}
@vertex fn vertexMain(input: VertexInput) -> VertexOutput {
  let marker = nve_load_marker(input.instanceIndex);
  var output: VertexOutput;
  let localPosition = ${INSTANCE_POSITION_WGSL};
  let localNormal = ${INSTANCE_NORMAL_WGSL};
  output.position = scene.viewProjection * vec4f(localPosition, 1.0);
  output.normal = normalize((scene.frameNormalTransform * vec4f(localNormal, 0.0)).xyz);
  output.color = vec4f(srgbToLinear(input.color.rgb) * srgbToLinear(scene.baseColor.rgb) * srgbToLinear(marker.color.rgb), input.color.a * scene.baseColor.a * marker.color.a);
  output.uv = input.uv;
  ${pick ? 'output.id = scene.pickId + input.instanceIndex;' : ''}
  return output;
}
${fragment}
`;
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
