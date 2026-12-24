// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { SRGB_TO_LINEAR_WGSL } from '../../color/transfer.js';
import type { SceneGPURenderPipelineDevice, SceneGPURenderPipeline } from '../../gpu/platform.js';
import { ROTATE_BY_QUATERNION_WGSL } from '../../math/quaternion.js';
import { MARKER_WGSL } from '../../records/layouts/wgsl.js';
import { DEFAULT_LIGHTING_WGSL, type SceneShading } from '../../rendering/lighting.js';
import { PICK_OUTPUT_WGSL } from '../../rendering/picking/wgsl.js';
import { OIT_WGSL, oitTargetStates } from '../../rendering/transparency.js';
import { MESH_VERTEX_LAYOUTS } from '../../rendering/vertex-layouts.js';

export interface MeshPipelines {
  readonly lit: MeshPipelinePair;
  readonly unlit: MeshPipelinePair;
}

interface MeshPipelinePair {
  readonly opaque: SceneGPURenderPipeline;
  readonly transparent: SceneGPURenderPipeline;
}

/** Creates the mesh pipelines only after a scene first contains a mesh. */
export function createMeshPipelines(device: SceneGPURenderPipelineDevice, format: string): MeshPipelines {
  const module = device.createShaderModule({ code: MESH_SHADER });
  const create = (transparent: boolean, shading: SceneShading) =>
    device.createRenderPipeline({
      layout: 'auto',
      vertex: {
        module,
        entryPoint: 'vertexMain',
        buffers: MESH_VERTEX_LAYOUTS
      },
      fragment: {
        module,
        entryPoint:
          shading === 'unlit'
            ? transparent
              ? 'fragmentUnlitOit'
              : 'fragmentUnlit'
            : transparent
              ? 'fragmentOit'
              : 'fragmentMain',
        targets: transparent ? oitTargetStates() : [{ format }]
      },
      primitive: { topology: 'triangle-list', frontFace: 'ccw', cullMode: 'back' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: !transparent, depthCompare: 'less' }
    });
  return {
    lit: { opaque: create(false, 'lit'), transparent: create(true, 'lit') },
    unlit: { opaque: create(false, 'unlit'), transparent: create(true, 'unlit') }
  };
}

/** Composes mesh color and ID/depth shaders from one vertex implementation. */
export function createMeshShader(options: { readonly pass: 'color' | 'pick' }): string {
  const pick = options.pass === 'pick';
  const fragment = pick
    ? '@fragment fn fragmentMain(input: VertexOutput) -> NvePickOutput { let texel = textureSample(baseTexture, textureSampler, input.uv); if (input.color.a * texel.a <= 0.0) { discard; } return nve_pick_output(input.id, input.position.z); }'
    : '@fragment fn fragmentMain(input: VertexOutput) -> @location(0) vec4f { let texel = textureSample(baseTexture, textureSampler, input.uv); let color = vec4f(input.color.rgb * texel.rgb, input.color.a * texel.a); if (!nve_alpha_is_opaque(color.a)) { discard; } let lighting = nve_default_lighting(input.normal); return vec4f(color.rgb * lighting * color.a, color.a); } @fragment fn fragmentOit(input: VertexOutput) -> NveOitOutput { let texel = textureSample(baseTexture, textureSampler, input.uv); let color = vec4f(input.color.rgb * texel.rgb, input.color.a * texel.a); if (color.a <= 0.0 || nve_alpha_is_opaque(color.a)) { discard; } let lighting = nve_default_lighting(input.normal); return nve_oit(vec4f(color.rgb * lighting * color.a, color.a), input.position.z); } @fragment fn fragmentUnlit(input: VertexOutput) -> @location(0) vec4f { let texel = textureSample(baseTexture, textureSampler, input.uv); let color = vec4f(input.color.rgb * texel.rgb, input.color.a * texel.a); if (!nve_alpha_is_opaque(color.a)) { discard; } return vec4f(color.rgb * color.a, color.a); } @fragment fn fragmentUnlitOit(input: VertexOutput) -> NveOitOutput { let texel = textureSample(baseTexture, textureSampler, input.uv); let color = vec4f(input.color.rgb * texel.rgb, input.color.a * texel.a); if (color.a <= 0.0 || nve_alpha_is_opaque(color.a)) { discard; } return nve_oit(vec4f(color.rgb * color.a, color.a), input.position.z); }';
  return /* wgsl */ `
struct SceneUniforms { viewProjection: mat4x4f, frameNormalTransform: mat4x4f, baseColor: vec4f, ${pick ? 'pickId: u32,' : ''} }
@group(0) @binding(0) var<uniform> scene: SceneUniforms;
${MARKER_WGSL}
${DEFAULT_LIGHTING_WGSL}
${OIT_WGSL}
${SRGB_TO_LINEAR_WGSL}
${pick ? PICK_OUTPUT_WGSL : ''}
@group(2) @binding(0) var textureSampler: sampler;
@group(2) @binding(1) var baseTexture: texture_2d<f32>;
struct VertexInput { @location(0) position: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) color: vec4f, @builtin(vertex_index) vertexIndex: u32, @builtin(instance_index) instanceIndex: u32, }
struct VertexOutput { @builtin(position) position: vec4f, @location(0) normal: vec3f, @location(1) color: vec4f, @location(2) uv: vec2f, ${pick ? '@interpolate(flat) @location(3) id: u32,' : ''} }
${ROTATE_BY_QUATERNION_WGSL}
fn safeScale(value: f32) -> f32 { if (abs(value) < 0.000001) { return 0.000001; } return value; }
@vertex fn vertexMain(input: VertexInput) -> VertexOutput {
  let marker = nve_load_marker(input.instanceIndex);
  var output: VertexOutput;
  let localPosition = rotateByQuaternion(marker.orientation, input.position * marker.scale) + marker.position;
  let localNormal = rotateByQuaternion(marker.orientation, input.normal / vec3f(safeScale(marker.scale.x), safeScale(marker.scale.y), safeScale(marker.scale.z)));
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

const MESH_SHADER = createMeshShader({ pass: 'color' });
