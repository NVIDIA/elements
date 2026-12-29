// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { appendRange, areRangesNormalized, assertRangeInterval, type RangeInterval } from './range-interval.js';

export type { RangeInterval } from './range-interval.js';

/** Accumulates half-open integer intervals and merges them when read. */
export class RangeSet {
  #ranges: RangeInterval[] = [];

  add(offset: number, size: number): void {
    assertRangeInterval(offset, size);
    if (size > 0) this.#ranges.push({ offset, size });
  }

  /** Append a batch atomically so a rejected publication leaves prior history intact. */
  addAll(ranges: readonly RangeInterval[]): void {
    const start = this.#ranges.length;
    // Keep earlier batches intact so a failed append can roll back by truncating the array.
    let tail: RangeInterval | undefined;
    try {
      for (const { offset, size } of ranges) {
        assertRangeInterval(offset, size);
        if (size === 0) continue;
        if (tail && offset >= tail.offset && offset <= tail.offset + tail.size) {
          tail.size = Math.max(tail.size, offset + size - tail.offset);
        } else {
          tail = { offset, size };
          this.#ranges.push(tail);
        }
      }
    } catch (error) {
      this.#ranges.length = start;
      throw error;
    }
  }

  /** Returns independent, sorted intervals with overlaps and adjacency merged. */
  snapshot(): RangeInterval[] {
    this.#ranges.sort((left, right) => left.offset - right.offset);
    const merged: RangeInterval[] = [];
    for (const range of this.#ranges) appendRange(merged, range);
    return merged;
  }

  /** Returns a normalized snapshot and clears the accumulated intervals. */
  drain(): RangeInterval[] {
    const ranges = areRangesNormalized(this.#ranges) ? this.#ranges : this.snapshot();
    this.clear();
    return ranges;
  }

  /** Retains only the normalized union before accepting further edits. */
  compact(): void {
    this.#ranges = this.snapshot();
  }

  clear(): void {
    this.#ranges = [];
  }
}
