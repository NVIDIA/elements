// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneGPURenderPipelineDevice, SceneSampleCount } from '../../gpu/platform.js';
import {
  CUBE_CORNERS,
  createPrimitiveGeometry,
  type PrimitiveGeometry,
  type PrimitiveKind
} from '../../math/primitive-geometry.js';
import { CULLED_TRIANGLES, createColorPipelines, type PipelinePair } from '../../rendering/geometry-pipelines.js';
import { instanceVertexShader } from '../../rendering/instance-shader.js';
import { createPickFragment } from '../../rendering/picking/wgsl.js';
import { createAlphaFragments } from '../../rendering/transparency.js';
import { MARKER_VERTEX_LAYOUTS, OUTLINE_VERTEX_LAYOUTS } from '../../rendering/vertex-layouts.js';

export interface MarkerPipelines extends MarkerFacePipelines {
  readonly outline: PipelinePair;
  readonly unlit: MarkerFacePipelines;
}

interface MarkerFacePipelines extends PipelinePair {
  readonly compact: PipelinePair;
}

export interface MarkerGeometry extends PrimitiveGeometry {
  readonly outline?: Pick<PrimitiveGeometry, 'indices' | 'vertices'>;
}

export function createMarkerGeometry(kind: PrimitiveKind): MarkerGeometry {
  const geometry = createPrimitiveGeometry(kind);
  return kind === 'cube' ? { ...geometry, outline: CUBE_OUTLINE } : geometry;
}

export function createMarkerPipelines(
  device: SceneGPURenderPipelineDevice,
  format: string,
  sampleCount: SceneSampleCount = 1
): MarkerPipelines {
  const create = (pass: 'color' | 'unlit', geometry: 'marker' | 'compact' = 'marker') =>
    createColorPipelines(device, {
      shader: createMarkerShader({ pass, geometry }),
      format,
      sampleCount,
      buffers: MARKER_VERTEX_LAYOUTS,
      primitive: CULLED_TRIANGLES
    });
  const faces = (pass: 'color' | 'unlit') => ({ ...create(pass), compact: create(pass, 'compact') });
  let unlit: MarkerFacePipelines | undefined;
  return {
    ...faces('color'),
    get unlit() {
      return (unlit ??= faces('unlit'));
    },
    outline: createColorPipelines(device, {
      shader: OUTLINE_SHADER,
      format,
      sampleCount,
      buffers: OUTLINE_VERTEX_LAYOUTS,
      primitive: { topology: 'line-list' },
      depthCompare: 'less-equal'
    })
  };
}

/** Composes direct and compacted marker shaders without rewriting completed WGSL. */
export function createMarkerShader(options: {
  readonly geometry?: 'marker' | 'compact' | 'outline';
  readonly pass: 'color' | 'pick' | 'unlit';
}): string {
  const geometry = options.geometry ?? 'marker';
  const fragment =
    options.pass === 'pick'
      ? PICK_FRAGMENT
      : createMarkerColorFragment(geometry === 'outline' ? 'unlit' : options.pass);
  return instanceVertexShader(geometry, options.pass) + fragment;
}

function createMarkerColorFragment(pass: 'color' | 'unlit'): string {
  const color = pass === 'unlit' ? 'input.color.rgb' : 'input.color.rgb * nve_default_lighting(input.normal)';
  return createAlphaFragments({
    input: 'VertexOutput',
    color: `vec4f(${color} * input.color.a, input.color.a)`,
    alpha: 'input.color.a'
  });
}

const PICK_FRAGMENT = createPickFragment({ input: 'VertexOutput', discard: 'input.color.a <= 0.0' });
const OUTLINE_SHADER = createMarkerShader({ pass: 'unlit', geometry: 'outline' });

const CUBE_OUTLINE_INDICES = new Uint32Array([0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7]);

const CUBE_OUTLINE = { vertices: new Float32Array(CUBE_CORNERS.flat()), indices: CUBE_OUTLINE_INDICES };
