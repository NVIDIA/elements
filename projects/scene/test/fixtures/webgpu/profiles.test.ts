// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';

import { profiles, resolveProfile } from './profiles.js';

describe('WebGPU workload profiles', () => {
  test('resolves each profile to its own definition with distinct operation names', () => {
    for (const profile of profiles) {
      expect(resolveProfile(profile.name)).toBe(profile);
      expect(profile.operations.length).toBeGreaterThan(0);
      expect(new Set<string>(profile.operations).size).toBe(profile.operations.length);
    }
  });

  test('uses the required profile only for a missing parameter', () => {
    expect(resolveProfile(null)).toBe(resolveProfile('required'));
    for (const name of ['', 'Required', 'missing']) {
      expect(() => resolveProfile(name)).toThrow(RangeError);
    }
  });
});
