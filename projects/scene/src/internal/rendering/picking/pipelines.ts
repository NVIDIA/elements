// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneGPURenderPipeline, SceneGPURenderPipelineDevice } from '../../gpu/platform.js';
import { createMarkerShader, createOutlineShader } from '../../layers/markers/pipelines.js';
import { createMeshShader } from '../../layers/mesh/pipelines.js';
import { createGeometryPipeline, CULLED_TRIANGLES, TRIANGLE_PRIMITIVE } from '../geometry-pipelines.js';
import {
  LINE_PICK_SHADER,
  createPointPipelines,
  createTriangleShader,
  type PointPipelines
} from '../stream-pipelines.js';
import { MARKER_VERTEX_LAYOUTS, MESH_VERTEX_LAYOUTS, OUTLINE_VERTEX_LAYOUTS } from '../vertex-layouts.js';

export type PickPipelines = Readonly<
  Record<'line' | 'marker' | 'mesh' | 'outline' | 'triangle', SceneGPURenderPipeline>
> & {
  readonly point: PointPipelines<SceneGPURenderPipeline>;
};

/** Creates lazy ID/depth pipelines that match the color pass topology and culling rules. */
export function createPickPipelines(device: SceneGPURenderPipelineDevice): PickPipelines {
  const create = (code: string, settings?: Omit<Parameters<typeof createGeometryPipeline>[1], 'module'>) =>
    createGeometryPipeline(device, { module: device.createShaderModule({ code }), ...settings }, { kind: 'pick' });
  return {
    line: create(LINE_PICK_SHADER),
    marker: create(createMarkerShader({ pass: 'pick' }), {
      buffers: MARKER_VERTEX_LAYOUTS,
      primitive: CULLED_TRIANGLES
    }),
    mesh: create(createMeshShader({ pass: 'pick' }), { buffers: MESH_VERTEX_LAYOUTS, primitive: CULLED_TRIANGLES }),
    outline: create(createOutlineShader({ pass: 'pick' }), {
      buffers: OUTLINE_VERTEX_LAYOUTS,
      depthCompare: 'less-equal',
      primitive: { ...TRIANGLE_PRIMITIVE, topology: 'line-list' }
    }),
    point: createPointPipelines('pick', create),
    triangle: create(createTriangleShader({ pass: 'pick' }))
  };
}
