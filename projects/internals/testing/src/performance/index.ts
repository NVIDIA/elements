// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export { waitForAnimationFrames } from '../frames.js';

/** Returns nearest-rank percentiles without sorting the caller's samples in place. Empty samples have null statistics. */
export function summarizeSamples(values: readonly number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  const percentile = (fraction: number) => sorted[Math.ceil(sorted.length * fraction) - 1] ?? null;
  return {
    count: sorted.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    max: sorted.at(-1) ?? null
  };
}

export { buildSides, comparePairedLatency, comparePairedRates, pairRounds } from './comparison.js';
export type { BuildSide } from './comparison.js';
