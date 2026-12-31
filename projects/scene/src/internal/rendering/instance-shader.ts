// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { SRGB_TO_LINEAR_WGSL } from '../color/transfer.js';
import { ROTATE_BY_QUATERNION_WGSL } from '../math/quaternion.js';
import { MARKER_UNIFORMS_WGSL, MARKER_WGSL } from '../records/layouts/wgsl.js';
import { DEFAULT_LIGHTING_WGSL } from './lighting.js';
import { PICK_OUTPUT_WGSL } from './picking/wgsl.js';
import { OIT_WGSL } from './transparency.js';

type InstanceGeometry = 'mesh' | 'marker' | 'compact' | 'outline';

const TEXTURE_BINDINGS = `
@group(2) @binding(0) var textureSampler: sampler;
@group(2) @binding(1) var baseTexture: texture_2d<f32>;`;
const COMPACT_BINDING = '@group(2) @binding(0) var<storage, read> nve_compact_indices: array<u32>;';
const TRANSFORM_NORMAL = `
  let localNormal = rotateByQuaternion(marker.orientation, input.normal / vec3f(safeScale(marker.scale.x), safeScale(marker.scale.y), safeScale(marker.scale.z)));
  output.normal = normalize((scene.frameNormalTransform * vec4f(localNormal, 0.0)).xyz);`;

function vertexColor(geometry: InstanceGeometry) {
  if (geometry === 'mesh')
    return `vec4f(srgbToLinear(input.color.rgb) * srgbToLinear(scene.baseColor.rgb) * srgbToLinear(marker.color.rgb), input.color.a * scene.baseColor.a * marker.color.a)`;
  const color = geometry === 'outline' ? 'marker.outlineColor' : 'marker.color';
  return `vec4f(srgbToLinear(${color}.rgb), ${color}.a * scene.opacity)`;
}

function sceneBindings(geometry: InstanceGeometry, pick: boolean) {
  if (geometry !== 'mesh') return MARKER_UNIFORMS_WGSL + (geometry === 'compact' ? COMPACT_BINDING : '');
  return `struct SceneUniforms { viewProjection: mat4x4f, frameNormalTransform: mat4x4f, baseColor: vec4f, ${pick ? 'pickId: u32,' : ''} }
${TEXTURE_BINDINGS}`;
}

function vertexIO(geometry: InstanceGeometry, pick: boolean) {
  const mesh = geometry === 'mesh';
  const outline = geometry === 'outline';
  return `struct VertexInput {
  @location(0) position: vec3f, ${outline ? '' : '@location(1) normal: vec3f,'}
  ${mesh ? '@location(2) uv: vec2f, @location(3) color: vec4f,' : ''}
  @builtin(instance_index) instanceIndex: u32,
}
struct VertexOutput {
  @builtin(position) position: vec4f,
  ${outline ? '@location(0) color: vec4f,' : '@location(0) normal: vec3f, @location(1) color: vec4f,'}
  ${mesh ? '@location(2) uv: vec2f,' : ''}
  ${pick ? '@interpolate(flat) @location(3) id: u32,' : ''}
}`;
}

/** Projects the same packed instance and source index for color, transparency, and picking. */
export function instanceVertexShader(geometry: InstanceGeometry, pass: 'color' | 'pick' | 'unlit') {
  const mesh = geometry === 'mesh';
  const outline = geometry === 'outline';
  const pick = pass === 'pick';
  const markerIndex = geometry === 'compact' ? 'nve_compact_indices[input.instanceIndex]' : 'input.instanceIndex';
  return /* wgsl */ `
${sceneBindings(geometry, pick)}
@group(0) @binding(0) var<uniform> scene: SceneUniforms;
${MARKER_WGSL}
${pick ? PICK_OUTPUT_WGSL : OIT_WGSL}
${pass === 'color' ? DEFAULT_LIGHTING_WGSL : ''}
${SRGB_TO_LINEAR_WGSL}
${ROTATE_BY_QUATERNION_WGSL}
fn safeScale(value: f32) -> f32 { if (abs(value) < 0.000001) { return 0.000001; } return value; }
${vertexIO(geometry, pick)}
@vertex fn vertexMain(input: VertexInput) -> VertexOutput {
  let marker = nve_load_marker(${markerIndex});
  let localPosition = rotateByQuaternion(marker.orientation, input.position * marker.scale) + marker.position;
  var output: VertexOutput;
  output.position = scene.viewProjection * vec4f(localPosition, 1.0);
  ${outline ? '' : TRANSFORM_NORMAL}
  output.color = ${vertexColor(geometry)};
  ${mesh ? 'output.uv = input.uv;' : ''}
  ${pick ? `output.id = scene.pickId + ${markerIndex};` : ''}
  return output;
}
`;
}
