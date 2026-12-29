// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { PartProperties } from './part-properties.js';
import './define.js';
import { SceneShape } from './shape.js';

describe('body part properties', () => {
  it('preserves tuple identity on equal assignments and reports the previous value on change', () => {
    const part = new SceneShape();
    const position = [0, 1, 2];
    const properties = new PartProperties(part, { position, type: 'cube' });
    const updates = vi.spyOn(part, 'requestUpdate');
    expect(properties.set('position', [0, 1, 2])).toBe(false);
    expect(properties.set('type', 'cube')).toBe(false);
    expect(properties.values.position).toBe(position);
    expect(updates).not.toHaveBeenCalled();
    expect(properties.set('position', [1, 0, 2])).toBe(true);
    expect(updates).toHaveBeenCalledExactlyOnceWith('position', position);
    expect(properties.values.position).toEqual([1, 0, 2]);
  });
});
