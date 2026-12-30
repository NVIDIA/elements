// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { planBufferUploads } from '../../gpu/buffer-upload-plan.js';
import type { SceneGPUBuffer, SceneGPUBufferUploadDevice, SceneGPUTexture } from '../../gpu/platform.js';
import { BUFFER_USAGE, TEXTURE_USAGE } from '../../gpu/platform.js';
import { createUploadedBuffer, withResourceRollback } from '../../gpu/uploaded-buffer.js';
import { hasVersionedRangeCoverage } from '../../structures/versioned-range-journal.js';
import { MESH_FLOAT_ATTRIBUTES } from './geometry.js';
import type { MeshRenderData, MeshGeometryAttribute } from './render-data.js';
import type { MeshRendererDevice } from './renderer.js';

const WHITE_TEXTURE_PIXEL = new Uint8Array([255, 255, 255, 255]);

type MeshTextureDevice = Pick<MeshRendererDevice, 'createTexture' | 'queue'>;

type VertexAttribute = (typeof MESH_FLOAT_ATTRIBUTES)[number];
type MeshVertexStreams<Value> = Readonly<Record<VertexAttribute, Value>>;

/** Planar, already validated geometry. Mesh-core owns validation and normal generation. */
export type MeshGeometryUpload = MeshVertexStreams<Float32Array> & {
  readonly indices: Uint32Array | null;
};

export type MeshGeometryResources = MeshVertexStreams<SceneGPUBuffer> & {
  readonly indices?: { readonly buffer: SceneGPUBuffer; readonly count: number };
  readonly vertexCount: number;
};

export function allocateMeshVertexStreams(
  allocate: (attribute: VertexAttribute, width: number) => SceneGPUBuffer
): MeshVertexStreams<SceneGPUBuffer> {
  return {
    positions: allocate('positions', 3),
    normals: allocate('normals', 3),
    uvs: allocate('uvs', 2),
    colors: allocate('colors', 4)
  };
}

interface UploadMeshGeometryBufferOptions {
  readonly buffer: SceneGPUBuffer;
  readonly device: SceneGPUBufferUploadDevice;
  readonly range?: { readonly offset: number; readonly size: number };
  readonly values: Float32Array | Uint32Array;
}

/** Owns GPU buffers only; it deliberately does not validate or transform mesh arrays. */
export function createMeshGeometryResources(
  device: SceneGPUBufferUploadDevice,
  geometry: MeshGeometryUpload
): MeshGeometryResources {
  return withResourceRollback(track => {
    const attributes = allocateMeshVertexStreams(attribute =>
      track(createUploadedBuffer(device, geometry[attribute], BUFFER_USAGE.VERTEX))
    );
    const indices = geometry.indices
      ? {
          buffer: track(createUploadedBuffer(device, geometry.indices, BUFFER_USAGE.INDEX)),
          count: geometry.indices.length
        }
      : undefined;
    return { ...attributes, indices, vertexCount: geometry.positions.length / 3 };
  });
}

/** Allocates mesh attributes that a compute pass will populate before drawing. */
export function createGeneratedMeshGeometryResources(
  device: SceneGPUBufferUploadDevice,
  vertexCount: number,
  indices: Uint32Array
): MeshGeometryResources {
  return withResourceRollback(track => {
    const colors = track(createGeneratedVertexBuffer(device, vertexCount * 4));
    const index = { buffer: track(createUploadedBuffer(device, indices, BUFFER_USAGE.INDEX)), count: indices.length };
    const normals = track(createGeneratedVertexBuffer(device, vertexCount * 3));
    const positions = track(createGeneratedVertexBuffer(device, vertexCount * 3));
    const uvs = track(
      device.createBuffer({ size: vertexCount * 2 * Float32Array.BYTES_PER_ELEMENT, usage: BUFFER_USAGE.VERTEX })
    );
    return { colors, indices: index, normals, positions, uvs, vertexCount };
  });
}

/** Refreshes one mesh attribute from retained changes, or from the full snapshot if history is incomplete. */
export function uploadMeshAttribute(
  options: Omit<UploadMeshGeometryBufferOptions, 'range' | 'values'> & {
    readonly attribute: Exclude<MeshGeometryAttribute, 'indices'>;
    readonly data: MeshRenderData;
    readonly values: Float32Array;
    readonly previousVersion: number;
    readonly maxWrites?: number;
    readonly generatedRanges?: MeshRenderData['geometryUploadRanges'];
  }
): boolean {
  const { attribute, data, generatedRanges, maxWrites, previousVersion, values } = options;
  if (
    !generatedRanges &&
    !hasVersionedRangeCoverage(
      data.geometryUploadBaseVersions?.[attribute],
      data.geometryVersions[attribute],
      previousVersion
    )
  ) {
    if (values.byteLength === 0) return false;
    uploadMeshGeometryBuffer(options);
    return true;
  }
  const ranges = planBufferUploads({
    byteLength: values.byteLength,
    maxWrites,
    ranges: (generatedRanges ?? data.geometryUploadRanges).filter(range => range.attribute === attribute)
  });
  for (const range of ranges)
    uploadMeshGeometryBuffer({ buffer: options.buffer, device: options.device, range, values });
  return ranges.length > 0;
}

/** Updates only the supplied planar GPU buffer; the renderer replaces topology. */
export function uploadMeshGeometryBuffer(options: UploadMeshGeometryBufferOptions): void {
  const { buffer, device, values } = options;
  const range = options.range ?? { offset: 0, size: values.byteLength };
  const data =
    range.offset === 0 && range.size === values.byteLength
      ? values
      : new Uint8Array(values.buffer, values.byteOffset + range.offset, range.size);
  device.queue.writeBuffer(buffer, range.offset, data);
}

export function destroyMeshGeometryResources(resources: MeshGeometryResources): void {
  for (const attribute of MESH_FLOAT_ATTRIBUTES) resources[attribute].destroy();
  resources.indices?.buffer.destroy();
}

export interface MeshTextureResource {
  readonly source: ImageBitmap;
  readonly texture: SceneGPUTexture;
}

/** Uploads an sRGB base-color image. Callers own replacement/lifetime decisions. */
export function createMeshTextureResource(device: MeshTextureDevice, source: ImageBitmap): MeshTextureResource {
  const texture = device.createTexture({
    format: 'rgba8unorm-srgb',
    size: { width: source.width, height: source.height },
    usage: TEXTURE_USAGE.COPY_DST | TEXTURE_USAGE.TEXTURE_BINDING | TEXTURE_USAGE.RENDER_ATTACHMENT
  });
  device.queue.copyExternalImageToTexture({ source }, { texture }, { width: source.width, height: source.height });
  return { source, texture };
}

export function destroyMeshTextureResource(resource: MeshTextureResource | undefined): void {
  resource?.texture.destroy?.();
}

/** Creates the fallback for untextured meshes while retaining one shader layout. */
export function createMeshWhiteTexture(device: MeshTextureDevice): SceneGPUTexture {
  const texture = device.createTexture({
    format: 'rgba8unorm-srgb',
    size: { width: 1, height: 1 },
    usage: TEXTURE_USAGE.COPY_DST | TEXTURE_USAGE.TEXTURE_BINDING
  });
  device.queue.writeTexture({ texture }, WHITE_TEXTURE_PIXEL, { bytesPerRow: 4 }, { width: 1, height: 1 });
  return texture;
}

function createGeneratedVertexBuffer(device: SceneGPUBufferUploadDevice, floatCount: number): SceneGPUBuffer {
  return device.createBuffer({
    size: floatCount * Float32Array.BYTES_PER_ELEMENT,
    usage: BUFFER_USAGE.STORAGE | BUFFER_USAGE.VERTEX
  });
}
