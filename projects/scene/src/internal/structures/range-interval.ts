// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export interface RangeInterval {
  offset: number;
  size: number;
}

/** Checks nonnegative integer bounds and their sum. */
export function assertRangeInterval(offset: number, size: number): void {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    !Number.isSafeInteger(offset + size)
  ) {
    throw new RangeError('Range offsets, sizes, and endpoints must be nonnegative safe integers.');
  }
}

/** Merges overlap and adjacency as intervals arrive in offset order. */
export function appendRange(ranges: RangeInterval[], range: Readonly<RangeInterval>): void {
  const previous = ranges[ranges.length - 1];
  const end = range.offset + range.size;
  if (previous && range.offset <= previous.offset + previous.size) {
    previous.size = Math.max(previous.offset + previous.size, end) - previous.offset;
  } else {
    ranges.push({ offset: range.offset, size: range.size });
  }
}

export function areRangesNormalized(ranges: readonly Readonly<RangeInterval>[]): boolean {
  let previousEnd = -1;
  for (const { offset, size } of ranges) {
    assertRangeInterval(offset, size);
    if (size === 0 || offset <= previousEnd) return false;
    previousEnd = offset + size;
  }
  return true;
}
