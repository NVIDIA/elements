// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { isSafeCount, readInBounds } from './dense-array.js';
import { assertRangeInterval } from './range-interval.js';

export interface ByteTransferSpan {
  readonly sourceOffset: number;
  readonly target: number;
  readonly targetOffset: number;
  readonly size: number;
}

// eslint-disable-next-line max-params -- @hotpath Numeric arguments avoid allocating a result object for every transfer.
type ByteTransferVisitor = (target: number, sourceOffset: number, targetOffset: number, size: number) => void;

interface IndexedSpan extends ByteTransferSpan {
  readonly end: number;
  readonly order: number;
  maximum: number;
}

/** Search by source offset and preserve caller order when spans wrap or overlap. */
export class ByteTransferIndex {
  readonly #spans: IndexedSpan[] = [];
  readonly #sorted: IndexedSpan[];

  get size(): number {
    return this.#spans.length;
  }

  constructor(spans: readonly ByteTransferSpan[]) {
    for (const { sourceOffset, target, targetOffset, size } of spans) {
      assertRangeInterval(sourceOffset, size);
      assertRangeInterval(targetOffset, size);
      if (!isSafeCount(target)) throw new RangeError('Transfer targets must be nonnegative safe integers.');
      if (!size) continue;
      const end = sourceOffset + size;
      this.#spans.push({ sourceOffset, target, targetOffset, size, end, order: this.size, maximum: end });
    }
    const ordered = this.#spans.every(
      (span, index, all) => index === 0 || readInBounds(all, index - 1).sourceOffset <= span.sourceOffset
    );
    this.#sorted = ordered ? this.#spans : this.#spans.toSorted((a, b) => a.sourceOffset - b.sourceOffset);
    let maximum = 0;
    for (const span of this.#sorted) {
      maximum = Math.max(maximum, span.end);
      span.maximum = maximum;
    }
  }

  /** Reports every overlap, including duplicate source bytes, without merging destination writes. */
  forEachIntersection(offset: number, size: number, visit: ByteTransferVisitor): void {
    assertRangeInterval(offset, size);
    if (!size || !this.size) return;
    const end = offset + size;
    const sorted = this.#sorted;
    if (coversAll(sorted, offset, end)) {
      for (const entry of this.#spans) visit(entry.target, entry.sourceOffset, entry.targetOffset, entry.size);
      return;
    }
    const first = firstOverlap(sorted, offset);
    const spans = sorted === this.#spans ? sorted : orderedMatches(sorted, first, end);
    for (let index = spans === sorted ? first : 0; index < spans.length; index++) {
      const entry = readInBounds(spans, index);
      if (entry.sourceOffset >= end) break;
      const start = Math.max(offset, entry.sourceOffset);
      const stop = Math.min(end, entry.end);
      if (start < stop) visit(entry.target, start, entry.targetOffset + (start - entry.sourceOffset), stop - start);
    }
  }
}

function coversAll(spans: IndexedSpan[], start: number, end: number) {
  return start <= readInBounds(spans, 0).sourceOffset && end >= readInBounds(spans, spans.length - 1).maximum;
}

function orderedMatches(spans: IndexedSpan[], first: number, end: number) {
  let last = first;
  while (last < spans.length && readInBounds(spans, last).sourceOffset < end) last++;
  return spans.slice(first, last).sort((a, b) => a.order - b.order);
}

/** A prefix maximum keeps earlier spans that extend beyond later spans. */
function firstOverlap(run: IndexedSpan[], offset: number) {
  let low = 0,
    high = run.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (readInBounds(run, middle).maximum <= offset) low = middle + 1;
    else high = middle;
  }
  return low;
}
