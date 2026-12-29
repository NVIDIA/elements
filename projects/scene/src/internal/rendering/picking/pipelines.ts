// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneGPURenderPipelineDevice, SceneGPUVertexBufferLayout } from '../../gpu/platform.js';
import { createMarkerShader, createOutlineShader } from '../../layers/markers/pipelines.js';
import { createMeshShader } from '../../layers/mesh/pipelines.js';
import {
  createGeometryPipeline,
  CULLED_TRIANGLES,
  type PipelinePair,
  TRIANGLE_PRIMITIVE
} from '../geometry-pipelines.js';
import { LINE_PICK_SHADER, createPointShader, createTriangleShader } from '../stream-pipelines.js';
import {
  MARKER_VERTEX_LAYOUTS,
  MESH_VERTEX_LAYOUTS,
  OUTLINE_VERTEX_LAYOUTS,
  POINT_SIZE_LAYOUTS
} from '../vertex-layouts.js';

export interface PickPipelines {
  readonly line: PickPipelinePair;
  readonly marker: PickPipelinePair;
  readonly mesh: PickPipelinePair;
  readonly outline: PickPipelinePair;
  readonly point: PickPipelinePair;
  readonly styledPoint: PickPipelinePair;
  readonly sizedPoint: PickPipelinePair;
  readonly triangle: PickPipelinePair;
}

export type PickPipelinePair = PipelinePair;

interface PickPipelineOptions {
  readonly buffers?: readonly SceneGPUVertexBufferLayout[];
  readonly code: string;
  readonly cullMode?: 'back' | 'none';
  readonly depthCompare?: 'less' | 'less-equal';
  readonly topology?: 'line-list' | 'triangle-list';
}

/** Creates lazy ID/depth pipelines that match the color pass topology and culling rules. */
export function createPickPipelines(device: SceneGPURenderPipelineDevice): PickPipelines {
  let styledPoint: PickPipelinePair | undefined;
  let sizedPoint: PickPipelinePair | undefined;
  return {
    line: createPair(device, { code: LINE_PICK_SHADER }),
    marker: createPair(device, {
      buffers: MARKER_VERTEX_LAYOUTS,
      code: createMarkerShader({ pass: 'pick' }),
      cullMode: 'back'
    }),
    mesh: createPair(device, {
      buffers: MESH_VERTEX_LAYOUTS,
      code: createMeshShader({ pass: 'pick' }),
      cullMode: 'back'
    }),
    outline: createPair(device, {
      buffers: OUTLINE_VERTEX_LAYOUTS,
      code: createOutlineShader({ pass: 'pick' }),
      depthCompare: 'less-equal',
      topology: 'line-list'
    }),
    point: createPair(device, { code: createPointShader({ pass: 'pick' }) }),
    get styledPoint() {
      return (styledPoint ??= createPair(device, {
        code: createPointShader({ pass: 'pick', variant: 'styledPoint' })
      }));
    },
    get sizedPoint() {
      return (sizedPoint ??= createPair(device, {
        code: createPointShader({ pass: 'pick', variant: 'sizedPoint' }),
        buffers: POINT_SIZE_LAYOUTS
      }));
    },
    triangle: createPair(device, { code: createTriangleShader({ pass: 'pick' }) })
  };
}

function createPair(device: SceneGPURenderPipelineDevice, options: PickPipelineOptions): PickPipelinePair {
  const { buffers, code, cullMode, depthCompare, topology } = options;
  const triangles = cullMode === 'back' ? CULLED_TRIANGLES : TRIANGLE_PRIMITIVE;
  const pipeline = createGeometryPipeline(
    device,
    {
      module: device.createShaderModule({ code }),
      buffers,
      depthCompare,
      primitive: topology ? { ...triangles, topology } : triangles
    },
    { kind: 'pick' }
  );
  return { opaque: pipeline, transparent: pipeline };
}
