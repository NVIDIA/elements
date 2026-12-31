// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneGPUBuffer, SceneGPUBufferUploadDevice } from '../../gpu/platform.js';

/** Byte offsets of each ID-pass uniform's `pickId` member. */
export const PICK_UNIFORM_OFFSETS = {
  label: 160,
  line: 180,
  marker: 132,
  mesh: 144,
  stream: 156
} as const;

/** Creates a reusable upload scratch value for one renderer's pick pass. */
export function createPickIdWriter() {
  const value = new Uint32Array(1);
  // eslint-disable-next-line max-params -- @hotpath Write the scalar ID without an upload wrapper.
  return (queue: SceneGPUBufferUploadDevice['queue'], buffer: SceneGPUBuffer, offset: number, id: number): void => {
    value[0] = id;
    queue.writeBuffer(buffer, offset, value);
  };
}
