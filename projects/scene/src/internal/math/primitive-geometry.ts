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

const ICOSAHEDRON_FACES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1]
];

const BASE: readonly [Vec3, Vec3, Vec3, Vec3] = [
  [-0.5, -0.5, -0.5],
  [0.5, -0.5, -0.5],
  [0.5, 0.5, -0.5],
  [-0.5, 0.5, -0.5]
];
const CUBE_CORNERS: readonly [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3] = [
  ...BASE,
  [-0.5, -0.5, 0.5],
  [0.5, -0.5, 0.5],
  [0.5, 0.5, 0.5],
  [-0.5, 0.5, 0.5]
];
const CUBE_FACES: readonly { normal: Vec3; corners: (0 | 1 | 2 | 3 | 4 | 5 | 6 | 7)[] }[] = [
  { normal: [1, 0, 0], corners: [1, 2, 6, 5] },
  { normal: [-1, 0, 0], corners: [3, 0, 4, 7] },
  { normal: [0, 1, 0], corners: [2, 3, 7, 6] },
  { normal: [0, -1, 0], corners: [0, 1, 5, 4] },
  { normal: [0, 0, 1], corners: [4, 5, 6, 7] },
  { normal: [0, 0, -1], corners: [3, 2, 1, 0] }
];
const PYRAMID_NORMAL = 1 / Math.sqrt(5);
const PYRAMID_SIDE_FACES: ReadonlyArray<{ readonly first: Vec3; readonly normal: Vec3; readonly second: Vec3 }> = [
  { first: BASE[0], second: BASE[1], normal: [0, -2 * PYRAMID_NORMAL, PYRAMID_NORMAL] },
  { first: BASE[1], second: BASE[2], normal: [2 * PYRAMID_NORMAL, 0, PYRAMID_NORMAL] },
  { first: BASE[2], second: BASE[3], normal: [0, 2 * PYRAMID_NORMAL, PYRAMID_NORMAL] },
  { first: BASE[3], second: BASE[0], normal: [-2 * PYRAMID_NORMAL, 0, PYRAMID_NORMAL] }
];
const PYRAMID_BOTTOM_CORNERS: readonly Vec3[] = [BASE[0], BASE[3], BASE[2], BASE[1]];

/** Shared marker/model primitive tessellators. Their bytes are marker-compatible. */
export function createPrimitiveGeometry(kind: PrimitiveKind): PrimitiveGeometry {
  const builder = new GeometryBuilder();
  switch (kind) {
    case 'arrow':
      appendCylinderSides(builder, { radius: 0.5, bottom: 0, top: 0.8 });
      appendCap(builder, { radius: 0.5, z: 0, normal: [0, 0, -1] });
      appendAnnulus(builder, { innerRadius: 0.5, outerRadius: 1, z: 0.8 });
      appendConeSides(builder, { radius: 1, bottom: 0.8, top: 1 });
      break;
    case 'cone':
    case 'cylinder':
      appendSolid(builder, kind);
      break;
    case 'cube':
      appendCube(builder);
      break;
    case 'pyramid':
      appendPyramid(builder);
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

function appendPyramid(builder: GeometryBuilder): void {
  const apex: Vec3 = [0, 0, 0.5];
  PYRAMID_SIDE_FACES.forEach(face => appendTriangleFace(builder, face, apex));
  const bottomStart = builder.vertexCount;
  PYRAMID_BOTTOM_CORNERS.forEach(corner => builder.vertex(corner, [0, 0, -1]));
  builder.quad(bottomStart);
}

function appendCube(builder: GeometryBuilder): void {
  for (const face of CUBE_FACES) {
    const start = builder.vertexCount;
    face.corners.forEach(corner => builder.vertex(CUBE_CORNERS[corner], face.normal));
    builder.quad(start);
  }
}

function appendSphere(builder: GeometryBuilder): void {
  const ratio = (1 + Math.sqrt(5)) / 2;
  const seedPositions: Vec3[] = [
    [-1, ratio, 0],
    [1, ratio, 0],
    [-1, -ratio, 0],
    [1, -ratio, 0],
    [0, -1, ratio],
    [0, 1, ratio],
    [0, -1, -ratio],
    [0, 1, -ratio],
    [ratio, 0, -1],
    [ratio, 0, 1],
    [-ratio, 0, -1],
    [-ratio, 0, 1]
  ];
  const positions = seedPositions.map(position => scaleToRadius(position, 0.5));
  let faces = ICOSAHEDRON_FACES.map(face => [...face] as [number, number, number]);
  for (let subdivision = 0; subdivision < 2; subdivision += 1) {
    faces = subdivideFaces(positions, faces);
  }
  positions.forEach(position => builder.vertex(position, scaleToRadius(position, 1)));
  faces.forEach(face => builder.triangle(...face));
}

function appendSolid(builder: GeometryBuilder, kind: 'cone' | 'cylinder'): void {
  const appendSides = kind === 'cone' ? appendConeSides : appendCylinderSides;
  appendSides(builder, { radius: 0.5, bottom: -0.5, top: 0.5 });
  appendCap(builder, { radius: 0.5, z: -0.5, normal: [0, 0, -1] });
  if (kind === 'cylinder') appendCap(builder, { radius: 0.5, z: 0.5, normal: [0, 0, 1] });
}

function appendCylinderSides(builder: GeometryBuilder, options: { radius: number; bottom: number; top: number }): void {
  const sideStart = builder.vertexCount;
  for (let segment = 0; segment < RADIAL_SEGMENTS; segment += 1) {
    const angle = (segment / RADIAL_SEGMENTS) * Math.PI * 2;
    const normal: Vec3 = [Math.cos(angle), Math.sin(angle), 0];
    builder.vertex([normal[0] * options.radius, normal[1] * options.radius, options.bottom], normal);
    builder.vertex([normal[0] * options.radius, normal[1] * options.radius, options.top], normal);
  }
  for (let segment = 0; segment < RADIAL_SEGMENTS; segment += 1) {
    const current = sideStart + segment * 2;
    const next = sideStart + ((segment + 1) % RADIAL_SEGMENTS) * 2;
    builder.triangle(current, next, next + 1);
    builder.triangle(current, next + 1, current + 1);
  }
}

function appendConeSides(builder: GeometryBuilder, options: { radius: number; bottom: number; top: number }): void {
  const apex: Vec3 = [0, 0, options.top];
  for (let segment = 0; segment < RADIAL_SEGMENTS; segment += 1) {
    const angle = (segment / RADIAL_SEGMENTS) * Math.PI * 2;
    const nextAngle = ((segment + 1) / RADIAL_SEGMENTS) * Math.PI * 2;
    const current: Vec3 = [Math.cos(angle) * options.radius, Math.sin(angle) * options.radius, options.bottom];
    const next: Vec3 = [Math.cos(nextAngle) * options.radius, Math.sin(nextAngle) * options.radius, options.bottom];
    appendTriangleFace(builder, { first: current, second: next, normal: triangleNormal(current, next, apex) }, apex);
  }
}

function appendAnnulus(
  builder: GeometryBuilder,
  options: { innerRadius: number; outerRadius: number; z: number }
): void {
  const normal: Vec3 = [0, 0, -1];
  const innerStart = appendRing(builder, { normal, radius: options.innerRadius, z: options.z });
  const outerStart = appendRing(builder, { normal, radius: options.outerRadius, z: options.z });
  for (let segment = 0; segment < RADIAL_SEGMENTS; segment += 1) {
    const inner = innerStart + segment;
    const nextInner = innerStart + ((segment + 1) % RADIAL_SEGMENTS);
    const outer = outerStart + segment;
    const nextOuter = outerStart + ((segment + 1) % RADIAL_SEGMENTS);
    builder.triangle(inner, nextOuter, outer);
    builder.triangle(inner, nextInner, nextOuter);
  }
}

function appendTriangleFace(
  builder: GeometryBuilder,
  face: { readonly first: Vec3; readonly normal: Vec3; readonly second: Vec3 },
  apex: Vec3
): void {
  const start = builder.vertexCount;
  builder.vertex(face.first, face.normal);
  builder.vertex(face.second, face.normal);
  builder.vertex(apex, face.normal);
  builder.triangle(start, start + 1, start + 2);
}

interface Ring {
  radius: number;
  z: number;
  normal: Vec3;
}

function appendRing(builder: GeometryBuilder, options: Ring): number {
  const ring = builder.vertexCount;
  for (let segment = 0; segment < RADIAL_SEGMENTS; segment += 1) {
    const angle = (segment / RADIAL_SEGMENTS) * Math.PI * 2;
    builder.vertex([Math.cos(angle) * options.radius, Math.sin(angle) * options.radius, options.z], options.normal);
  }
  return ring;
}

function appendCap(builder: GeometryBuilder, options: Ring): void {
  const center = builder.vertexCount;
  builder.vertex([0, 0, options.z], options.normal);
  const ring = appendRing(builder, options);
  for (let segment = 0; segment < RADIAL_SEGMENTS; segment += 1) {
    const current = ring + segment;
    const next = ring + ((segment + 1) % RADIAL_SEGMENTS);
    if (options.normal[2] > 0) {
      builder.triangle(center, current, next);
    } else {
      builder.triangle(center, next, current);
    }
  }
}

function subdivideFaces(positions: Vec3[], faces: Array<[number, number, number]>): Array<[number, number, number]> {
  const midpointCache = new Map<string, number>();
  const nextFaces: Array<[number, number, number]> = [];
  for (const [first, second, third] of faces) {
    const ab = getMidpoint({ positions, cache: midpointCache, left: first, right: second });
    const bc = getMidpoint({ positions, cache: midpointCache, left: second, right: third });
    const ca = getMidpoint({ positions, cache: midpointCache, left: third, right: first });
    nextFaces.push([first, ab, ca], [second, bc, ab], [third, ca, bc], [ab, bc, ca]);
  }
  return nextFaces;
}

function getMidpoint(options: { positions: Vec3[]; cache: Map<string, number>; left: number; right: number }): number {
  const key = options.left < options.right ? `${options.left}:${options.right}` : `${options.right}:${options.left}`;
  const cached = options.cache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const left = readInBounds(options.positions, options.left);
  const right = readInBounds(options.positions, options.right);
  const midpoint: Vec3 = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2];
  const index = options.positions.push(scaleToRadius(midpoint, 0.5)) - 1;
  options.cache.set(key, index);
  return index;
}

function scaleToRadius(vector: Vec3, radius: number): Vec3 {
  const length = Math.hypot(...vector);
  return [(vector[0] / length) * radius, (vector[1] / length) * radius, (vector[2] / length) * radius];
}

function triangleNormal(first: Vec3, second: Vec3, third: Vec3): Vec3 {
  const ab: Vec3 = [second[0] - first[0], second[1] - first[1], second[2] - first[2]];
  const ac: Vec3 = [third[0] - first[0], third[1] - first[1], third[2] - first[2]];
  return scaleToRadius(
    [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]],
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

  quad(start: number): void {
    this.triangle(start, start + 1, start + 2);
    this.triangle(start, start + 2, start + 3);
  }

  build(): PrimitiveGeometry {
    return {
      vertices: new Float32Array(this.#vertices),
      indices: new Uint32Array(this.#indices),
      triangleCount: this.#indices.length / 3
    };
  }
}
