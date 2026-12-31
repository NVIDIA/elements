// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { OPAQUE_ALPHA_TOLERANCE } from '../color/alpha.js';
import type * as gpu from '../gpu/platform.js';

export const OIT_ACCUMULATION_FORMAT = 'rgba16float';
export const OIT_REVEALAGE_FORMAT = 'r8unorm';

export const OIT_WGSL = /* wgsl */ `
// Perspective interpolation can move a constant opaque alpha a few float32 ULPs below one.
// Use the same tolerance in both passes so those fragments neither disappear nor draw twice.
fn nve_alpha_is_opaque(alpha: f32) -> bool {
  return alpha >= 1.0 - ${OPAQUE_ALPHA_TOLERANCE};
}
struct NveOitOutput {
  @location(0) accumulation: vec4f,
  @location(1) revealage: f32,
}
fn nve_oit(premultiplied: vec4f, depth: f32) -> NveOitOutput {
  let alpha = clamp(premultiplied.a, 0.0, 1.0);
  let alphaWeight = min(1.0, alpha) * 8.0 + 0.01;
  let depthWeight = 1.0 - clamp(depth, 0.0, 1.0) * 0.95;
  let weight = clamp(pow(alphaWeight, 3.0) * 1e8 * pow(depthWeight, 3.0), 1e-2, 3e2);
  return NveOitOutput(vec4f(premultiplied.rgb * weight, alpha * weight), alpha);
}
`;

/** Builds complementary opaque and weighted-transparent entry points from the same fragment color. */
export function createAlphaFragments({
  input = 'Output',
  setup = '',
  color = 'value',
  alpha = `${color}.a`,
  entries = { opaque: 'fragmentMain', transparent: 'fragmentOit' }
}: {
  readonly input?: 'Output' | 'VertexOutput';
  readonly setup?: string;
  readonly color?: string;
  readonly alpha?: string;
  readonly entries?: { readonly opaque: string; readonly transparent: string };
}): string {
  return /* wgsl */ `
@fragment fn ${entries.opaque}(input: ${input}) -> @location(0) vec4f {
  ${setup}
  if (!nve_alpha_is_opaque(${alpha})) { discard; }
  return ${color};
}
@fragment fn ${entries.transparent}(input: ${input}) -> NveOitOutput {
  ${setup}
  if (${alpha} <= 0.0 || nve_alpha_is_opaque(${alpha})) { discard; }
  return nve_oit(${color}, input.position.z);
}
`;
}

export function oitTargetStates(): readonly gpu.SceneGPUColorTargetState[] {
  return [
    blendedTarget(OIT_ACCUMULATION_FORMAT, 'one', 'one'),
    blendedTarget(OIT_REVEALAGE_FORMAT, 'zero', 'one-minus-src')
  ];
}

function blendedTarget(
  format: string,
  srcFactor: GPUBlendFactor,
  dstFactor: GPUBlendFactor
): gpu.SceneGPUColorTargetState {
  const color: GPUBlendComponent = { srcFactor, dstFactor, operation: 'add' };
  return { format, blend: { color, alpha: { ...color } } };
}

/** Blends over the canvas at 1× or resolves the complete linear color at 4×. */
export function createCompositePipeline(
  device: gpu.SceneGPURenderPipelineDevice,
  format: string,
  mode: 'blend' | 'resolve' | 'resolve-oit'
): gpu.SceneGPURenderPipeline {
  const blend = mode === 'blend';
  const module = device.createShaderModule({ code: blend ? COMPOSITE_SHADER : RESOLVE_SHADER });
  return device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertexMain' },
    fragment: {
      module,
      entryPoint: mode === 'resolve-oit' ? 'resolveTransparent' : 'fragmentMain',
      targets: [blend ? blendedTarget(format, 'one', 'one-minus-src-alpha') : { format }]
    },
    primitive: { topology: 'triangle-list' },
    depthStencil: blend ? { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' } : undefined
  });
}

const COMPOSITE_COMMON = /* wgsl */ `
@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let position = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(position[index], 0.0, 1.0);
}

fn transparentColor(weighted: vec4f, opacity: f32) -> vec4f {
  var accumulation = weighted;
  if (any(accumulation != accumulation)) {
    accumulation = vec4f(0.0);
  }
  accumulation = min(accumulation, vec4f(65504.0));
  let average = accumulation.rgb / max(accumulation.a, 1e-5);
  return vec4f(average * opacity, opacity);
}
`;

const COMPOSITE_SHADER = /* wgsl */ `
${COMPOSITE_COMMON}
@group(0) @binding(0) var accumulationTexture: texture_2d<f32>;
@group(0) @binding(1) var revealageTexture: texture_2d<f32>;

@fragment fn fragmentMain(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(position.xy);
  let opacity = 1.0 - textureLoad(revealageTexture, pixel, 0).r;
  if (opacity <= 0.0) { discard; }
  return transparentColor(textureLoad(accumulationTexture, pixel, 0), opacity);
}
`;

// Composite each covered sample before averaging. The canvas sRGB view encodes the result once.
const RESOLVE_SHADER = /* wgsl */ `
${COMPOSITE_COMMON}
@group(0) @binding(0) var opaqueTexture: texture_multisampled_2d<f32>;
@group(0) @binding(1) var accumulationTexture: texture_multisampled_2d<f32>;
@group(0) @binding(2) var revealageTexture: texture_multisampled_2d<f32>;

@fragment fn fragmentMain(@builtin(position) position: vec4f) -> @location(0) vec4f {
  var sum = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    sum += textureLoad(opaqueTexture, vec2i(position.xy), i);
  }
  return sum * 0.25;
}

@fragment fn resolveTransparent(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(position.xy);
  var sum = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let revealage = textureLoad(revealageTexture, pixel, i).r;
    let foreground = transparentColor(textureLoad(accumulationTexture, pixel, i), 1.0 - revealage);
    sum += foreground + textureLoad(opaqueTexture, pixel, i) * revealage;
  }
  return sum * 0.25;
}
`;
