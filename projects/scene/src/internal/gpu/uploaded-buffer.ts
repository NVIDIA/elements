// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneGPUBuffer, SceneGPUBufferUploadDevice } from './platform.js';
import { BUFFER_USAGE } from './platform.js';

/** Transfers buffer ownership to the caller only after the initial upload succeeds. */
export function createUploadedBuffer(
  device: SceneGPUBufferUploadDevice,
  data: ArrayBufferView,
  usage: number
): SceneGPUBuffer {
  const buffer = device.createBuffer({ size: data.byteLength, usage: BUFFER_USAGE.COPY_DST | usage });
  try {
    device.queue.writeBuffer(buffer, 0, data);
  } catch (error) {
    buffer.destroy();
    throw error;
  }
  return buffer;
}

interface GPUResource {
  destroy(): void;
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
    resources.forEach(resource => resource.destroy());
    throw error;
  }
}
