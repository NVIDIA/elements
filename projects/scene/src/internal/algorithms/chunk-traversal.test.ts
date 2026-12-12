// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
import { visitChunks } from './chunk-traversal.js';

describe('chunk traversal', () => {
  it('rejects invalid chunk sizes and lengths before visiting a span', () => {
    const visit = vi.fn();
    for (const size of [0, -1, 0.5, Infinity]) {
      expect(() => visitChunks(3, size, visit).next()).toThrow(RangeError);
    }
    for (const length of [-1, 0.5, Infinity]) {
      expect(() => visitChunks(length, 1, visit).next()).toThrow(RangeError);
    }
    expect(visit).not.toHaveBeenCalled();
  });

  it('stops before the next span when closed at a chunk boundary', () => {
    const visit = vi.fn();
    const steps = visitChunks(5, 2, visit);
    expect(steps.next().done).toBe(false);
    steps.return();
    expect(steps.next().done).toBe(true);
    expect(visit.mock.calls).toEqual([[0, 2]]);
  });
});
