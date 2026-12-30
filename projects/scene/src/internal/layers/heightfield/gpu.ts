// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { UNPACK_RGBA8_WGSL } from '../../color/rgba8.js';
import { BUFFER_USAGE, bindComputeBuffers, PendingComputeBatch } from '../../gpu/platform.js';
import type * as gpu from '../../gpu/platform.js';
import { withResourceRollback } from '../../gpu/uploaded-buffer.js';
import { GRID_GRADIENT_WGSL } from '../../math/grid-gradient.js';
import type { HeightfieldMeshData } from '../mesh/render-data.js';
import {
  createGeneratedMeshGeometryResources,
  destroyMeshGeometryResources,
  type MeshGeometryResources
} from '../mesh/resources.js';
import { changedRegion, fullRegion, normalRegion, visitUploadSpans } from './publication.js';
import { createHeightfieldIndices } from './topology.js';
import type { HeightfieldRegion } from './types.js';

const MAX_WORKGROUPS_PER_DIMENSION = 65_535;
const WORKGROUP_SIZE = 64;
const PARAMETER_BYTES = 48;

export interface HeightfieldGPUState {
  readonly kind: 'heightfield';
  readonly bindGroup: gpu.SceneGPUBindGroup;
  readonly colors: gpu.SceneGPUBuffer;
  readonly geometry: MeshGeometryResources;
  readonly heights: gpu.SceneGPUBuffer;
  readonly parameters: gpu.SceneGPUBuffer;
  source: HeightfieldMeshData;
  /** Zero once the compute pass has encoded all pending samples. */
  pending: number;
}

export class HeightfieldGPUCompiler {
  readonly #device: gpu.SceneGPUComputeDevice;
  readonly batch: PendingComputeBatch<HeightfieldGPUState>;

  constructor(device: gpu.SceneGPUComputeDevice) {
    this.#device = device;
    this.batch = new PendingComputeBatch(device, HEIGHTFIELD_COMPUTE_SHADER, {
      workgroupSize: WORKGROUP_SIZE,
      maxWorkgroups: MAX_WORKGROUPS_PER_DIMENSION
    });
  }

  create(
    source: HeightfieldMeshData,
    indices: Uint32Array = createHeightfieldIndices(source.rows, source.columns)
  ): HeightfieldGPUState {
    return withResourceRollback(track => {
      const vertexCount = source.rows * source.columns;
      const geometry = createGeneratedMeshGeometryResources(this.#device, vertexCount, indices);
      track({ destroy: () => destroyMeshGeometryResources(geometry) });
      const heights = track(
        this.#device.createBuffer({
          size: source.heights.byteLength,
          usage: BUFFER_USAGE.COPY_DST | BUFFER_USAGE.STORAGE
        })
      );
      const colors = track(
        this.#device.createBuffer({
          size: source.colors?.byteLength ?? Uint32Array.BYTES_PER_ELEMENT,
          usage: BUFFER_USAGE.COPY_DST | BUFFER_USAGE.STORAGE
        })
      );
      const parameters = track(
        this.#device.createBuffer({ size: PARAMETER_BYTES, usage: BUFFER_USAGE.COPY_DST | BUFFER_USAGE.UNIFORM })
      );
      const buffers = [parameters, heights, colors, geometry.positions, geometry.normals, geometry.colors];
      const state: HeightfieldGPUState = {
        kind: 'heightfield',
        bindGroup: bindComputeBuffers(this.#device, this.batch.pipeline.getBindGroupLayout(0), buffers),
        colors,
        geometry,
        heights,
        parameters,
        pending: vertexCount,
        source
      };
      this.#upload(state, source);
      return state;
    });
  }

  update(state: HeightfieldGPUState, source: HeightfieldMeshData): void {
    if (state.source === source) return;
    this.#upload(state, source);
    state.source = source;
  }

  destroy(state: HeightfieldGPUState): void {
    state.colors.destroy();
    state.heights.destroy();
    state.parameters.destroy();
  }

  #upload(state: HeightfieldGPUState, source: HeightfieldMeshData): void {
    // New resources and unencoded generations need every output vertex initialized.
    const region = state.pending ? fullRegion(source) : changedRegion(state.source, source);
    const queue = this.#device.queue;
    if (region.width === source.columns && region.height === source.rows) {
      queue.writeBuffer(state.heights, 0, source.heights);
      if (source.colors) queue.writeBuffer(state.colors, 0, source.colors);
    } else {
      visitUploadSpans(source.columns, region, (start, end) => {
        queue.writeBuffer(state.heights, start * 4, source.heights.subarray(start, end));
        if (source.colors) queue.writeBuffer(state.colors, start * 4, source.colors.subarray(start * 4, end * 4));
      });
    }
    const work = normalRegion(source, region);
    state.pending = work.width * work.height;
    queue.writeBuffer(state.parameters, 0, createParameters(source, work));
  }
}

export function sameHeightfieldTopology(left: HeightfieldMeshData, right: HeightfieldMeshData): boolean {
  return (
    left.rows === right.rows && left.columns === right.columns && (left.colors === null) === (right.colors === null)
  );
}

export function sameHeightfieldSource(left: HeightfieldMeshData, right: HeightfieldMeshData): boolean {
  return (
    sameHeightfieldTopology(left, right) &&
    left.sampleVersion === right.sampleVersion &&
    left.heights === right.heights &&
    left.colors === right.colors &&
    left.spacing === right.spacing &&
    left.origin[0] === right.origin[0] &&
    left.origin[1] === right.origin[1]
  );
}

function createParameters(source: HeightfieldMeshData, work: HeightfieldRegion): Uint8Array {
  const bytes = new Uint8Array(PARAMETER_BYTES);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, source.columns, true);
  view.setUint32(4, source.rows, true);
  view.setFloat32(8, source.spacing, true);
  view.setUint32(12, source.colors ? 1 : 0, true);
  view.setFloat32(16, source.origin[0], true);
  view.setFloat32(20, source.origin[1], true);
  view.setUint32(24, work.column, true);
  view.setUint32(28, work.row, true);
  view.setUint32(32, work.width, true);
  view.setUint32(36, work.height, true);
  return bytes;
}

export const HEIGHTFIELD_COMPUTE_SHADER = /* wgsl */ `
struct Parameters {
  columns: u32,
  rows: u32,
  spacing: f32,
  hasColors: u32,
  origin: vec2f,
  start: vec2u,
  extent: vec2u,
}
@group(0) @binding(0) var<uniform> parameters: Parameters;
@group(0) @binding(1) var<storage, read> heights: array<f32>;
@group(0) @binding(2) var<storage, read> packedColors: array<u32>;
@group(0) @binding(3) var<storage, read_write> positions: array<u32>;
@group(0) @binding(4) var<storage, read_write> normals: array<u32>;
@group(0) @binding(5) var<storage, read_write> colors: array<u32>;

${GRID_GRADIENT_WGSL}
${UNPACK_RGBA8_WGSL}
fn writeVec3(outputWords: ptr<storage, array<u32>, read_write>, index: u32, value: vec3f) {
  let base = index * 3u;
  (*outputWords)[base] = bitcast<u32>(value.x);
  (*outputWords)[base + 1u] = bitcast<u32>(value.y);
  (*outputWords)[base + 2u] = bitcast<u32>(value.z);
}
@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(
  @builtin(workgroup_id) workgroup: vec3u,
  @builtin(num_workgroups) workgroupCount: vec3u,
  @builtin(local_invocation_index) localIndex: u32,
) {
  let sample = (workgroup.y * workgroupCount.x + workgroup.x) * ${WORKGROUP_SIZE}u + localIndex;
  if (sample >= parameters.extent.x * parameters.extent.y) { return; }
  let row = parameters.start.y + sample / parameters.extent.x;
  let column = parameters.start.x + sample % parameters.extent.x;
  let index = row * parameters.columns + column;
  writeVec3(&positions, index, vec3f(parameters.origin.x + f32(column) * parameters.spacing, parameters.origin.y + f32(row) * parameters.spacing, heights[index]));
  let gradient = nve_grid_gradient(&heights, vec2u(parameters.columns, parameters.rows), parameters.spacing, index);
  writeVec3(&normals, index, normalize(vec3f(-gradient.x, -gradient.y, 1.0)));
  var packed = 0xffffffffu;
  if (parameters.hasColors != 0u) { packed = packedColors[index]; }
  let color = nve_unpack_unorm8x4(packed);
  let base = index * 4u;
  colors[base] = bitcast<u32>(color.x);
  colors[base + 1u] = bitcast<u32>(color.y);
  colors[base + 2u] = bitcast<u32>(color.z);
  colors[base + 3u] = bitcast<u32>(color.w);
}
`;
