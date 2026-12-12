// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { normalizeBodyTransform } from './transform.js';

describe(normalizeBodyTransform.name, () => {
  it('captures independent tuples and preserves mirrored scale', () => {
    const position = [1, 2, 3];
    const orientation = [0, 0, 2, 0];
    const scale = [-1, 2, 3];
    const transform = normalizeBodyTransform({ position, orientation, scale }, 'node');
    expect(orientation).toEqual([0, 0, 2, 0]);
    position.fill(0);
    orientation.fill(0);
    scale.fill(0);
    expect(transform).toEqual({ position: [1, 2, 3], orientation: [0, 0, 1, 0], scale: [-1, 2, 3] });
  });

  it('gives each part its own identity defaults', () => {
    const first = normalizeBodyTransform({}, 'shape');
    const second = normalizeBodyTransform({ position: null, orientation: null, scale: null }, 'mesh');
    expect(second).toEqual({ position: [0, 0, 0], orientation: [0, 0, 0, 1], scale: [1, 1, 1] });
    expect(second.position).not.toBe(first.position);
    expect(second.orientation).not.toBe(first.orientation);
    expect(second.scale).not.toBe(first.scale);
  });

  it('rejects missing array entries with the path of the invalid field', () => {
    expect(() => normalizeBodyTransform({ scale: new Array(3) }, 'mesh')).toThrow(
      new TypeError('mesh.scale must contain exactly 3 numbers.')
    );
  });
});
