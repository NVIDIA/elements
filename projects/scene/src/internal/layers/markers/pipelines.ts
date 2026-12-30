// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { SRGB_TO_LINEAR_WGSL } from '../../color/transfer.js';
import type { SceneGPURenderPipelineDevice } from '../../gpu/platform.js';
import { createPrimitiveGeometry, type PrimitiveGeometry, type PrimitiveKind } from '../../math/primitive-geometry.js';
import { ROTATE_BY_QUATERNION_WGSL } from '../../math/quaternion.js';
import { MARKER_UNIFORMS_WGSL, MARKER_WGSL } from '../../records/layouts/wgsl.js';
import { CULLED_TRIANGLES, createColorPipelines, type PipelinePair } from '../../rendering/geometry-pipelines.js';
import {
  DEFAULT_LIGHTING_WGSL,
  INSTANCE_NORMAL_WGSL,
  INSTANCE_POSITION_WGSL,
  SAFE_INSTANCE_SCALE_WGSL
} from '../../rendering/lighting.js';
import { createPickFragment, PICK_OUTPUT_WGSL } from '../../rendering/picking/wgsl.js';
import { createAlphaFragments, OIT_WGSL } from '../../rendering/transparency.js';
import { MARKER_VERTEX_LAYOUTS, OUTLINE_VERTEX_LAYOUTS } from '../../rendering/vertex-layouts.js';

export interface MarkerPipelines extends MarkerFacePipelines {
  readonly outline: PipelinePair;
  readonly unlit: MarkerFacePipelines;
}

interface MarkerFacePipelines extends PipelinePair {
  readonly compact: PipelinePair;
}

type ShaderPass = 'color' | 'pick';

export interface MarkerGeometry extends PrimitiveGeometry {
  readonly outline?: Pick<PrimitiveGeometry, 'indices' | 'vertices'>;
}

export function createMarkerGeometry(kind: PrimitiveKind): MarkerGeometry {
  const geometry = createPrimitiveGeometry(kind);
  return kind === 'cube' ? { ...geometry, outline: CUBE_OUTLINE } : geometry;
}

export function createMarkerPipelines(device: SceneGPURenderPipelineDevice, format: string): MarkerPipelines {
  const create = (pass: 'color' | 'unlit', compact = false) =>
    createColorPipelines(
      device,
      {
        module: device.createShaderModule({ code: createMarkerShader({ pass, compact }) }),
        buffers: MARKER_VERTEX_LAYOUTS,
        primitive: CULLED_TRIANGLES
      },
      { format }
    );
  const faces = (pass: 'color' | 'unlit') => ({ ...create(pass), compact: create(pass, true) });
  let unlit: MarkerFacePipelines | undefined;
  return {
    ...faces('color'),
    get unlit() {
      return (unlit ??= faces('unlit'));
    },
    outline: createColorPipelines(
      device,
      {
        module: device.createShaderModule({ code: OUTLINE_SHADER }),
        buffers: OUTLINE_VERTEX_LAYOUTS,
        primitive: { topology: 'line-list' },
        depthCompare: 'less-equal'
      },
      { format }
    )
  };
}

/** Composes direct and compacted marker shaders without rewriting completed WGSL. */
export function createMarkerShader(options: {
  readonly compact?: boolean;
  readonly pass: ShaderPass | 'unlit';
}): string {
  return composeMarkerShader(options, 'faces');
}

function composeMarkerShader(
  options: { readonly compact?: boolean; readonly pass: ShaderPass | 'unlit' },
  geometry: 'faces' | 'outline'
): string {
  const pick = options.pass === 'pick';
  const outline = geometry === 'outline';
  const vertex = markerVertexFields(outline);
  const compact = options.compact === true;
  const markerIndex = compact ? 'nve_compact_indices[input.instanceIndex]' : 'input.instanceIndex';
  const compactBinding = compact ? '@group(2) @binding(0) var<storage, read> nve_compact_indices: array<u32>;' : '';
  const fragment = pick ? PICK_FRAGMENT : createMarkerColorFragment(outline ? 'unlit' : options.pass);
  return /* wgsl */ `
${MARKER_UNIFORMS_WGSL}
@group(0) @binding(0) var<uniform> scene: SceneUniforms;
${compactBinding}
${MARKER_WGSL}
${vertex.lighting}
${pick ? PICK_OUTPUT_WGSL : OIT_WGSL}
${SRGB_TO_LINEAR_WGSL}
struct VertexInput { @location(0) position: vec3f, ${vertex.input}@builtin(instance_index) instanceIndex: u32, }
struct VertexOutput { @builtin(position) position: vec4f, ${vertex.output}, ${pick ? PICK_ID_FIELD : ''}}
${ROTATE_BY_QUATERNION_WGSL}

@vertex fn vertexMain(input: VertexInput) -> VertexOutput {
  let marker = nve_load_marker(${markerIndex});
  let localPosition = ${INSTANCE_POSITION_WGSL};
  var output: VertexOutput;
  output.position = scene.viewProjection * vec4f(localPosition, 1.0);
  ${vertex.normal}
  output.color = vec4f(srgbToLinear(${vertex.color}.rgb), ${vertex.color}.a * scene.opacity);
  ${pick ? `output.id = scene.pickId + ${markerIndex};` : ''}
  return output;
}
${fragment}`;
}

const MARKER_NORMAL_WGSL = /* wgsl */ `
  let localNormal = ${INSTANCE_NORMAL_WGSL};
  output.normal = normalize((scene.frameNormalTransform * vec4f(localNormal, 0.0)).xyz);
`;

function markerVertexFields(outline: boolean) {
  return outline
    ? {
        input: '',
        output: '@location(0) color: vec4f',
        color: 'marker.outlineColor',
        lighting: '',
        normal: ''
      }
    : {
        input: '@location(1) normal: vec3f, ',
        output: '@location(0) normal: vec3f, @location(1) color: vec4f',
        color: 'marker.color',
        lighting: DEFAULT_LIGHTING_WGSL + SAFE_INSTANCE_SCALE_WGSL,
        normal: MARKER_NORMAL_WGSL
      };
}

function createMarkerColorFragment(pass: 'color' | 'unlit'): string {
  const color = pass === 'unlit' ? 'input.color.rgb' : 'input.color.rgb * nve_default_lighting(input.normal)';
  return createAlphaFragments({
    input: 'VertexOutput',
    color: `vec4f(${color} * input.color.a, input.color.a)`,
    alpha: 'input.color.a'
  });
}

/** Composes the marker-outline color and ID/depth passes from shared vertex work. */
export function createOutlineShader({ pass }: { readonly pass: ShaderPass }): string {
  return composeMarkerShader({ pass }, 'outline');
}

const PICK_ID_FIELD = '@interpolate(flat) @location(3) id: u32, ';
const PICK_FRAGMENT = createPickFragment({ input: 'VertexOutput', discard: 'input.color.a <= 0.0' });
const OUTLINE_SHADER = createOutlineShader({ pass: 'color' });

const CUBE_CORNERS = new Float32Array([
  -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5,
  -0.5, 0.5, 0.5
]);

const CUBE_OUTLINE_INDICES = new Uint32Array([0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7]);

const CUBE_OUTLINE = { vertices: CUBE_CORNERS, indices: CUBE_OUTLINE_INDICES };
