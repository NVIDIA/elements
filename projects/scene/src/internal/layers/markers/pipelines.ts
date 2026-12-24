// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { SRGB_TO_LINEAR_WGSL } from '../../color/transfer.js';
import type { SceneGPURenderPipelineDevice, SceneGPURenderPipeline, SceneGPUShaderModule } from '../../gpu/platform.js';
import { createPrimitiveGeometry, type PrimitiveGeometry, type PrimitiveKind } from '../../math/primitive-geometry.js';
import { ROTATE_BY_QUATERNION_WGSL } from '../../math/quaternion.js';
import { MARKER_UNIFORMS_WGSL, MARKER_WGSL } from '../../records/layouts/wgsl.js';
import { DEFAULT_LIGHTING_WGSL } from '../../rendering/lighting.js';
import { PICK_OUTPUT_WGSL } from '../../rendering/picking/wgsl.js';
import { OIT_WGSL, oitTargetStates } from '../../rendering/transparency.js';
import { MARKER_VERTEX_LAYOUTS, OUTLINE_VERTEX_LAYOUTS } from '../../rendering/vertex-layouts.js';

export interface MarkerPipelines extends MarkerFacePipelines {
  readonly outlineOpaque: SceneGPURenderPipeline;
  readonly outlineTransparent: SceneGPURenderPipeline;
  readonly unlit: MarkerFacePipelines;
}

interface MarkerFacePipelines {
  readonly compactOpaque: SceneGPURenderPipeline;
  readonly compactTransparent: SceneGPURenderPipeline;
  readonly opaque: SceneGPURenderPipeline;
  readonly transparent: SceneGPURenderPipeline;
}

type ShaderPass = 'color' | 'pick';

export interface MarkerGeometry extends PrimitiveGeometry {
  readonly outlineIndices?: Uint32Array;
  readonly outlineVertices?: Float32Array;
}

export function createMarkerGeometry(kind: PrimitiveKind): MarkerGeometry {
  const geometry = createPrimitiveGeometry(kind);
  return kind === 'cube'
    ? { ...geometry, outlineIndices: CUBE_OUTLINE_INDICES, outlineVertices: CUBE_CORNERS }
    : geometry;
}

export function createMarkerPipelines(device: SceneGPURenderPipelineDevice, format: string): MarkerPipelines {
  const module = device.createShaderModule({ code: createMarkerShader({ pass: 'color' }) });
  const compactModule = device.createShaderModule({ code: createMarkerShader({ compact: true, pass: 'color' }) });
  const create = (transparent: boolean, shaderModule = module) =>
    device.createRenderPipeline({
      layout: 'auto',
      vertex: {
        module: shaderModule,
        entryPoint: 'vertexMain',
        buffers: MARKER_VERTEX_LAYOUTS
      },
      fragment: {
        module: shaderModule,
        entryPoint: transparent ? 'fragmentOit' : 'fragmentMain',
        targets: transparent ? oitTargetStates() : [{ format }]
      },
      primitive: { topology: 'triangle-list', frontFace: 'ccw', cullMode: 'back' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: !transparent, depthCompare: 'less' }
    });
  const outlineModule = device.createShaderModule({ code: createOutlineShader({ pass: 'color' }) });
  const createOutline = (transparent: boolean) =>
    createMarkerOutlinePipeline({ device, format, module: outlineModule, transparent });
  const opaque = create(false);
  const outlineOpaque = createOutline(false);
  const outlineTransparent = createOutline(true);
  const transparent = create(true);
  let unlit: MarkerFacePipelines | undefined;
  return {
    // Keep default scenes on the original lighting pipelines and cache the optional variants per device.
    get unlit() {
      if (unlit) return unlit;
      const direct = device.createShaderModule({ code: createMarkerShader({ pass: 'unlit' }) });
      const compact = device.createShaderModule({ code: createMarkerShader({ compact: true, pass: 'unlit' }) });
      unlit = {
        opaque: create(false, direct),
        transparent: create(true, direct),
        compactOpaque: create(false, compact),
        compactTransparent: create(true, compact)
      };
      return unlit;
    },
    compactOpaque: create(false, compactModule),
    compactTransparent: create(true, compactModule),
    opaque,
    outlineOpaque,
    outlineTransparent,
    transparent
  };
}

function createMarkerOutlinePipeline(options: {
  readonly device: SceneGPURenderPipelineDevice;
  readonly format: string;
  readonly module: SceneGPUShaderModule;
  readonly transparent: boolean;
}): SceneGPURenderPipeline {
  return options.device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: options.module,
      entryPoint: 'vertexMain',
      buffers: OUTLINE_VERTEX_LAYOUTS
    },
    fragment: {
      module: options.module,
      entryPoint: options.transparent ? 'fragmentOit' : 'fragmentMain',
      targets: options.transparent ? oitTargetStates() : [{ format: options.format }]
    },
    primitive: { topology: 'line-list' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: !options.transparent, depthCompare: 'less-equal' }
  });
}

/** Composes direct and compacted marker shaders without rewriting completed WGSL. */
export function createMarkerShader(options: {
  readonly compact?: boolean;
  readonly pass: ShaderPass | 'unlit';
}): string {
  const compact = options.compact === true;
  const markerIndex = compact ? 'nve_compact_indices[input.instanceIndex]' : 'input.instanceIndex';
  const compactBinding = compact ? '@group(2) @binding(0) var<storage, read> nve_compact_indices: array<u32>;' : '';
  const outputId = options.pass === 'pick' ? '@interpolate(flat) @location(3) id: u32, ' : '';
  const fragment =
    options.pass === 'pick'
      ? '@fragment fn fragmentMain(input: VertexOutput) -> NvePickOutput { if (input.color.a <= 0.0) { discard; } return nve_pick_output(input.id, input.position.z); }'
      : createMarkerColorFragment(options.pass);
  return /* wgsl */ `
${MARKER_UNIFORMS_WGSL}
@group(0) @binding(0) var<uniform> scene: SceneUniforms;
${compactBinding}
${MARKER_WGSL}
${DEFAULT_LIGHTING_WGSL}
${OIT_WGSL}
${SRGB_TO_LINEAR_WGSL}
${options.pass === 'pick' ? PICK_OUTPUT_WGSL : ''}
struct VertexInput { @location(0) position: vec3f, @location(1) normal: vec3f, @builtin(instance_index) instanceIndex: u32, }
struct VertexOutput { @builtin(position) position: vec4f, @location(0) normal: vec3f, @location(1) color: vec4f, ${outputId}}
${ROTATE_BY_QUATERNION_WGSL}
fn safeScale(value: f32) -> f32 { if (abs(value) < 0.000001) { return 0.000001; } return value; }
@vertex fn vertexMain(input: VertexInput) -> VertexOutput {
  let marker = nve_load_marker(${markerIndex});
  let localPosition = rotateByQuaternion(marker.orientation, input.position * marker.scale) + marker.position;
  let localNormal = rotateByQuaternion(marker.orientation, input.normal / vec3f(safeScale(marker.scale.x), safeScale(marker.scale.y), safeScale(marker.scale.z)));
  let worldNormal = normalize((scene.frameNormalTransform * vec4f(localNormal, 0.0)).xyz);
  var output: VertexOutput;
  output.position = scene.viewProjection * vec4f(localPosition, 1.0);
  output.normal = worldNormal;
  output.color = vec4f(srgbToLinear(marker.color.rgb), marker.color.a * scene.opacity);
  ${options.pass === 'pick' ? `output.id = scene.pickId + ${markerIndex};` : ''}
  return output;
}
${fragment}`;
}

function createMarkerColorFragment(pass: 'color' | 'unlit'): string {
  const color = pass === 'unlit' ? 'input.color.rgb' : 'input.color.rgb * nve_default_lighting(input.normal)';
  return /* wgsl */ `
@fragment fn fragmentMain(input: VertexOutput) -> @location(0) vec4f {
  if (!nve_alpha_is_opaque(input.color.a)) { discard; }
  return vec4f(${color} * input.color.a, input.color.a);
}

@fragment fn fragmentOit(input: VertexOutput) -> NveOitOutput {
  if (input.color.a <= 0.0 || nve_alpha_is_opaque(input.color.a)) { discard; }
  return nve_oit(vec4f(${color} * input.color.a, input.color.a), input.position.z);
}
`;
}

/** Composes the marker-outline color and ID/depth passes from shared vertex work. */
export function createOutlineShader(options: { readonly pass: ShaderPass }): string {
  const outputId = options.pass === 'pick' ? '@interpolate(flat) @location(3) id: u32, ' : '';
  const fragment =
    options.pass === 'pick'
      ? '@fragment fn fragmentMain(input: VertexOutput) -> NvePickOutput { if (input.color.a <= 0.0) { discard; } return nve_pick_output(input.id, input.position.z); }'
      : '@fragment fn fragmentMain(input: VertexOutput) -> @location(0) vec4f { if (!nve_alpha_is_opaque(input.color.a)) { discard; } return vec4f(input.color.rgb * input.color.a, input.color.a); } @fragment fn fragmentOit(input: VertexOutput) -> NveOitOutput { if (input.color.a <= 0.0 || nve_alpha_is_opaque(input.color.a)) { discard; } return nve_oit(vec4f(input.color.rgb * input.color.a, input.color.a), input.position.z); }';
  return /* wgsl */ `
${MARKER_UNIFORMS_WGSL}
@group(0) @binding(0) var<uniform> scene: SceneUniforms;
${MARKER_WGSL}
${OIT_WGSL}
${SRGB_TO_LINEAR_WGSL}
${options.pass === 'pick' ? PICK_OUTPUT_WGSL : ''}
struct VertexInput { @location(0) position: vec3f, @builtin(instance_index) instanceIndex: u32, }
struct VertexOutput { @builtin(position) position: vec4f, @location(0) color: vec4f, ${outputId}}
${ROTATE_BY_QUATERNION_WGSL}
@vertex fn vertexMain(input: VertexInput) -> VertexOutput {
  let marker = nve_load_marker(input.instanceIndex);
  let localPosition = rotateByQuaternion(marker.orientation, input.position * marker.scale) + marker.position;
  var output: VertexOutput;
  output.position = scene.viewProjection * vec4f(localPosition, 1.0);
  output.color = vec4f(srgbToLinear(marker.outlineColor.rgb), marker.outlineColor.a * scene.opacity);
  ${options.pass === 'pick' ? 'output.id = scene.pickId + input.instanceIndex;' : ''}
  return output;
}
${fragment}`;
}

const OUTLINE_SHADER = createOutlineShader({ pass: 'color' });

const CUBE_CORNERS = new Float32Array([
  -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5,
  -0.5, 0.5, 0.5
]);

const CUBE_OUTLINE_INDICES = new Uint32Array([0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7]);
