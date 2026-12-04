// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { chooseDetailsetDetail, parseDetailsetThresholds } from './detailset-policy.js';

describe('detailset semantic thresholds', () => {
  it('parses camera scale boundaries and rejects invalid pairs', () => {
    expect(parseDetailsetThresholds(' .25   .50 ')).toEqual([0.25, 0.5]);
    for (const value of ['', '0 1', '1 0.5', '0.1 0.1', '1 Infinity', 'NaN 1', '0.1 0.2 0.3']) {
      expect(parseDetailsetThresholds(value)).toEqual([0.25, 0.5]);
    }
  });

  it.each([
    [0.249999, 'overview'],
    [0.25, 'reduced'],
    [0.250001, 'reduced'],
    [0.499999, 'reduced'],
    [0.5, 'full'],
    [0.500001, 'full']
  ] as const)('classifies scale %s as %s at exact inclusive boundaries', (scale, level) => {
    expect(chooseDetailsetDetail(scale, [0.25, 0.5])).toBe(level);
  });
});
