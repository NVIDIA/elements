// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { UNPACK_RGBA8_WGSL } from '../../color/rgba8.js';
import {
  type SceneGPUBindGroup,
  type SceneGPUBuffer,
  type SceneGPUCommandEncoder,
  type SceneGPUComputeDevice,
  type SceneGPUComputePass,
  type SceneGPUComputePipeline
} from '../../gpu/platform.js';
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

const BUFFER_COPY_DST = 0x08;
const BUFFER_UNIFORM = 0x40;
const BUFFER_STORAGE = 0x80;
const MAX_WORKGROUPS_PER_DIMENSION = 65_535;
const WORKGROUP_SIZE = 64;
const PARAMETER_BYTES = 48;

export interface HeightfieldGPUState {
  readonly bindGroup: SceneGPUBindGroup;
  readonly colors: SceneGPUBuffer;
  readonly geometry: MeshGeometryResources;
  readonly heights: SceneGPUBuffer;
  readonly parameters: SceneGPUBuffer;
  source: HeightfieldMeshData;
  /** Zero once the compute pass has encoded all pending samples. */
  pendingSamples: number;
}

export class HeightfieldGPUCompiler {
  readonly #device: SceneGPUComputeDevice;
  readonly #pipeline: SceneGPUComputePipeline;

  constructor(device: SceneGPUComputeDevice) {
    this.#device = device;
    this.#pipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: HEIGHTFIELD_COMPUTE_SHADER }), entryPoint: 'main' }
    });
  }

  create(
    source: HeightfieldMeshData,
    indices: Uint32Array = createHeightfieldIndices(source.rows, source.columns)
  ): HeightfieldGPUState {
    const vertexCount = source.rows * source.columns;
    let geometry: MeshGeometryResources | undefined;
    let heights: SceneGPUBuffer | undefined;
    let colors: SceneGPUBuffer | undefined;
    let parameters: SceneGPUBuffer | undefined;
    try {
      ({ colors, geometry, heights, parameters } = this.#createResources(source, vertexCount, indices));
      const state = {
        bindGroup: this.#createBindGroup({ colors, geometry, heights, parameters }),
        colors,
        geometry,
        heights,
        parameters,
        pendingSamples: vertexCount,
        source
      };
      this.#upload(state, source);
      return state;
    } catch (error) {
      geometry && destroyMeshGeometryResources(geometry);
      heights?.destroy();
      colors?.destroy();
      parameters?.destroy();
      throw error;
    }
  }

  #createResources(
    source: HeightfieldMeshData,
    vertexCount: number,
    indices: Uint32Array
  ): {
    readonly colors: SceneGPUBuffer;
    readonly geometry: MeshGeometryResources;
    readonly heights: SceneGPUBuffer;
    readonly parameters: SceneGPUBuffer;
  } {
    let geometry: MeshGeometryResources | undefined;
    let heights: SceneGPUBuffer | undefined;
    let colors: SceneGPUBuffer | undefined;
    let parameters: SceneGPUBuffer | undefined;
    try {
      geometry = createGeneratedMeshGeometryResources(this.#device, vertexCount, indices);
      heights = this.#device.createBuffer({ size: source.heights.byteLength, usage: BUFFER_COPY_DST | BUFFER_STORAGE });
      colors = this.#device.createBuffer({
        size: source.colors?.byteLength ?? Uint32Array.BYTES_PER_ELEMENT,
        usage: BUFFER_COPY_DST | BUFFER_STORAGE
      });
      parameters = this.#device.createBuffer({ size: PARAMETER_BYTES, usage: BUFFER_COPY_DST | BUFFER_UNIFORM });
      return { colors, geometry, heights, parameters };
    } catch (error) {
      geometry && destroyMeshGeometryResources(geometry);
      heights?.destroy();
      colors?.destroy();
      parameters?.destroy();
      throw error;
    }
  }

  #createBindGroup(
    resources: Readonly<{
      readonly colors: SceneGPUBuffer;
      readonly geometry: MeshGeometryResources;
      readonly heights: SceneGPUBuffer;
      readonly parameters: SceneGPUBuffer;
    }>
  ): SceneGPUBindGroup {
    const { colors, geometry, heights, parameters } = resources;
    return this.#device.createBindGroup({
      layout: this.#pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: parameters } },
        { binding: 1, resource: { buffer: heights } },
        { binding: 2, resource: { buffer: colors } },
        { binding: 3, resource: { buffer: geometry.positions } },
        { binding: 4, resource: { buffer: geometry.normals } },
        { binding: 5, resource: { buffer: geometry.colors } }
      ]
    });
  }

  update(state: HeightfieldGPUState, source: HeightfieldMeshData): void {
    if (state.source === source) return;
    this.#upload(state, source);
    state.source = source;
  }

  encode(encoder: SceneGPUCommandEncoder, states: Iterable<HeightfieldGPUState>): void {
    if (!encoder.beginComputePass) return;
    let pass: SceneGPUComputePass | undefined;
    for (const state of states) {
      if (!state.pendingSamples) continue;
      pass ??= encoder.beginComputePass();
      pass.setPipeline(this.#pipeline);
      pass.setBindGroup(0, state.bindGroup);
      const workgroups = Math.ceil(state.pendingSamples / WORKGROUP_SIZE);
      const dispatchWidth = Math.min(Math.ceil(Math.sqrt(workgroups)), MAX_WORKGROUPS_PER_DIMENSION);
      pass.dispatchWorkgroups(dispatchWidth, Math.ceil(workgroups / dispatchWidth));
      state.pendingSamples = 0;
    }
    pass?.end();
  }

  destroy(state: HeightfieldGPUState): void {
    state.colors.destroy();
    state.heights.destroy();
    state.parameters.destroy();
  }

  #upload(state: HeightfieldGPUState, source: HeightfieldMeshData): void {
    // New resources and unencoded generations need every output vertex initialized.
    const region = state.pendingSamples ? fullRegion(source) : changedRegion(state.source, source);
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
    state.pendingSamples = work.width * work.height;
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
