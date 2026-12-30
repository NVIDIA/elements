// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { assertPointStorage, PreparedGridSampler } from '../../math/grid-sampling.js';
import { heightfieldSamples } from './compile.js';
import type { HeightfieldGrid } from './types.js';

/** Adapts one validated, layer-owned grid snapshot without copying its samples. */
export function prepareHeightfieldSampler(grid: Omit<HeightfieldGrid, 'colors'>): PreparedGridSampler {
  return new PreparedGridSampler(heightfieldSamples(grid), grid.origin);
}

/** Copies xyz points and replaces each in-bounds z with terrain height plus lift. */
export function drape(
  sampler: PreparedGridSampler | null,
  points: Float32Array,
  options: Parameters<PreparedGridSampler['writeHeights']>[1] = {}
): Float32Array {
  const { lift = 0 } = options;
  assertPointStorage(points, lift);
  const result = new Float32Array(points);
  sampler?.writeHeights(result, options);
  return result;
}
