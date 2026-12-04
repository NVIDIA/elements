// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { getDetailLevel, getThresholds } from './detailset-level.utils.js';

describe('detailset level utils', () => {
  it('uses finite increasing numeric thresholds', () => {
    expect(getThresholds(0.2, 0.7)).toEqual([0.2, 0.7]);
  });

  it('uses default thresholds for nonpositive boundaries', () => {
    expect(getThresholds(0, 1)).toEqual([0.25, 0.5]);
    expect(getThresholds(-0.1, 1)).toEqual([0.25, 0.5]);
  });

  it('uses default thresholds for unordered boundaries', () => {
    expect(getThresholds(1, 0.5)).toEqual([0.25, 0.5]);
    expect(getThresholds(0.1, 0.1)).toEqual([0.25, 0.5]);
  });

  it('uses default thresholds for nonfinite boundaries', () => {
    expect(getThresholds(NaN, 1)).toEqual([0.25, 0.5]);
    expect(getThresholds(0.1, Infinity)).toEqual([0.25, 0.5]);
  });

  it('requests overview below the overview threshold', () => {
    expect(getDetailLevel(0.399999, [0.4, 0.8])).toBe('overview');
  });

  it('requests reduced detail from the overview threshold up to the reduced threshold', () => {
    expect(getDetailLevel(0.4, [0.4, 0.8])).toBe('reduced');
    expect(getDetailLevel(0.799999, [0.4, 0.8])).toBe('reduced');
  });

  it('requests full detail at and above the reduced threshold', () => {
    expect(getDetailLevel(0.8, [0.4, 0.8])).toBe('full');
    expect(getDetailLevel(1, [0.4, 0.8])).toBe('full');
  });
});
