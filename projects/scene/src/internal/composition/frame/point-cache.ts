// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { FrameEvaluation } from './state.js';

interface PointCache {
  readonly observer: MutationObserver;
  evaluation?: FrameEvaluation;
}

const caches = new Map<HTMLElement, PointCache>();

/** Shares one evaluation across synchronous point queries in the same scene. */
export function getPointCache(scene: HTMLElement): PointCache {
  let cache = caches.get(scene);
  if (!cache) {
    // An ordinary wrapper can move before the scene's own mutation callback runs.
    const observer = new MutationObserver(() => invalidatePointCache(scene));
    observer.observe(scene, { childList: true, subtree: true });
    cache = { observer };
    caches.set(scene, cache);
    queueMicrotask(() => {
      observer.disconnect();
      caches.delete(scene);
    });
  } else if (cache.observer.takeRecords().length) cache.evaluation = undefined;
  return cache;
}

export function invalidatePointCache(element: HTMLElement): void {
  // A scene can detach, change pose and reconnect in the same turn. SSR shims lack closest().
  if (caches.size === 0 || typeof element.closest !== 'function') return;
  const scene = element.closest<HTMLElement>('nve-scene');
  const cache = scene && caches.get(scene);
  if (cache) cache.evaluation = undefined;
}
