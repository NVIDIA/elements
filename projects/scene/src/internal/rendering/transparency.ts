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
    {
      format: OIT_ACCUMULATION_FORMAT,
      blend: {
        color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }
      }
    },
    {
      format: OIT_REVEALAGE_FORMAT,
      blend: {
        color: { srcFactor: 'zero', dstFactor: 'one-minus-src', operation: 'add' },
        alpha: { srcFactor: 'zero', dstFactor: 'one-minus-src', operation: 'add' }
      }
    }
  ];
}

/** Creates the full-screen pass that composites weighted transparent fragments over the opaque canvas. */
export function createOitCompositePipeline(
  device: gpu.SceneGPURenderPipelineDevice,
  format: string
): gpu.SceneGPURenderPipeline {
  const module = device.createShaderModule({ code: COMPOSITE_SHADER });
  return device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertexMain' },
    fragment: {
      module,
      entryPoint: 'fragmentMain',
      targets: [
        {
          format,
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
          }
        }
      ]
    },
    primitive: { topology: 'triangle-list' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' }
  });
}

const COMPOSITE_SHADER = /* wgsl */ `
@group(0) @binding(0) var accumulationTexture: texture_2d<f32>;
@group(0) @binding(1) var revealageTexture: texture_2d<f32>;

@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let position = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(position[index], 0.0, 1.0);
}

@fragment fn fragmentMain(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(position.xy);
  var accumulation = textureLoad(accumulationTexture, pixel, 0);
  let revealage = clamp(textureLoad(revealageTexture, pixel, 0).r, 0.0, 1.0);
  let opacity = 1.0 - revealage;
  if (opacity <= 0.0) { discard; }
  if (any(accumulation != accumulation)) {
    accumulation = vec4f(0.0);
  }
  accumulation = min(accumulation, vec4f(65504.0));
  let average = accumulation.rgb / max(accumulation.a, 1e-5);
  return vec4f(average * opacity, opacity);
}
`;
