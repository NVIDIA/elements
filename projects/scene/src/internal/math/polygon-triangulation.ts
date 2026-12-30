// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ArrayBackedLinkedList } from '../structures/array-backed-linked-list.js';
import { readInBounds } from '../structures/dense-array.js';
import type { RectangleIndex } from '../structures/rectangle-index.js';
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
import { indexRingBoundary, PolygonFillQuery, segmentBounds } from './ring-query.js';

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
export function triangulatePolygon(outer: Ring, holes: readonly Ring[] = []): TriangulatedPolygon {
  const boundary = bridgeHoles(outer, holes);
  const fill = new PolygonFillQuery(outer, holes);
  const triangles = clipEars(boundary, fill);
  verifyTriangulation({ boundary, fill, triangles });
  return { boundary, triangles };
}

function bridgeHoles(outer: Ring, holes: readonly Ring[]): Ring {
  let boundary: Ring = outer.map(([x, y]) => [x, y]);
  const sorted = holes
    .map((hole, sourceIndex) => ({ hole, sourceIndex, vertexIndex: rightmostVertex(hole) }))
    .sort((left, right) => {
      const leftPoint = readInBounds(left.hole, left.vertexIndex);
      const rightPoint = readInBounds(right.hole, right.vertexIndex);
      return rightPoint[0] - leftPoint[0] || leftPoint[1] - rightPoint[1] || left.sourceIndex - right.sourceIndex;
    });
  for (const entry of sorted) boundary = bridgeHole(boundary, entry.hole, entry.vertexIndex);
  return boundary;
}

function rightmostVertex(ring: Ring): number {
  let selected = 0;
  for (let index = 1; index < ring.length; index += 1) {
    const point = readInBounds(ring, index);
    const current = readInBounds(ring, selected);
    if (point[0] > current[0] || (point[0] === current[0] && point[1] < current[1])) selected = index;
  }
  return selected;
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
    if (!nearest || x < nearest.point[0] || (x === nearest.point[0] && edge < nearest.edge)) {
      nearest = { edge, point: [x, origin[1]] };
    }
  }
  return nearest;
}

// eslint-disable-next-line complexity, max-statements -- @hotpath Ear clipping keeps stable indices and allocates no candidate wrappers.
function clipEars(boundary: Ring, fill: PolygonFillQuery): Array<[number, number, number]> {
  const remaining = new ArrayBackedLinkedList(boundary.length);
  const points = indexRingBoundary(boundary, 'points');
  const edges = indexRingBoundary(boundary, 'edges');
  const triangles: Array<[number, number, number]> = [];
  let current = remaining.first;
  let stalled = 0;
  // With no removal in one full rotation, every remaining candidate has failed.
  while (remaining.size > 3 && stalled < remaining.size) {
    const previous = remaining.previous(current);
    const next = remaining.next(current);
    const previousPoint = readInBounds(boundary, previous);
    const currentPoint = readInBounds(boundary, current);
    const nextPoint = readInBounds(boundary, next);
    const turn = orient2D(previousPoint, currentPoint, nextPoint);
    const degenerate =
      samePoint(previousPoint, currentPoint) ||
      samePoint(currentPoint, nextPoint) ||
      (turn === 0 && advancesBetween(previousPoint, currentPoint, nextPoint));
    const ear =
      !degenerate &&
      turn > 0 &&
      diagonalIsValid(previous, next, remaining, boundary, fill, edges) &&
      !triangleContainsActiveVertex(remaining, boundary, previous, current, next, points);
    if (degenerate || ear) {
      if (ear) triangles.push([previous, current, next]);
      const wasFirst = current === remaining.first;
      remaining.remove(current);
      points?.remove(current);
      edges?.remove(current);
      edges?.set(previous, ...segmentBounds(previousPoint, nextPoint));
      // Removing the first active vertex continues at the new first vertex.
      current = wasFirst ? remaining.first : previous;
      stalled = 0;
      continue;
    }
    current = next;
    stalled += 1;
  }
  triangles.push(finalTriangle(remaining, boundary));
  return triangles;
}

function finalTriangle(remaining: ArrayBackedLinkedList, boundary: Ring): [number, number, number] {
  if (remaining.size !== 3) throw new RangeError('Polygon triangulation stalled.');
  const first = remaining.first;
  const second = remaining.next(first);
  const third = remaining.next(second);
  if (
    first < 0 ||
    second < 0 ||
    third < 0 ||
    orient2D(readInBounds(boundary, first), readInBounds(boundary, second), readInBounds(boundary, third)) <= 0
  ) {
    throw new RangeError('Polygon triangulation produced previousPoint degenerate final triangle.');
  }
  return [first, second, third];
}

// eslint-disable-next-line max-params -- @hotpath Stable scalar indices avoid allocating one triangle wrapper per candidate.
function triangleContainsActiveVertex(
  remaining: ArrayBackedLinkedList,
  boundary: Ring,
  first: number,
  second: number,
  third: number,
  points: RectangleIndex | undefined
): boolean {
  const firstPoint = readInBounds(boundary, first);
  const secondPoint = readInBounds(boundary, second);
  const thirdPoint = readInBounds(boundary, third);
  // A triangle's own vertices cannot be in its strict interior.
  const inside = (index: number) =>
    pointInCounterclockwiseTriangle(readInBounds(boundary, index), firstPoint, secondPoint, thirdPoint);
  if (points)
    return points.some(
      Math.min(firstPoint[0], secondPoint[0], thirdPoint[0]),
      Math.min(firstPoint[1], secondPoint[1], thirdPoint[1]),
      Math.max(firstPoint[0], secondPoint[0], thirdPoint[0]),
      Math.max(firstPoint[1], secondPoint[1], thirdPoint[1]),
      inside
    );
  for (let index = remaining.next(third); index !== first; index = remaining.next(index)) {
    if (inside(index)) return true;
  }
  return false;
}

// eslint-disable-next-line max-params -- @hotpath Direct small-ring checks avoid allocating an index or an options object per diagonal candidate.
function diagonalIsValid(
  startIndex: number,
  endIndex: number,
  remaining: ArrayBackedLinkedList,
  boundary: Ring,
  fill: PolygonFillQuery,
  edges: RectangleIndex | undefined
): boolean {
  const start = readInBounds(boundary, startIndex);
  const end = readInBounds(boundary, endIndex);
  if (samePoint(start, end) || !fill.contains(midpoint(start, end))) return false;
  const conflicts = (first: number) => {
    const second = remaining.next(first);
    return (
      first !== startIndex &&
      second !== startIndex &&
      first !== endIndex &&
      second !== endIndex &&
      segmentsConflict(start, end, readInBounds(boundary, first), readInBounds(boundary, second))
    );
  };
  if (edges) return !edges.some(...segmentBounds(start, end), conflicts);
  // Adjacent edges share an endpoint with the diagonal.
  const stop = remaining.previous(startIndex);
  for (let index = remaining.next(endIndex); index !== stop; index = remaining.next(index)) {
    if (conflicts(index)) return false;
  }
  return true;
}

function verifyTriangulation({ boundary, triangles, fill }: TriangulatedPolygon & { fill: PolygonFillQuery }): void {
  const { outer, holes } = fill;
  const expectedArea =
    Math.abs(signedDoubleArea(outer)) / 2 -
    holes.reduce((area, hole) => area + Math.abs(signedDoubleArea(hole)) / 2, 0);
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
