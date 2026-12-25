// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';

import type { WebGPUObserverSnapshot } from '@internals/vite/webgpu';

export function requireEntry<Value>(value: Value | undefined | null): Value {
  assert.ok(value !== undefined && value !== null, 'Expected a fixture or measurement entry.');
  return value;
}

export function observerSnapshot(overrides: Partial<WebGPUObserverSnapshot> = {}): WebGPUObserverSnapshot {
  return {
    epoch: 1,
    buffers: [],
    destroys: [],
    devices: [],
    draws: [],
    externalImageCopies: [],
    renderPipelines: [],
    renderPasses: [],
    scissors: [],
    shaderModules: [],
    submits: [],
    textureCopies: [],
    textures: [],
    writes: [],
    ...overrides
  };
}
