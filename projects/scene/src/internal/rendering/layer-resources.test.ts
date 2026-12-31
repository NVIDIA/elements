// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { pruneLayerResources } from './layer-resources.js';

describe(pruneLayerResources.name, () => {
  it('retires only removed layers and releases retained entries during teardown', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    const resources = new Map([
      [first, 'first'],
      [second, 'second']
    ]);
    const retire = vi.fn();

    pruneLayerResources(resources, retire, new Set([second]));
    expect(resources.has(first)).toBe(false);
    expect(resources.has(second)).toBe(true);
    expect(retire).toHaveBeenCalledExactlyOnceWith('first');

    pruneLayerResources(resources, retire);
    expect(resources.size).toBe(0);
    expect(retire.mock.calls).toEqual([['first'], ['second']]);
  });
});
