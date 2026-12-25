// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export { readRefreshRate } from '@internals/vite/webgpu/browser';

// Measure CPU submission on both saved and current builds. Only a color frame
// acquires a canvas texture. Picks and compute-only submissions must not count.
const observers = new WeakMap();

if (globalThis.GPUCanvasContext && globalThis.GPUQueue) {
  const context = globalThis.GPUCanvasContext.prototype;
  const queue = globalThis.GPUQueue.prototype;
  const texture = context.getCurrentTexture;
  const submit = queue.submit;
  let scene;
  context.getCurrentTexture = function () {
    const result = texture.call(this);
    scene = this.canvas.getRootNode().host;
    return result;
  };
  queue.submit = function (commands) {
    const owner = scene;
    scene = undefined;
    submit.call(this, commands);
    const callbacks = observers.get(owner);
    if (callbacks?.size) {
      // Projection is committed after submit returns. Freeze membership at submission.
      for (const callback of callbacks) queueMicrotask(callback);
    }
  };
}

export function observeSubmissions(scene, callback, { once, signal }) {
  if (signal?.aborted) return;
  const callbacks = observers.get(scene) ?? new Set();
  observers.set(scene, callbacks);
  const remove = () => callbacks.delete(observe);
  function observe() {
    if (!callbacks.has(observe)) return;
    if (once) remove();
    callback();
  }
  callbacks.add(observe);
  signal?.addEventListener('abort', remove, { once: true });
}

export function waitUntil(timestamp) {
  return new Promise(resolve => setTimeout(resolve, Math.max(1, timestamp - performance.now())));
}

export function pickOffsetMs(index) {
  // Five evenly spaced phases at both 60 and 120 Hz, centered on the scheduled request.
  return ((index % 5) - 2) * (1000 / (60 * 5));
}

export async function waitForCamera(index, targetMs, refreshHz) {
  const frameMs = 1000 / refreshHz;
  await waitUntil(targetMs - 2 * frameMs);
  await waitForFramePhase(index, refreshHz);
}

export function frameOffsetMs(index, refreshHz) {
  // Both camera directions and both snapshots visit every offset in ten requests.
  return ((index % 5) * 1000) / (5 * refreshHz);
}

export async function waitForFramePhase(index, refreshHz) {
  // The first callback after a timer or pick readback can arrive most of a frame late.
  // Let that frame pass, then measure the offset from the next callback's entry.
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  const offset = frameOffsetMs(index, refreshHz);
  if (offset) await waitUntil(performance.now() + offset);
}
