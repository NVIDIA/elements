// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readInBounds } from '../structures/dense-array.js';
import type { Vec3 } from './types.js';

export type ScenePrimitiveType = 'cone' | 'cube' | 'cylinder' | 'pyramid' | 'sphere';

/** Renderer-facing shorthand. */
export type PrimitiveKind = ScenePrimitiveType | 'arrow';

export interface PrimitiveGeometry {
  readonly vertices: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
}

const RADIAL_SEGMENTS = 32;

// The belt visits the upper ring in reverse, starting at the vertex across from lower[0].
const upper = [11, 5, 1, 7, 10];
const belt = [1, 5, 11, 10, 7];
const lower = [9, 4, 2, 6, 8];
const nextVertex = (ring: number[], index: number) => readInBounds(ring, (index + 1) % ring.length);
const ICOSAHEDRON_FACES: readonly Vec3[] = [
  ...upper.map((vertex, index): Vec3 => [0, vertex, nextVertex(upper, index)]),
  ...lower.map((vertex, index): Vec3 => [readInBounds(belt, index), nextVertex(belt, index), vertex]),
  ...lower.map((vertex, index): Vec3 => [3, vertex, nextVertex(lower, index)]),
  ...lower.map((vertex, index): Vec3 => [nextVertex(lower, index), vertex, nextVertex(belt, index)])
];

const BASE: readonly [Vec3, Vec3, Vec3, Vec3] = [
  [-0.5, -0.5, -0.5],
  [0.5, -0.5, -0.5],
  [0.5, 0.5, -0.5],
  [-0.5, 0.5, -0.5]
];
export const CUBE_CORNERS = [...BASE, ...BASE.map(([x, y]): Vec3 => [x, y, 0.5])];
const CUBE_FACES: readonly { normal: Vec3; corners: number[] }[] = [
  { normal: [1, 0, 0], corners: [1, 2, 6, 5] },
  { normal: [-1, 0, 0], corners: [3, 0, 4, 7] },
  { normal: [0, 1, 0], corners: [2, 3, 7, 6] },
  { normal: [0, -1, 0], corners: [0, 1, 5, 4] },
  { normal: [0, 0, 1], corners: [4, 5, 6, 7] },
  { normal: [0, 0, -1], corners: [3, 2, 1, 0] }
];
const RADIAL_DIRECTIONS = Array.from({ length: RADIAL_SEGMENTS + 1 }, (_, segment): Vec3 => {
  // Keep the seam at 2π for faceted cone normals.
  const angle = (segment / RADIAL_SEGMENTS) * Math.PI * 2;
  return [Math.cos(angle), Math.sin(angle), 0];
});

/** Shared marker/model primitive tessellators. Their bytes are marker-compatible. */
export function createPrimitiveGeometry(kind: PrimitiveKind): PrimitiveGeometry {
  const builder = new GeometryBuilder();
  switch (kind) {
    case 'arrow':
      builder.cylinder(0.5, 0, 0.8);
      builder.cap(0.5, 0);
      builder.cap(1, 0.8, { innerRadius: 0.5 });
      builder.cone(1, 0.8, 1);
      break;
    case 'cone':
    case 'cylinder':
      builder[kind](0.5, -0.5, 0.5);
      builder.cap(0.5, -0.5);
      if (kind === 'cylinder') builder.cap(0.5, 0.5, { up: true });
      break;
    case 'cube':
      for (const { corners, normal } of CUBE_FACES)
        builder.face(
          corners.map(index => readInBounds(CUBE_CORNERS, index)),
          normal
        );
      break;
    case 'pyramid':
      BASE.forEach((first, index) => builder.side(first, readInBounds(BASE, (index + 1) % 4), [0, 0, 0.5]));
      builder.face([BASE[0], BASE[3], BASE[2], BASE[1]], [0, 0, -1]);
      break;
    case 'sphere':
      appendSphere(builder);
      break;
    default: {
      const exhaustiveCheck: never = kind;
      throw new TypeError(`Unsupported primitive: ${exhaustiveCheck}`);
    }
  }
  return builder.build();
}

function appendSphere(builder: GeometryBuilder): void {
  const ratio = (1 + Math.sqrt(5)) / 2;
  // Cyclic coordinate permutations of the golden rectangles preserve vertex order.
  const rectangle: Vec3[] = [];
  for (const y of [ratio, -ratio]) for (const x of [-1, 1]) rectangle.push(scaleToRadius([x, y, 0], 0.5));
  const positions = [...rectangle];
  for (const [x, y] of rectangle) positions.push([0, x, y]);
  for (const [x, y] of rectangle) positions.push([y, 0, x]);
  let faces = ICOSAHEDRON_FACES;
  for (let subdivision = 0; subdivision < 2; subdivision++) faces = subdivideFaces(positions, faces);
  positions.forEach(position => builder.vertex(position, scaleToRadius(position, 1)));
  faces.forEach(face => builder.triangle(...face));
}

function subdivideFaces(positions: Vec3[], faces: typeof ICOSAHEDRON_FACES): typeof ICOSAHEDRON_FACES {
  const cache = new Map<number, number>();
  const stride = positions.length;
  function midpoint(first: number, second: number): number {
    const key = Math.min(first, second) * stride + Math.max(first, second);
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const a = readInBounds(positions, first);
    const b = readInBounds(positions, second);
    const sum: Vec3 = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const index = positions.push(scaleToRadius(sum, 0.5)) - 1;
    cache.set(key, index);
    return index;
  }

  const nextFaces: Vec3[] = [];
  for (const [first, second, third] of faces) {
    const ab = midpoint(first, second);
    const bc = midpoint(second, third);
    const ca = midpoint(third, first);
    nextFaces.push([first, ab, ca], [second, bc, ab], [third, ca, bc], [ab, bc, ca]);
  }
  return nextFaces;
}

function ringPoint(segment: number, radius: number, z: number): Vec3 {
  const [x, y] = readInBounds(RADIAL_DIRECTIONS, segment);
  return [x * radius, y * radius, z];
}

function scaleToRadius(vector: Vec3, radius: number): Vec3 {
  const length = Math.hypot(...vector);
  return [(vector[0] / length) * radius, (vector[1] / length) * radius, (vector[2] / length) * radius];
}

function triangleNormal(first: Vec3, second: Vec3, third: Vec3): Vec3 {
  const ab: Vec3 = [second[0] - first[0], second[1] - first[1], second[2] - first[2]];
  const ac: Vec3 = [third[0] - first[0], third[1] - first[1], third[2] - first[2]];
  return scaleToRadius(
    [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2] || 0, ab[0] * ac[1] - ab[1] * ac[0]],
    1
  );
}

class GeometryBuilder {
  readonly #indices: number[] = [];
  readonly #vertices: number[] = [];

  get vertexCount(): number {
    return this.#vertices.length / 6;
  }

  vertex(position: Vec3, normal: Vec3): void {
    this.#vertices.push(...position, ...normal);
  }

  triangle(first: number, second: number, third: number): void {
    this.#indices.push(first, second, third);
  }

  face(vertices: readonly Vec3[], normal: Vec3): void {
    const start = this.vertexCount;
    for (const vertex of vertices) this.vertex(vertex, normal);
    this.triangle(start, start + 1, start + 2);
    if (vertices.length === 4) this.triangle(start, start + 2, start + 3);
  }

  side(first: Vec3, second: Vec3, apex: Vec3): void {
    this.face([first, second, apex], triangleNormal(first, second, apex));
  }

  cylinder(radius: number, bottom: number, top: number): void {
    const start = this.vertexCount;
    for (let segment = 0; segment < RADIAL_SEGMENTS; segment++) {
      const normal = readInBounds(RADIAL_DIRECTIONS, segment);
      this.vertex(ringPoint(segment, radius, bottom), normal);
      this.vertex(ringPoint(segment, radius, top), normal);
      const current = start + segment * 2;
      const next = start + ((segment + 1) % RADIAL_SEGMENTS) * 2;
      this.triangle(current, next, next + 1);
      this.triangle(current, next + 1, current + 1);
    }
  }

  cone(radius: number, bottom: number, top: number): void {
    const apex: Vec3 = [0, 0, top];
    for (let segment = 0; segment < RADIAL_SEGMENTS; segment++) {
      this.side(ringPoint(segment, radius, bottom), ringPoint(segment + 1, radius, bottom), apex);
    }
  }

  cap(radius: number, z: number, { innerRadius, up }: { innerRadius?: number; up?: boolean } = {}): void {
    const normal: Vec3 = [0, 0, up ? 1 : -1];
    const center = this.vertexCount;
    if (innerRadius) {
      for (let segment = 0; segment < RADIAL_SEGMENTS; segment++)
        this.vertex(ringPoint(segment, innerRadius, z), normal);
    } else this.vertex([0, 0, z], normal);
    const ring = this.vertexCount;
    for (let segment = 0; segment < RADIAL_SEGMENTS; segment++) {
      this.vertex(ringPoint(segment, radius, z), normal);
      const next = (segment + 1) % RADIAL_SEGMENTS;
      const inner = innerRadius ? center + segment : center;
      if (up) this.triangle(inner, ring + segment, ring + next);
      else this.triangle(inner, ring + next, ring + segment);
      if (innerRadius) this.triangle(inner, center + next, ring + next);
    }
  }

  build(): PrimitiveGeometry {
    return {
      vertices: new Float32Array(this.#vertices),
      indices: new Uint32Array(this.#indices),
      triangleCount: this.#indices.length / 3
    };
  }
}
