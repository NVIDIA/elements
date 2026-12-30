// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** An xy pair. Callers validate finite coordinates before using the geometric predicates. */
export type Point2 = readonly [number, number];

function ringPoint(ring: readonly Point2[], index: number): Point2 {
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- @hotpath Ring traversal visits only populated point slots.
  return ring[index]!;
}

// These predicates use JavaScript arithmetic and exact zero comparisons.
// They do not apply a tolerance or use adaptive-precision arithmetic.

/** Returns the signed orientation determinant: positive for a counterclockwise turn. */
export function orient2D(first: Point2, second: Point2, third: Point2): number {
  return (second[0] - first[0]) * (third[1] - first[1]) - (second[1] - first[1]) * (third[0] - first[0]);
}

/** Returns twice the signed area of an open ring, positive for counterclockwise winding. */
export function signedDoubleArea(ring: readonly Point2[]): number {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const point = ringPoint(ring, index);
    const next = ringPoint(ring, index + 1 === ring.length ? 0 : index + 1);
    area += point[0] * next[1] - next[0] * point[1];
  }
  return area;
}

/** Compares coordinates exactly; missing points never compare equal. */
export function samePoint(left: Point2 | undefined, right: Point2 | undefined): boolean {
  return left !== undefined && right !== undefined && left[0] === right[0] && left[1] === right[1];
}

/** Tests collinearity and forward motion through point, including coincident coordinates. */
export function isCollinearBetween(previous: Point2, point: Point2, next: Point2): boolean {
  return orient2D(previous, point, next) === 0 && advancesBetween(previous, point, next);
}

/** Tests whether two adjacent collinear edges move in the same direction. */
export function advancesBetween(previous: Point2, point: Point2, next: Point2): boolean {
  const dot = (point[0] - previous[0]) * (next[0] - point[0]) + (point[1] - previous[1]) * (next[1] - point[1]);
  return dot >= 0;
}

/** Tests membership in a closed segment, including either endpoint and zero-length segments. */
export function pointOnSegment(point: Point2, start: Point2, end: Point2): boolean {
  return orient2D(start, end, point) === 0 && pointWithinSegmentBounds(point, start, end);
}

function pointWithinSegmentBounds(point: Point2, start: Point2, end: Point2): boolean {
  return (
    point[0] >= Math.min(start[0], end[0]) &&
    point[0] <= Math.max(start[0], end[0]) &&
    point[1] >= Math.min(start[1], end[1]) &&
    point[1] <= Math.max(start[1], end[1])
  );
}

/** Tests membership in a segment interior, excluding either endpoint. */
export function pointStrictlyOnSegment(point: Point2, start: Point2, end: Point2): boolean {
  return pointOnSegment(point, start, end) && !samePoint(point, start) && !samePoint(point, end);
}

/** Tests closed-segment intersection, including touching endpoints and collinear overlap. */
// eslint-disable-next-line complexity, max-params -- @hotpath Scalar endpoints avoid allocating segment wrappers.
export function segmentsIntersect(first: Point2, second: Point2, third: Point2, fourth: Point2): boolean {
  const abC = orient2D(first, second, third);
  const abD = orient2D(first, second, fourth);
  const cdA = orient2D(third, fourth, first);
  const cdB = orient2D(third, fourth, second);
  if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) {
    return true;
  }
  return (
    (abC === 0 && pointWithinSegmentBounds(third, first, second)) ||
    (abD === 0 && pointWithinSegmentBounds(fourth, first, second)) ||
    (cdA === 0 && pointWithinSegmentBounds(first, third, fourth)) ||
    (cdB === 0 && pointWithinSegmentBounds(second, third, fourth))
  );
}

/** Classifies a point against a simple ring, independently of winding, with an explicit boundary result. */
export function classifyPointInRing(point: Point2, ring: readonly Point2[]): 'boundary' | 'inside' | 'outside' {
  let inside = false;
  for (let index = 0; index < ring.length; index += 1) {
    const start = ringPoint(ring, index);
    const end = ringPoint(ring, index + 1 === ring.length ? 0 : index + 1);
    const relation = classifyPointAgainstEdge(point, start, end);
    if (relation === 'boundary') return 'boundary';
    if (relation === 'crossing') inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}

export function classifyPointAgainstEdge(point: Point2, start: Point2, end: Point2): 'boundary' | 'crossing' | 'miss' {
  if (point[1] < Math.min(start[1], end[1]) || point[1] > Math.max(start[1], end[1])) return 'miss';
  if (pointOnSegment(point, start, end)) return 'boundary';
  const x = rayIntersectionX(point, start, end);
  return x !== undefined && x > point[0] ? 'crossing' : 'miss';
}

/** Returns the horizontal ray's intersection with a nonhorizontal edge spanning the origin's y coordinate. */
export function rayIntersectionX(origin: Point2, start: Point2, end: Point2): number | undefined {
  if (start[1] > origin[1] === end[1] > origin[1]) return undefined;
  return start[0] + ((origin[1] - start[1]) * (end[0] - start[0])) / (end[1] - start[1]);
}

/** Tests the strict interior of a counterclockwise triangle; excludes its edges and vertices. */
// eslint-disable-next-line max-params -- @hotpath Scalar vertices avoid allocating triangle wrappers.
export function pointInCounterclockwiseTriangle(point: Point2, first: Point2, second: Point2, third: Point2): boolean {
  return orient2D(first, second, point) > 0 && orient2D(second, third, point) > 0 && orient2D(third, first, point) > 0;
}

/**
 * Tests crossings, T junctions, and partial collinear overlap for polygon diagonals.
 * Shared endpoint contacts and identical segments do not conflict, allowing doubled hole bridges.
 */
// eslint-disable-next-line complexity, max-params -- @hotpath This triangulation inner loop avoids allocating endpoint-pair wrappers.
export function segmentsConflict(first: Point2, second: Point2, third: Point2, fourth: Point2): boolean {
  if (!segmentsIntersect(first, second, third, fourth)) return false;
  if (samePoint(first, third) || samePoint(first, fourth) || samePoint(second, third) || samePoint(second, fourth)) {
    const collinear = orient2D(first, second, third) === 0 && orient2D(first, second, fourth) === 0;
    if (!collinear) return false;
    return (
      pointStrictlyOnSegment(third, first, second) ||
      pointStrictlyOnSegment(fourth, first, second) ||
      pointStrictlyOnSegment(first, third, fourth) ||
      pointStrictlyOnSegment(second, third, fourth)
    );
  }
  return true;
}

/** Tests intersections of nonadjacent ring edges; callers handle ring size and consecutive duplicates. */
export function ringSelfIntersects(ring: readonly Point2[]): boolean {
  return intersectEdges(ring, ring, true);
}

/** Tests closed-edge intersection between two rings, including touching or overlapping boundaries. */
export function ringsIntersect(left: readonly Point2[], right: readonly Point2[]): boolean {
  return intersectEdges(left, right, false);
}

function intersectEdges(left: readonly Point2[], right: readonly Point2[], self: boolean): boolean {
  for (let first = 0; first < left.length; first++) {
    const start = ringPoint(left, first);
    const end = ringPoint(left, (first + 1) % left.length);
    // Adjacent edges in the same ring always share a vertex, including the seam.
    const limit = self && first === 0 ? right.length - 1 : right.length;
    for (let second = self ? first + 2 : 0; second < limit; second++) {
      const next = second + 1 === right.length ? 0 : second + 1;
      if (segmentsIntersect(start, end, ringPoint(right, second), ringPoint(right, next))) return true;
    }
  }
  return false;
}

/** Tests strict polygon fill membership, excluding outer boundaries, holes, and hole boundaries. */
export function pointInPolygon(
  point: Point2,
  outer: readonly Point2[],
  holes: readonly (readonly Point2[])[] = []
): boolean {
  return (
    classifyPointInRing(point, outer) === 'inside' &&
    holes.every(hole => classifyPointInRing(point, hole) === 'outside')
  );
}
