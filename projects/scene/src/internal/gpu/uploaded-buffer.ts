// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { RangeInterval } from '../structures/range-interval.js';
import type { SceneGPUBuffer, SceneGPUBufferUploadDevice, SceneGPUTexture } from './platform.js';
import { BUFFER_USAGE } from './platform.js';

/** Transfers buffer ownership to the caller only after the initial upload succeeds. */
// eslint-disable-next-line max-params -- Capacity changes only the allocation; the upload uses the exact data view.
export function createUploadedBuffer(
  device: SceneGPUBufferUploadDevice,
  data: ArrayBufferView,
  usage: number,
  byteLength = data.byteLength
): SceneGPUBuffer {
  const buffer = device.createBuffer({ size: byteLength, usage: BUFFER_USAGE.COPY_DST | usage });
  try {
    device.queue.writeBuffer(buffer, 0, data);
  } catch (error) {
    buffer.destroy();
    throw error;
  }
  return buffer;
}

/** Copies a byte range at the same offset into a retained GPU buffer. */
// eslint-disable-next-line max-params -- @hotpath Pass numeric range metadata without an upload wrapper.
export function writeBufferRange(
  queue: SceneGPUBufferUploadDevice['queue'],
  buffer: SceneGPUBuffer,
  data: ArrayBufferView,
  { offset, size }: Readonly<RangeInterval>
): void {
  const bytes =
    offset === 0 && size === data.byteLength ? data : new Uint8Array(data.buffer, data.byteOffset + offset, size);
  queue.writeBuffer(buffer, offset, bytes);
}

type GPUResource = SceneGPUBuffer | SceneGPUTexture;

export function destroyGPUResources(...resources: readonly (GPUResource | undefined)[]): void {
  for (const resource of resources) resource?.destroy?.();
}

/** Releases allocated GPU resources if creation or an initial upload fails. */
export function withResourceRollback<Result>(
  allocate: (track: <Resource extends GPUResource>(resource: Resource) => Resource) => Result
): Result {
  const resources: GPUResource[] = [];
  try {
    return allocate(resource => {
      resources.push(resource);
      return resource;
    });
  } catch (error) {
    for (const resource of resources) resource.destroy?.();
    throw error;
  }
}
