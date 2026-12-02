// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { fitSizes, resizeSizes } from './partition.utils.js';

describe('workspace partition', () => {
  it('retains preferences across constrained container sizes', () => {
    const weights = [1, 2, 1];
    expect(fitSizes(weights, [120, 120, 120], 400)).toEqual([120, 160, 120]);
    expect(fitSizes(weights, [120, 120, 120], 800)).toEqual([200, 400, 200]);
    expect(weights).toEqual([1, 2, 1]);
  });

  it('overflows instead of violating minimum sizes', () => {
    expect(fitSizes([1, 1, 1], [200, 200, 200], 300)).toEqual([200, 200, 200]);
  });

  it('exchanges adjacent space without disturbing a third group', () => {
    expect(resizeSizes([300, 300, 300], [120, 120, 120], { boundary: 0, delta: 100, policy: 'stop' })).toEqual([
      400, 200, 300
    ]);
  });

  it('compares stopping and propagation at constraints', () => {
    expect(resizeSizes([300, 300, 300], [120, 250, 120], { boundary: 0, delta: 100, policy: 'stop' })).toEqual([
      350, 250, 300
    ]);
    expect(resizeSizes([300, 300, 300], [120, 250, 120], { boundary: 0, delta: 100, policy: 'propagate' })).toEqual([
      400, 250, 250
    ]);
  });

  it('rejects malformed sizes and extents', () => {
    expect(() => fitSizes([1, 1], [0], 100)).toThrow('Invalid split sizes');
    expect(() => fitSizes([1, 0], [0, 0], 100)).toThrow('Invalid split sizes');
    expect(() => fitSizes([1, 1], [0, -1], 100)).toThrow('Invalid split sizes');
    expect(() => fitSizes([1, 1], [0, 0], Number.POSITIVE_INFINITY)).toThrow('Invalid available extent');
  });

  it('rejects split totals outside the supported range', () => {
    expect(() => fitSizes([Number.MAX_VALUE, Number.MAX_VALUE], [0, 0], 100)).toThrow(
      'Split size total exceeds the supported range'
    );
  });

  it('rejects invalid resize boundaries', () => {
    const sizes = [300, 300, 300];
    const minima = [120, 120, 120];
    expect(() => resizeSizes(sizes, minima, { boundary: 2, delta: 10, policy: 'stop' })).toThrow(
      'Invalid split boundary'
    );
    expect(() => resizeSizes(sizes, minima, { boundary: -1, delta: 10, policy: 'stop' })).toThrow(
      'Invalid split boundary'
    );
    expect(() => resizeSizes(sizes, minima, { boundary: 0.5, delta: 10, policy: 'stop' })).toThrow(
      'Invalid split boundary'
    );
  });
});
