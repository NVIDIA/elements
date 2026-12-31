// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ArrayBackedLinkedList } from '../structures/array-backed-linked-list.js';
import { readInBounds } from '../structures/dense-array.js';
import {
  advancesBetween,
  orient2D,
  pointInCounterclockwiseTriangle,
  rayIntersectionX,
  type Point2 as Point,
  samePoint,
  segmentsConflict,
  signedDoubleArea
} from './geometry-2d.js';
import { indexRingBoundary, type PolygonFillQuery, segmentBounds } from './ring-query.js';

type Ring = readonly Point[];

interface TriangulatedPolygon {
  readonly boundary: Ring;
  readonly triangles: Array<[number, number, number]>;
}

/**
 * Bridges holes and clips ears in a normalized, validated polygon without GPU allocations.
 * Callers supply a simple counterclockwise outer ring and disjoint, unnested clockwise holes
 * strictly inside it. Keeps input coordinates unchanged and returns an independent bridged boundary.
 * Triangle indices refer to that boundary, which can include additional bridge vertices.
 * Verifies positive triangle areas, fill membership, and total fill area before returning.
 */
export function triangulatePolygon(fill: PolygonFillQuery): TriangulatedPolygon {
  const boundary = bridgeHoles(
    fill.outer.ring,
    fill.holes.map(hole => hole.ring)
  );
  const triangles = new ActiveRing(boundary, fill).clipEars();
  verifyTriangulation({ boundary, fill, triangles });
  return { boundary, triangles };
}

function bridgeHoles(outer: Ring, holes: readonly Ring[]): Ring {
  let boundary: Ring = outer.map(([x, y]) => [x, y]);
  const sorted = holes.map(rightmostVertex).sort((a, b) => compareVertices(a.point, b.point));
  for (const { hole, index } of sorted) boundary = bridgeHole(boundary, hole, index);
  return boundary;
}

// Stable sort preserves source order for equal bridge points.
function compareVertices(a: Point, b: Point): number {
  return b[0] - a[0] || a[1] - b[1];
}

function rightmostVertex(hole: Ring) {
  const index = hole.reduce(
    (best, point, slot) => (compareVertices(point, readInBounds(hole, best)) < 0 ? slot : best),
    0
  );
  return { hole, index, point: readInBounds(hole, index) };
}

function bridgeHole(boundary: Ring, hole: Ring, holeIndex: number): Ring {
  const holePoint = readInBounds(hole, holeIndex);
  const hit = findRayHit(boundary, holePoint);
  if (!hit) throw new RangeError('Polygon hole could not be bridged.');
  const next = (hit.edge + 1) % boundary.length;
  const atStart = samePoint(hit.point, readInBounds(boundary, hit.edge));
  const atEnd = !atStart && samePoint(hit.point, readInBounds(boundary, next));
  const split = atStart ? hit.edge : atEnd ? next : hit.edge + 1;
  const target = atStart || atEnd ? readInBounds(boundary, split) : hit.point;
  const holeLoop = Array.from(
    { length: hole.length },
    (_, offset) => [...readInBounds(hole, (holeIndex + offset) % hole.length)] as Point
  );
  return [
    ...boundary.slice(0, split),
    [...target],
    ...holeLoop,
    [...holePoint],
    [...target],
    ...boundary.slice(atStart || atEnd ? split + 1 : split)
  ];
}

function findRayHit(boundary: Ring, origin: Point): { edge: number; point: Point } | undefined {
  let nearest: { edge: number; point: Point } | undefined;
  for (let edge = 0; edge < boundary.length; edge += 1) {
    const start = readInBounds(boundary, edge);
    const end = readInBounds(boundary, (edge + 1) % boundary.length);
    const x = rayIntersectionX(origin, start, end);
    if (x === undefined || x <= origin[0]) continue;
    if (!nearest || x < nearest.point[0]) {
      nearest = { edge, point: [x, origin[1]] };
    }
  }
  return nearest;
}

class ActiveRing {
  readonly #remaining: ArrayBackedLinkedList;
  readonly #points;
  readonly #edges;

  constructor(
    readonly boundary: Ring,
    readonly fill: PolygonFillQuery
  ) {
    this.#remaining = new ArrayBackedLinkedList(boundary.length);
    this.#points = indexRingBoundary(boundary, 'points');
    this.#edges = indexRingBoundary(boundary, 'edges');
  }

  // eslint-disable-next-line complexity, max-statements -- @hotpath Ear clipping keeps stable indices and allocates no candidate wrappers.
  clipEars(): Array<[number, number, number]> {
    const remaining = this.#remaining;
    const triangles: Array<[number, number, number]> = [];
    let current = remaining.first;
    let stalled = 0;
    // With no removal in one full rotation, every remaining candidate has failed.
    while (remaining.size > 3 && stalled < remaining.size) {
      const previous = remaining.previous(current);
      const next = remaining.next(current);
      const previousPoint = this.#point(previous);
      const currentPoint = this.#point(current);
      const nextPoint = this.#point(next);
      const turn = orient2D(previousPoint, currentPoint, nextPoint);
      const degenerate =
        samePoint(previousPoint, currentPoint) ||
        samePoint(currentPoint, nextPoint) ||
        (turn === 0 && advancesBetween(previousPoint, currentPoint, nextPoint));
      const ear =
        !degenerate &&
        turn > 0 &&
        this.#diagonalIsValid(previous, next) &&
        !this.#triangleContainsActiveVertex(previous, current, next);
      if (degenerate || ear) {
        if (ear) triangles.push([previous, current, next]);
        const wasFirst = current === remaining.first;
        remaining.remove(current);
        this.#points?.remove(current);
        this.#edges?.remove(current);
        this.#edges?.set(previous, ...segmentBounds(previousPoint, nextPoint));
        // Removing the first active vertex continues at the new first vertex.
        current = wasFirst ? remaining.first : previous;
        stalled = 0;
        continue;
      }
      current = next;
      stalled += 1;
    }
    if (remaining.size !== 3) throw new RangeError('Polygon triangulation stalled.');
    const first = remaining.first;
    const second = remaining.next(first);
    const third = remaining.next(second);
    if (orient2D(this.#point(first), this.#point(second), this.#point(third)) <= 0) {
      throw new RangeError('Polygon triangulation produced a degenerate final triangle.');
    }
    triangles.push([first, second, third]);
    return triangles;
  }

  #point(index: number) {
    return readInBounds(this.boundary, index);
  }

  #triangleContainsActiveVertex(first: number, second: number, third: number): boolean {
    const remaining = this.#remaining;
    const a = this.#point(first),
      b = this.#point(second),
      last = this.#point(third);
    // A triangle's own vertices cannot be in its strict interior.
    const inside = (index: number) => pointInCounterclockwiseTriangle(this.#point(index), a, b, last);
    if (this.#points)
      return this.#points.some(
        Math.min(a[0], b[0], last[0]),
        Math.min(a[1], b[1], last[1]),
        Math.max(a[0], b[0], last[0]),
        Math.max(a[1], b[1], last[1]),
        inside
      );
    for (let index = remaining.next(third); index !== first; index = remaining.next(index)) {
      if (inside(index)) return true;
    }
    return false;
  }

  #diagonalIsValid(startIndex: number, endIndex: number): boolean {
    const remaining = this.#remaining;
    const start = this.#point(startIndex);
    const end = this.#point(endIndex);
    if (samePoint(start, end) || !this.fill.contains(midpoint(start, end))) return false;
    if (this.#edges)
      return !this.#edges.some(...segmentBounds(start, end), first => {
        const second = remaining.next(first);
        return (
          first !== startIndex &&
          second !== startIndex &&
          first !== endIndex &&
          second !== endIndex &&
          segmentsConflict(start, end, this.#point(first), this.#point(second))
        );
      });
    // Adjacent edges share an endpoint with the diagonal.
    const stop = remaining.previous(startIndex);
    for (let index = remaining.next(endIndex); index !== stop; index = remaining.next(index)) {
      if (segmentsConflict(start, end, this.#point(index), this.#point(remaining.next(index)))) return false;
    }
    return true;
  }
}

function verifyTriangulation({ boundary, triangles, fill }: TriangulatedPolygon & { fill: PolygonFillQuery }): void {
  const { outer, holes } = fill;
  const expectedArea =
    Math.abs(signedDoubleArea(outer.ring)) / 2 -
    holes.reduce((area, hole) => area + Math.abs(signedDoubleArea(hole.ring)) / 2, 0);
  let triangleArea = 0;
  for (const [first, second, third] of triangles) {
    const firstPoint = readInBounds(boundary, first);
    const secondPoint = readInBounds(boundary, second);
    const thirdPoint = readInBounds(boundary, third);
    const area = orient2D(firstPoint, secondPoint, thirdPoint) / 2;
    if (!(area > 0) || !fill.contains(centroid(firstPoint, secondPoint, thirdPoint))) {
      throw new RangeError('Polygon triangulation produced an invalid triangle.');
    }
    triangleArea += area;
  }
  const tolerance = Math.max(1, expectedArea) * 1e-9;
  if (Math.abs(triangleArea - expectedArea) > tolerance) {
    throw new RangeError('Polygon triangulation area does not match the polygon fill.');
  }
}

function midpoint(first: Point, second: Point): Point {
  return [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2];
}

function centroid(first: Point, second: Point, third: Point): Point {
  return [(first[0] + second[0] + third[0]) / 3, (first[1] + second[1] + third[1]) / 3];
}
