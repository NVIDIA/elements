// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readInBounds } from '../structures/dense-array.js';
import { RectangleIndex, type RectangleBounds } from '../structures/rectangle-index.js';
import { classifyPointAgainstEdge, classifyPointInRing, type Point2, segmentsIntersect } from './geometry-2d.js';

/** Small rings use direct scans to avoid index construction and query overhead. */
export const RING_INDEX_THRESHOLD = 128;

function nextPoint(ring: Ring, index: number): Point2 {
  return readInBounds(ring, index + 1 === ring.length ? 0 : index + 1);
}

/** Inclusive bounds for one segment, including zero-length segments. */
export function segmentBounds(start: Point2, end: Point2): RectangleBounds {
  return [
    Math.min(start[0], end[0]),
    Math.min(start[1], end[1]),
    Math.max(start[0], end[0]),
    Math.max(start[1], end[1])
  ];
}

/** Builds an index only for rings long enough to amortize rectangle queries. */
export function indexRingBoundary(ring: readonly Point2[], kind: 'points' | 'edges'): RectangleIndex | undefined {
  if (ring.length < RING_INDEX_THRESHOLD) return undefined;
  return new RectangleIndex(
    ring.map((start, index) => segmentBounds(start, kind === 'points' ? start : nextPoint(ring, index)))
  );
}

/**
 * Repeated queries against an immutable ring. Bounds select candidates; the geometry
 * predicates keep exact JavaScript arithmetic, boundary rules, and winding behavior.
 * Callers keep ring coordinates unchanged for the query's lifetime.
 */
export class RingQuery {
  readonly #edges: RectangleIndex | undefined;

  constructor(readonly ring: readonly Point2[]) {
    this.#edges = indexRingBoundary(ring, 'edges');
  }

  classify(point: Point2): 'inside' | 'outside' | 'boundary' {
    if (!this.#edges) return classifyPointInRing(point, this.ring);
    let crossings = 0;
    // Use a full horizontal strip: rounded ray intersections need not lie within an edge's x bounds.
    const boundary = this.#edges.some(-Infinity, point[1], Infinity, point[1], index => {
      const start = readInBounds(this.ring, index);
      const end = nextPoint(this.ring, index);
      const relation = classifyPointAgainstEdge(point, start, end);
      if (relation === 'crossing') crossings += 1;
      return relation === 'boundary';
    });
    return boundary ? 'boundary' : crossings % 2 === 1 ? 'inside' : 'outside';
  }

  selfIntersects(): boolean {
    return this.#intersects();
  }

  intersects(other: RingQuery): boolean {
    if (!this.#edges && other.#edges) return other.intersects(this);
    return this.#intersects(other.ring);
  }

  /** Exclude adjacent edges and the seam only for self-intersections. */
  #intersects(other?: Ring): boolean {
    const left = this.ring;
    const right = other ?? left;
    const edges = this.#edges;
    for (let index = 0; index < right.length; index++) {
      const start = readInBounds(right, index);
      const end = nextPoint(right, index);
      const first = other ? 0 : index + 2;
      const limit = !other && index === 0 ? left.length - 1 : left.length;
      if (edges) {
        const hit = (slot: number) =>
          slot >= first &&
          slot < limit &&
          segmentsIntersect(readInBounds(left, slot), nextPoint(left, slot), start, end);
        if (edges.some(...segmentBounds(start, end), hit)) return true;
        continue;
      }
      for (let slot = first; slot < limit; slot++) {
        if (segmentsIntersect(readInBounds(left, slot), nextPoint(left, slot), start, end)) return true;
      }
    }
    return false;
  }
}

type Ring = readonly Point2[];

/** Shares boundary indices across validation, ear clipping and triangle verification. */
export class PolygonFillQuery {
  readonly outer: RingQuery;
  readonly holes: readonly RingQuery[];

  constructor(outer: Ring, holes: readonly Ring[] = []) {
    this.outer = new RingQuery(outer);
    this.holes = holes.map(hole => new RingQuery(hole));
  }

  contains(point: Point2): boolean {
    return this.outer.classify(point) === 'inside' && this.holes.every(hole => hole.classify(point) === 'outside');
  }
}
