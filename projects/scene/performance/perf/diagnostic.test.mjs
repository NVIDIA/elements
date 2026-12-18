// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordCoincidentUpdates } from './diagnostic.js';

test('restores browser method descriptors after partial diagnostic setup fails', async t => {
  const device = { createCommandEncoder() {} };
  const queue = Object.defineProperty({}, 'writeBuffer', { value() {} });
  const globals = {
    GPUDevice: { prototype: device },
    GPUQueue: { prototype: queue },
    requestAnimationFrame: () => 0
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const methods = [
    [globalThis, 'requestAnimationFrame'],
    [Uint8Array.prototype, 'set'],
    [device, 'createCommandEncoder'],
    [queue, 'writeBuffer']
  ];
  const readDescriptors = () => methods.map(([owner, name]) => Object.getOwnPropertyDescriptor(owner, name));
  const original = readDescriptors();

  await assert.rejects(recordCoincidentUpdates({}), { name: 'TypeError', message: /writeBuffer/ });
  assert.deepEqual(readDescriptors(), original);
});
