// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { onTestFinished, test, vi } from 'vitest';

import { recordCoincidentUpdates } from '../fixtures/playback/diagnostic.ts';

test('restores browser method descriptors after partial diagnostic setup fails', async () => {
  const device = { createCommandEncoder() {} };
  const queue = Object.defineProperty({}, 'writeBuffer', { value() {} });
  const globals = {
    GPUDevice: { prototype: device },
    GPUQueue: { prototype: queue },
    requestAnimationFrame: () => 0
  };
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value);
  const methods = [
    [globalThis, 'requestAnimationFrame'],
    [Uint8Array.prototype, 'set'],
    [device, 'createCommandEncoder'],
    [queue, 'writeBuffer']
  ] as const;
  const readDescriptors = () => methods.map(([owner, name]) => Object.getOwnPropertyDescriptor(owner, name));
  const original = readDescriptors();

  const options = {
    clouds: [],
    changedBoxBytes: 0,
    submit: () => Promise.resolve(0),
    publishCloud() {},
    publishBoxes() {},
    refreshHz: 120
  };
  await assert.rejects(recordCoincidentUpdates(options), { name: 'TypeError', message: /writeBuffer/ });
  assert.deepEqual(readDescriptors(), original);
});
