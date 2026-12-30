// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { semanticMarkerKinds } from './record-format.js';

describe('semantic marker branding', () => {
  it('uses object identity so copying visible properties cannot forge a source brand', () => {
    const source = { kind: 'cube' };
    semanticMarkerKinds.set(source, 'cube');
    expect(semanticMarkerKinds.get(source)).toBe('cube');
    expect(semanticMarkerKinds.get({ ...source })).toBeUndefined();
    expect(Object.keys(source)).toEqual(['kind']);
  });

  it('can update one source without changing another source of the same shape', () => {
    const left = Object.freeze({});
    const right = Object.freeze({});
    semanticMarkerKinds.set(left, 'arrow');
    semanticMarkerKinds.set(right, 'sphere');
    semanticMarkerKinds.set(left, 'cone');
    expect(semanticMarkerKinds.get(left)).toBe('cone');
    expect(semanticMarkerKinds.get(right)).toBe('sphere');
  });
});
