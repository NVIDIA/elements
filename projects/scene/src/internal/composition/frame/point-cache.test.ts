// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, it, vi } from 'vitest';
import { getPointCache } from './point-cache.js';

it('releases the temporary topology observer and evaluation after synchronous reads', async () => {
  const scene = document.createElement('nve-scene');
  const cache = getPointCache(scene);
  const disconnect = vi.spyOn(cache.observer, 'disconnect');
  expect(getPointCache(scene)).toBe(cache);
  await Promise.resolve();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(getPointCache(scene)).not.toBe(cache);
});
