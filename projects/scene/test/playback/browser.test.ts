// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { onTestFinished, test, vi } from 'vitest';

test('only observes submitted color frames for the subscribed scene', async () => {
  class GPUCanvasContext {
    readonly canvas: { getRootNode(): { host: object } };

    constructor(host: object) {
      this.canvas = { getRootNode: () => ({ host }) };
    }

    getCurrentTexture() {
      return this.canvas;
    }
  }
  class GPUQueue {
    submit(_commands: unknown[]) {}
  }
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  vi.stubGlobal('GPUCanvasContext', GPUCanvasContext);
  vi.stubGlobal('GPUQueue', GPUQueue);
  const { observeSubmissions } = await import('../fixtures/playback/browser.ts');
  const host = {};
  const context = new GPUCanvasContext(host);
  const queue = new GPUQueue();
  const controller = new AbortController();
  const calls: string[] = [];
  observeSubmissions(host, () => calls.push('active'), { signal: controller.signal });
  queue.submit([]);
  new GPUCanvasContext({}).getCurrentTexture();
  queue.submit([]);
  await Promise.resolve();
  assert.deepEqual([...calls], []);

  assert.equal(context.getCurrentTexture(), context.canvas);
  queue.submit([]);
  observeSubmissions(host, () => calls.push('once'), { once: true });
  await Promise.resolve();
  assert.deepEqual([...calls], ['active']);

  for (let frame = 0; frame < 2; frame += 1) {
    context.getCurrentTexture();
    queue.submit([]);
  }
  controller.abort();
  await Promise.resolve();
  assert.deepEqual([...calls], ['active', 'once']);
});
