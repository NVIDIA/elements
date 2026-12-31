// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { planBufferUploads } from '../../gpu/buffer-upload-plan.js';
import type * as gpu from '../../gpu/platform.js';
import { BUFFER_USAGE, TEXTURE_USAGE } from '../../gpu/platform.js';
import { createUploadedBuffer, withResourceRollback, writeBufferRange } from '../../gpu/uploaded-buffer.js';
import { MESH_FLOAT_ATTRIBUTES } from './geometry.js';
import type { MeshGeometrySource } from './preparation.js';
import type { ProcessedMeshGeometry } from './processing.js';
import { coveredMeshUploadRanges, type MeshGeometryUploadRange, type MeshRenderData } from './render-data.js';
import type { MeshRendererDevice } from './renderer.js';

const WHITE_TEXTURE_PIXEL = new Uint8Array([255, 255, 255, 255]);

type MeshTextureDevice = Pick<MeshRendererDevice, 'createTexture' | 'queue'>;

type VertexAttribute = (typeof MESH_FLOAT_ATTRIBUTES)[number];
type MeshVertexStreams<Value> = Readonly<Record<VertexAttribute, Value>>;

/** Planar, already validated geometry. Mesh-core owns validation and normal generation. */
type MeshGeometryUpload = Pick<
  ProcessedMeshGeometry,
  'indices' | 'positions' | 'normals' | 'uploadColors' | 'uploadUvs'
>;

export function meshUploadValues(geometry: MeshGeometryUpload, attribute: VertexAttribute): Float32Array {
  if (attribute === 'colors') return geometry.uploadColors;
  if (attribute === 'uvs') return geometry.uploadUvs;
  return geometry[attribute];
}

export type MeshGeometryResources = MeshVertexStreams<gpu.SceneGPUBuffer> & {
  readonly indices?: { readonly buffer: gpu.SceneGPUBuffer; readonly count: number };
  readonly vertexCount: number;
};

export function allocateMeshVertexStreams(
  allocate: (attribute: VertexAttribute, width: number) => gpu.SceneGPUBuffer
): MeshVertexStreams<gpu.SceneGPUBuffer> {
  return {
    positions: allocate('positions', 3),
    normals: allocate('normals', 3),
    uvs: allocate('uvs', 2),
    colors: allocate('colors', 4)
  };
}

/** Owns GPU buffers only; it deliberately does not validate or transform mesh arrays. */
export function createMeshGeometryResources(
  device: gpu.SceneGPUBufferUploadDevice,
  geometry: MeshGeometryUpload
): MeshGeometryResources {
  return withResourceRollback(track => {
    const attributes = allocateMeshVertexStreams(attribute =>
      track(createUploadedBuffer(device, meshUploadValues(geometry, attribute), BUFFER_USAGE.VERTEX))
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

/** Refreshes one mesh attribute from retained changes, or from the full snapshot if history is incomplete. */
export function uploadMeshAttribute(options: {
  readonly attribute: VertexAttribute;
  readonly buffer: gpu.SceneGPUBuffer;
  readonly data: MeshRenderData;
  readonly device: gpu.SceneGPUBufferUploadDevice;
  readonly values: Float32Array;
  readonly previous: MeshGeometrySource;
  readonly regenerated?: boolean;
  readonly maxWrites?: number;
  readonly generatedRanges?: readonly MeshGeometryUploadRange[];
}): boolean {
  const { attribute, buffer, data, device, generatedRanges, maxWrites, previous, values } = options;
  const version = previous.geometryVersions[attribute];
  if (
    !generatedRanges &&
    !options.regenerated &&
    previous[attribute] === data[attribute] &&
    version === data.geometryVersions[attribute]
  )
    return false;
  const changes =
    generatedRanges?.filter(range => range.attribute === attribute) ??
    coveredMeshUploadRanges(data.geometryUploads[attribute], version);
  if (!changes) {
    if (values.byteLength === 0) return false;
    device.queue.writeBuffer(buffer, 0, values);
    return true;
  }
  const ranges = planBufferUploads({
    byteLength: values.byteLength,
    maxWrites,
    ranges: changes
  });
  for (const range of ranges) writeBufferRange(device.queue, buffer, values, range);
  return ranges.length > 0;
}

export function destroyMeshGeometryResources(resources: MeshGeometryResources): void {
  for (const attribute of MESH_FLOAT_ATTRIBUTES) resources[attribute].destroy();
  resources.indices?.buffer.destroy();
}

export interface MeshTextureResource {
  readonly source: ImageBitmap;
  readonly texture: gpu.SceneGPUTexture;
  bindGroups?: WeakMap<gpu.SceneGPURenderPipeline, gpu.SceneGPUBindGroup>;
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
export function createMeshWhiteTexture(device: MeshTextureDevice): gpu.SceneGPUTexture {
  const texture = device.createTexture({
    format: 'rgba8unorm-srgb',
    size: { width: 1, height: 1 },
    usage: TEXTURE_USAGE.COPY_DST | TEXTURE_USAGE.TEXTURE_BINDING
  });
  device.queue.writeTexture({ texture }, WHITE_TEXTURE_PIXEL, { bytesPerRow: 4 }, { width: 1, height: 1 });
  return texture;
}
