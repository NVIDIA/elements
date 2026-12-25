// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export const boxCount = 10_000;

export type BoxDistribution = 'contiguous' | 'evenly spaced' | 'random';

export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

export function selectChangedBoxes(distribution: BoxDistribution, changes: number): number[] {
  if (distribution === 'random') {
    const random = seededRandom(0x86e11249);
    const indices = new Set<number>();
    while (indices.size < changes) indices.add(Math.floor(random() * boxCount));
    return [...indices];
  }
  const step = distribution === 'evenly spaced' ? boxCount / changes : 1;
  return Array.from({ length: changes }, (_, index) => index * step);
}
