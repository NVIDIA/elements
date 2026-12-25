// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { readInBounds } from './dense-array.js';

describe(readInBounds.name, () => {
  it('reads the selected numeric slot without coercing its value', () => {
    const values = new Float64Array([8, -0, NaN]);
    expect(readInBounds(values, 1)).toBe(-0);
    expect(readInBounds(values, 2)).toBeNaN();
  });

  it('returns the original object and preserves an explicitly stored undefined', () => {
    const item = { value: 3 };
    const values = [undefined, item];
    expect(readInBounds(values, 0)).toBeUndefined();
    expect(readInBounds(values, 1)).toBe(item);
  });
});
