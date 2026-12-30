// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { EMPTY_ALPHA_SUMMARY } from '../../color/alpha.js';
import { mergeRegions, publishSamples, visitUploadSpans } from './publication.js';

describe('heightfield sample rectangles', () => {
  it('coalesces distant edits without copying producer data in the gap', () => {
    const heights = new Float32Array(12);
    const grid = { columns: 4, rows: 3, spacing: 1, heights };
    const target = { grid: { ...grid, origin: [0, 0] as const, colors: null }, alphaSummary: EMPTY_ALPHA_SUMMARY };
    const producer = { ...grid, heights: new Float32Array(12).fill(NaN) };
    producer.heights[11] = 8;
    producer.heights[0] = 3;
    const first = publishSamples(target, producer, { column: 3, row: 2, width: 1, height: 1 });
    const last = publishSamples(target, producer, { column: 0, row: 0, width: 1, height: 1 });
    expect(mergeRegions(first.region, last.region)).toEqual({ column: 0, row: 0, width: 4, height: 3 });
    expect([...heights]).toEqual([3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8]);
  });

  it('limits writes for a tall strip without publishing adjacent samples', () => {
    const heights = new Float32Array(7 * 132);
    const grid = { columns: 7, rows: 132, spacing: 1, heights };
    const target = { grid: { ...grid, origin: [0, 0] as const, colors: null }, alphaSummary: EMPTY_ALPHA_SUMMARY };
    const producer = { ...grid, heights: new Float32Array(heights.length).fill(7) };
    const region = { column: 2, row: 1, width: 1, height: 130 };
    publishSamples(target, producer, region);
    const uploaded = new Float32Array(heights.length);
    let writes = 0;
    visitUploadSpans(grid.columns, region, (start, end) => {
      uploaded.set(heights.subarray(start, end), start);
      writes += 1;
    });
    expect(writes).toBeLessThanOrEqual(64);
    expect(uploaded).toEqual(heights);
    expect(heights.filter(value => value === 7)).toHaveLength(130);
  });
});
