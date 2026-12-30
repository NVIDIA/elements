// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readFloat64 as readBound } from './dense-array.js';

const WIDTH = 6;

/**
 * Numeric AABB unions over indexed leaves. Bounds store minimum xyz followed by
 * maximum xyz. Empty leaves use positive minima and negative maxima at infinity.
 * Mutations rebuild affected ancestors together on the next prefix query.
 * Callers validate indices, prefix lengths, and six-component buffers.
 */
export class BoundsSegmentTree {
  #length = 0;
  #values = new Float64Array();
  #dirtyStart = Number.POSITIVE_INFINITY;
  #dirtyEnd = 0;

  clone(): BoundsSegmentTree {
    const clone = new BoundsSegmentTree();
    clone.#length = this.#length;
    clone.#values = this.#values.slice();
    clone.#dirtyStart = this.#dirtyStart;
    clone.#dirtyEnd = this.#dirtyEnd;
    return clone;
  }

  reset(length: number): void {
    if (!Number.isSafeInteger(length) || length < 0) {
      throw new RangeError('Bounds tree length must be a nonnegative safe integer.');
    }
    if (length !== this.#length) this.#values = new Float64Array(length * 2 * WIDTH);
    this.#length = length;
    this.#clearNodes(0, length * 2);
    this.#dirtyStart = Number.POSITIVE_INFINITY;
    this.#dirtyEnd = 0;
  }

  /** Includes one checked six-component bound in a checked leaf index. */
  include(index: number, bounds: Float64Array): void {
    extendBounds(this.#values, (this.#length + index) * WIDTH, bounds, 0);
    this.#markDirty(index, index + 1);
  }

  /** Clears a checked half-open range of leaves, allowing their bounds to shrink. */
  clear(start: number, end: number): void {
    if (start === end) return;
    this.#clearNodes(this.#length + start, this.#length + end);
    this.#markDirty(start, end);
  }

  /** Extends a caller-owned bound by the checked prefix without allocating a result. */
  extendPrefix(count: number, target: Float64Array): void {
    if (count === 0) return;
    this.#rebuild();
    let left = this.#length;
    let right = left + count;
    while (left < right) {
      if (left % 2 !== 0) extendBounds(target, 0, this.#values, left++ * WIDTH);
      if (right % 2 !== 0) extendBounds(target, 0, this.#values, --right * WIDTH);
      left = Math.floor(left / 2);
      right = Math.floor(right / 2);
    }
  }

  #markDirty(start: number, end: number): void {
    if (start >= this.#dirtyStart && end <= this.#dirtyEnd) return;
    if (end >= this.#dirtyStart && start <= this.#dirtyEnd) {
      this.#dirtyStart = Math.min(this.#dirtyStart, start);
      this.#dirtyEnd = Math.max(this.#dirtyEnd, end);
      return;
    }
    // Finish distant writes immediately. Consecutive edits still share one ancestor walk.
    this.#rebuild();
    this.#dirtyStart = start;
    this.#dirtyEnd = end;
  }

  #clearNodes(start: number, end: number): void {
    for (let node = start; node < end; node += 1) {
      const offset = node * WIDTH;
      this.#values.fill(Number.POSITIVE_INFINITY, offset, offset + 3);
      this.#values.fill(Number.NEGATIVE_INFINITY, offset + 3, offset + WIDTH);
    }
  }

  #rebuild(): void {
    if (this.#dirtyEnd === 0) return;
    let first = Math.floor((this.#length + this.#dirtyStart) / 2);
    let last = Math.floor((this.#length + this.#dirtyEnd - 1) / 2);
    while (first > 0) {
      rebuildNodes(this.#values, first, last);
      first = Math.floor(first / 2);
      last = Math.floor(last / 2);
    }
    this.#dirtyStart = Number.POSITIVE_INFINITY;
    this.#dirtyEnd = 0;
  }
}

// eslint-disable-next-line max-params -- @hotpath Scalar offsets avoid allocating views or wrappers for each tree node.
function extendBounds(target: Float64Array, to: number, source: Float64Array, from: number): void {
  target[to] = Math.min(readBound(target, to), readBound(source, from));
  target[to + 1] = Math.min(readBound(target, to + 1), readBound(source, from + 1));
  target[to + 2] = Math.min(readBound(target, to + 2), readBound(source, from + 2));
  target[to + 3] = Math.max(readBound(target, to + 3), readBound(source, from + 3));
  target[to + 4] = Math.max(readBound(target, to + 4), readBound(source, from + 4));
  target[to + 5] = Math.max(readBound(target, to + 5), readBound(source, from + 5));
}

function rebuildNodes(values: Float64Array, first: number, last: number): void {
  for (let node = last; node >= first; node -= 1) {
    const offset = node * WIDTH;
    const left = node * 2 * WIDTH;
    for (let axis = 0; axis < 3; axis += 1) {
      values[offset + axis] = Math.min(readBound(values, left + axis), readBound(values, left + WIDTH + axis));
      values[offset + axis + 3] = Math.max(
        readBound(values, left + axis + 3),
        readBound(values, left + WIDTH + axis + 3)
      );
    }
  }
}
