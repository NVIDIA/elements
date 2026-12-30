// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ArrayBackedLinkedList } from '../structures/array-backed-linked-list.js';
import { readInBounds } from '../structures/dense-array.js';
import { isCollinearBetween, type Point2 } from './geometry-2d.js';

/**
 * Removes redundant collinear vertices from an open ring with finite coordinates.
 * Keeps reversals and survivor order, including the cyclic seam. Degenerate rings can shrink to two vertices.
 * Returns a new array retaining the original point objects; does not mutate the input.
 * Takes linear time and space: each removal queues at most its two remaining neighbors.
 */
export function removeCollinearVertices<T extends Point2>(points: readonly T[]): T[] {
  const first = firstCollinearVertex(points);
  if (first === -1) return points.slice();
  const remaining = new ArrayBackedLinkedList(points.length);
  // Earlier vertices already passed the initial scan. Revisit them only when a neighbor changes.
  const pending: number[] = [];
  const queued = new Uint8Array(points.length).fill(1, first);
  for (let head = first; head < points.length + pending.length && remaining.size >= 3; head += 1) {
    const index = head < points.length ? head : readInBounds(pending, head - points.length);
    queued[index] = 0;
    const previous = remaining.previous(index);
    const next = remaining.next(index);
    if (!isCollinearBetween(readInBounds(points, previous), readInBounds(points, index), readInBounds(points, next)))
      continue;
    remaining.remove(index);
    enqueue(previous, pending, queued);
    enqueue(next, pending, queued);
  }
  return points.filter((_, index) => remaining.next(index) !== -1);
}

function firstCollinearVertex(points: readonly Point2[]): number {
  if (points.length < 3) return -1;
  for (let index = 0; index < points.length; index += 1) {
    const previous = readInBounds(points, (index - 1 + points.length) % points.length);
    const next = readInBounds(points, (index + 1) % points.length);
    if (isCollinearBetween(previous, readInBounds(points, index), next)) return index;
  }
  return -1;
}

function enqueue(index: number, pending: number[], queued: Uint8Array): void {
  if (queued[index] !== 0) return;
  queued[index] = 1;
  pending.push(index);
}
