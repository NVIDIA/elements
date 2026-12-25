// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export { readRefreshRate } from '@internals/vite/webgpu/browser';

// Measure CPU submission on both saved and current builds. Only a color frame
// acquires a canvas texture. Picks and compute-only submissions must not count.
const observers = new WeakMap<object, Set<() => void>>();

if (Object.hasOwn(globalThis, 'GPUCanvasContext') && Object.hasOwn(globalThis, 'GPUQueue')) {
  const context = globalThis.GPUCanvasContext.prototype;
  const queue = globalThis.GPUQueue.prototype;
  // eslint-disable-next-line @typescript-eslint/unbound-method -- Forward the original receiver inside the wrapper.
  const texture = context.getCurrentTexture;
  // eslint-disable-next-line @typescript-eslint/unbound-method -- Forward the original receiver inside the wrapper.
  const submit = queue.submit;
  let scene: object | undefined;
  context.getCurrentTexture = function () {
    const result = texture.call(this);
    const root = 'getRootNode' in this.canvas ? this.canvas.getRootNode() : undefined;
    const host = root && 'host' in root ? root.host : undefined;
    scene = typeof host === 'object' && host !== null ? host : undefined;
    return result;
  };
  queue.submit = function (commands) {
    const owner = scene;
    scene = undefined;
    submit.call(this, commands);
    const callbacks = owner && observers.get(owner);
    if (callbacks?.size) {
      // Scene commits the projection after submit returns. Freeze membership at submission.
      for (const callback of callbacks) queueMicrotask(callback);
    }
  };
}

export function observeSubmissions(
  scene: object,
  callback: () => void,
  { once, signal }: { once?: boolean; signal?: AbortSignal }
): void {
  if (signal?.aborted) return;
  const callbacks = observers.get(scene) ?? new Set<() => void>();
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

export function waitUntil(timestamp: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, Math.max(1, timestamp - performance.now())));
}

export function pickOffsetMs(index: number): number {
  // Five evenly spaced phases at both 60 and 120 Hz, centered on the scheduled request.
  return ((index % 5) - 2) * (1000 / (60 * 5));
}

export async function waitForCamera(index: number, targetMs: number, refreshHz: number): Promise<void> {
  const frameMs = 1000 / refreshHz;
  await waitUntil(targetMs - 2 * frameMs);
  await waitForFramePhase(index, refreshHz);
}

export function frameOffsetMs(index: number, refreshHz: number): number {
  // Both camera directions and both snapshots visit every offset in ten requests.
  return ((index % 5) * 1000) / (5 * refreshHz);
}

export async function waitForFramePhase(index: number, refreshHz: number): Promise<void> {
  // The first callback after a timer or pick readback can arrive most of a frame late.
  // Let that frame pass, then measure the offset from the next callback's entry.
  await new Promise<number>(requestAnimationFrame);
  await new Promise<number>(requestAnimationFrame);
  const offset = frameOffsetMs(index, refreshHz);
  if (offset) await waitUntil(performance.now() + offset);
}
