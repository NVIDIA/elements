// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readInBounds } from '../structures/dense-array.js';
import { RectangleIndex, type RectangleBounds } from '../structures/rectangle-index.js';
import {
  classifyPointAgainstEdge,
  classifyPointInRing,
  type Point2,
  pointInPolygon,
  ringsIntersect,
  ringSelfIntersects,
  segmentsIntersect
} from './geometry-2d.js';

/** Small rings use direct scans to avoid index construction and query overhead. */
export const RING_INDEX_THRESHOLD = 128;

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
    ring.map((start, index) =>
      segmentBounds(start, kind === 'points' ? start : readInBounds(ring, (index + 1) % ring.length))
    )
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
      const end = readInBounds(this.ring, (index + 1) % this.ring.length);
      const relation = classifyPointAgainstEdge(point, start, end);
      if (relation === 'crossing') crossings += 1;
      return relation === 'boundary';
    });
    return boundary ? 'boundary' : crossings % 2 === 1 ? 'inside' : 'outside';
  }

  selfIntersects(): boolean {
    return this.#edges ? this.#intersects(undefined, this.#edges) : ringSelfIntersects(this.ring);
  }

  intersects(other: RingQuery): boolean {
    if (this.#edges) return this.#intersects(other, this.#edges);
    return other.#edges ? other.#intersects(this, other.#edges) : ringsIntersect(this.ring, other.ring);
  }

  #intersects(other: RingQuery | undefined, edges: RectangleIndex): boolean {
    const ring = other?.ring ?? this.ring;
    const limit = other ? ring.length : ring.length - 2;
    for (let index = 0; index < limit; index++) {
      const start = readInBounds(ring, index);
      const end = readInBounds(ring, (index + 1) % ring.length);
      const hit = edges.some(...segmentBounds(start, end), candidate => {
        if (!other && (candidate < index + 2 || (index === 0 && candidate === this.ring.length - 1))) return false;
        const first = readInBounds(this.ring, candidate);
        const second = readInBounds(this.ring, (candidate + 1) % this.ring.length);
        return segmentsIntersect(first, second, start, end);
      });
      if (hit) return true;
    }
    return false;
  }
}

/** Shares ring indices across diagonal membership and final triangle verification. */
export class PolygonFillQuery {
  readonly #outerQuery: RingQuery | undefined;
  readonly #holeQueries: readonly RingQuery[];

  constructor(
    readonly outer: readonly Point2[],
    readonly holes: readonly (readonly Point2[])[]
  ) {
    const indexed = outer.length >= RING_INDEX_THRESHOLD || holes.some(hole => hole.length >= RING_INDEX_THRESHOLD);
    this.#outerQuery = indexed ? new RingQuery(outer) : undefined;
    this.#holeQueries = indexed ? holes.map(hole => new RingQuery(hole)) : [];
  }

  contains(point: Point2): boolean {
    if (!this.#outerQuery) return pointInPolygon(point, this.outer, this.holes);
    return (
      this.#outerQuery.classify(point) === 'inside' &&
      this.#holeQueries.every(hole => hole.classify(point) === 'outside')
    );
  }
}
