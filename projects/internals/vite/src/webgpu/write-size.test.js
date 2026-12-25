// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

import { resolveWriteSize } from '@internals/vite/webgpu/browser';
import { createWebGPUObserverScript } from '../runners/webgpu-observer.js';

const buffer = new ArrayBuffer(64);
const cases = [
  { name: 'ArrayBuffer', source: buffer, fullBytes: 64, tailBytes: 60, explicitBytes: 4 },
  { name: 'DataView', source: new DataView(buffer, 8, 24), fullBytes: 24, tailBytes: 20, explicitBytes: 4 },
  { name: 'Uint16Array', source: new Uint16Array(buffer, 8, 12), fullBytes: 24, tailBytes: 16, explicitBytes: 8 },
  { name: 'Float32Array', source: new Float32Array(buffer, 8, 8), fullBytes: 32, tailBytes: 16, explicitBytes: 16 }
];

for (const { name, source, fullBytes, tailBytes, explicitBytes } of cases) {
  test(`resolves full and partial ${name} uploads in bytes`, () => {
    assert.equal(resolveWriteSize(source), fullBytes);
    assert.equal(resolveWriteSize(source, 4), tailBytes);
    assert.equal(resolveWriteSize(source, 4, 4), explicitBytes);
    assert.equal(resolveWriteSize(source, 4, 0), 0);
  });
}

test('records partial upload sizes when installed as a classic script', async () => {
  class GPUQueue {
    writeBuffer(...args) {
      this.lastWrite = args;
    }
  }
  class GPUAdapter {
    async requestDevice() {
      return { queue: new GPUQueue() };
    }
  }
  class GPU {
    async requestAdapter() {
      return new GPUAdapter();
    }
  }

  const context = { navigator: { gpu: new GPU() } };
  runInNewContext(createWebGPUObserverScript(), context);
  assert.deepEqual(Object.keys(context).sort(), ['__webgpuTestObserver', 'navigator']);

  const adapter = await context.navigator.gpu.requestAdapter();
  const { queue } = await adapter.requestDevice();
  const target = {};
  const source = new DataView(buffer, 8, 24);
  queue.writeBuffer(target, 16, source, 4, 8);
  assert.deepEqual(queue.lastWrite, [target, 16, source, 4, 8]);
  assert.equal(context.__webgpuTestObserver.snapshot().writes[0].size, 8);
});
