// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';

test('only observes submitted color frames for the subscribed scene', async t => {
  class GPUCanvasContext {
    constructor(host) {
      this.canvas = { getRootNode: () => ({ host }) };
    }

    getCurrentTexture() {
      return this.canvas;
    }
  }
  class GPUQueue {
    submit() {}
  }
  for (const [name, value] of Object.entries({ GPUCanvasContext, GPUQueue })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  const { observeSubmissions } = await import('./browser.js');
  const host = {};
  const context = new GPUCanvasContext(host);
  const queue = new GPUQueue();
  const controller = new AbortController();
  const calls = [];
  observeSubmissions(host, () => calls.push('active'), { signal: controller.signal });
  queue.submit([]);
  new GPUCanvasContext({}).getCurrentTexture();
  queue.submit([]);
  await Promise.resolve();
  assert.deepEqual(calls, []);

  assert.equal(context.getCurrentTexture(), context.canvas);
  queue.submit([]);
  observeSubmissions(host, () => calls.push('once'), { once: true });
  await Promise.resolve();
  assert.deepEqual(calls, ['active']);

  for (let i = 0; i < 2; i++) {
    context.getCurrentTexture();
    queue.submit([]);
  }
  controller.abort();
  await Promise.resolve();
  assert.deepEqual(calls, ['active', 'once']);
});
