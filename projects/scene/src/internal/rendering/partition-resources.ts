// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as gpu from '../gpu/platform.js';
import type * as instances from '../gpu/shared-instance-buffer.js';
import { acquireSharedInstanceBuffer } from '../gpu/shared-instance-buffer.js';

const UNIFORM_USAGE = 0x08 | 0x40;

/** Float count for the aligned layer uniform shared by markers, meshes, and streams other than lines. */
export const DEFAULT_LAYER_UNIFORM_LENGTH = 40;

export type LayerBindGroups = readonly [gpu.SceneGPUBindGroup, gpu.SceneGPUBindGroup, gpu.SceneGPUBindGroup?];

export interface StorageBindings {
  readonly bindGroups: WeakMap<gpu.SceneGPURenderPipeline, LayerBindGroups>;
  readonly buffer: gpu.SceneGPUBuffer;
  readonly uniform: gpu.SceneGPUBuffer;
  readonly indexBuffer?: gpu.SceneGPUBuffer;
}

export interface LayerPartitionResources extends StorageBindings {
  readonly firstRecord: number;
  readonly recordCount: number;
  readonly uniformValues: Float32Array;
}

interface PartitionLease {
  readonly partitions: readonly {
    readonly buffer: gpu.SceneGPUBuffer;
    readonly firstRecord: number;
    readonly recordCount: number;
  }[];
  release(): void;
}

export interface PartitionedStorage<Instance extends PartitionLease = instances.SharedInstanceBufferLease> {
  readonly instance: Instance;
  readonly partitions: readonly LayerPartitionResources[];
}

/** Leases instance storage and its partition uniforms as one allocation. */
export function acquirePartitionedStorage(
  device: instances.SharedInstanceBufferDevice,
  bytes: Uint8Array,
  options: NonNullable<Parameters<typeof acquireSharedInstanceBuffer>[2]> & {
    readonly uniformLength?: number;
  }
): PartitionedStorage {
  const instance = acquireSharedInstanceBuffer(device, bytes, options);
  return { instance, partitions: createPartitionUniformResources(device, instance, options.uniformLength) };
}

/** Allocates one stable uniform record per storage partition and rolls back atomically. */
export function createPartitionUniformResources(
  device: Pick<instances.SharedInstanceBufferDevice, 'createBuffer'>,
  instance: PartitionLease,
  uniformLength = DEFAULT_LAYER_UNIFORM_LENGTH
): readonly LayerPartitionResources[] {
  const resources: LayerPartitionResources[] = [];
  try {
    for (const partition of instance.partitions) {
      resources.push({
        bindGroups: new WeakMap(),
        buffer: partition.buffer,
        firstRecord: partition.firstRecord,
        recordCount: partition.recordCount,
        uniform: device.createBuffer({ size: uniformLength * Float32Array.BYTES_PER_ELEMENT, usage: UNIFORM_USAGE }),
        uniformValues: new Float32Array(uniformLength).fill(Number.NaN)
      });
    }
    return resources;
  } catch (error) {
    resources.forEach(resource => resource.uniform.destroy());
    instance.release();
    throw error;
  }
}

/** Releases partition uniforms before the shared instance lease exactly once. */
export function destroyPartitionUniformResources({ instance, partitions }: PartitionedStorage<PartitionLease>): void {
  for (const partition of partitions) partition.uniform.destroy();
  instance.release();
}

/** Writes a partition's uniforms only when the caller changes a value. */
export function writeChangedPartitionUniforms(
  device: Pick<gpu.SceneGPUBufferUploadDevice, 'queue'> | undefined,
  partition: LayerPartitionResources,
  uniforms: Float32Array
): void {
  const previous = partition.uniformValues;
  let index = 0;
  while (index < previous.length && previous[index] === uniforms[index]) index += 1;
  if (index === previous.length) return;
  previous.set(uniforms);
  device?.queue.writeBuffer(partition.uniform, 0, uniforms);
}

/** Reuses pipeline-specific bindings for each partition and optional compacted index buffer. */
export function getStorageBindGroups(
  device: { createBindGroup(descriptor: gpu.SceneGPUBindGroupDescriptor): gpu.SceneGPUBindGroup },
  pipeline: gpu.SceneGPURenderPipeline,
  bindings: StorageBindings
): LayerBindGroups {
  const cached = bindings.bindGroups.get(pipeline);
  if (cached) return cached;
  const bind = (index: number, buffer: gpu.SceneGPUBuffer) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(index),
      entries: [{ binding: 0, resource: { buffer } }]
    });
  const directGroups = [bind(0, bindings.uniform), bind(1, bindings.buffer)] as const;
  const groups: LayerBindGroups = bindings.indexBuffer
    ? [...directGroups, bind(2, bindings.indexBuffer)]
    : directGroups;
  bindings.bindGroups.set(pipeline, groups);
  return groups;
}
