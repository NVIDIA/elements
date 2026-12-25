// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { classifyAlpha, type AlphaSummary } from '../../color/alpha.js';
import { resolveSceneColor } from '../../color/color.js';
import type { SceneColor, RGBA } from '../../color/types.js';
import { composePreciseMat4 } from '../../math/mat4.js';
import { MeshAssembly, type MeshAssemblyPart } from '../../math/mesh-assembly.js';
import {
  createPrimitiveGeometry,
  type PrimitiveGeometry,
  type ScenePrimitiveType
} from '../../math/primitive-geometry.js';
import { resumePreparation, type PreparationContext } from '../../rendering/preparation.js';
import { MAX_GEOMETRY_BYTES as MAX_COMPILED_BYTES } from './limits.js';
import { normalizeBodyTransform } from './transform.js';
import type { SceneBodyTransform } from './types.js';

/** One unit primitive and its body-local transform and vertex tint. */
export interface BodyShape extends SceneBodyTransform {
  readonly color?: SceneColor;
  readonly type: ScenePrimitiveType;
}

/** The unit shapes that may compose a scene body. */
type BodyPrimitive = ScenePrimitiveType;
type BodyPrimitiveGeometry = PrimitiveGeometry;

/** Checked body input shared by direct, bulk, and declarative compilation. */
export interface NormalizedBodyShape extends Required<SceneBodyTransform> {
  readonly color: Readonly<RGBA>;
  readonly type: BodyShape['type'];
}

const MAX_UINT32 = 0xffff_ffff;
const MIN_SHAPE_BYTES = 24 * (3 + 3 + 4) * Float32Array.BYTES_PER_ELEMENT + 36 * Uint32Array.BYTES_PER_ELEMENT;
const MAX_SHAPE_COUNT = Math.floor(MAX_COMPILED_BYTES / MIN_SHAPE_BYTES);
const DEFAULT_COLOR = [1, 1, 1, 1] as const;
// Only the compiler reads these lazy templates; compiled arrays have separate ownership.
const primitiveGeometries = new Map<BodyPrimitive, BodyPrimitiveGeometry>();

/**
 * Returns the exact unit tessellation used by the corresponding marker layer.
 * The geometry stores interleaved xyz position and xyz normal vertex data.
 */
export function createBodyPrimitiveGeometry(type: BodyPrimitive): BodyPrimitiveGeometry {
  return createPrimitiveGeometry(type);
}

export function getBodyPrimitiveGeometry(type: BodyPrimitive): BodyPrimitiveGeometry {
  let geometry = primitiveGeometries.get(type);
  if (!geometry) {
    geometry = createBodyPrimitiveGeometry(type);
    primitiveGeometries.set(type, geometry);
  }
  return geometry;
}

/**
 * Compiles transformed, vertex-colored unit primitives into one indexed mesh.
 * The result is compatible with a scene mesh geometry snapshot.
 */
export function compileShapes(shapes: readonly BodyShape[]): {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
} {
  return compileNormalizedShapes(normalizeBodyShapes(shapes));
}

/** Validates raw producer input once, before geometry preparation or state publication. */
function normalizeBodyShapes(shapes: readonly BodyShape[]): NormalizedBodyShape[] {
  if (!Array.isArray(shapes)) throw new TypeError('shapes must be an array.');
  if (shapes.length > MAX_SHAPE_COUNT) throw new RangeError('body shapes exceed the compiled allocation limit.');
  return Array.from(shapes, (shape, index) => normalizeBodyShape(shape, `shapes[${index}]`));
}

/** Compiles already-normalized shapes without revisiting producer values. */
export function compileNormalizedShapes(shapes: readonly NormalizedBodyShape[]): ReturnType<typeof compileShapes> {
  if (shapes.length > MAX_SHAPE_COUNT) throw new RangeError('body shapes exceed the compiled allocation limit.');
  const assembly = new MeshAssembly(Array.from(shapes, prepareShape));
  validateAllocation(assembly);
  return assembly.assemble();
}

/** Prepares borrowed shape input in bounded tasks; callers keep it unchanged until settlement. */
export async function prepareBodyShapes(
  shapes: readonly BodyShape[],
  context: PreparationContext
): Promise<(ReturnType<typeof compileShapes> & { readonly alphaSummary: AlphaSummary }) | undefined> {
  if (shapes.length > MAX_SHAPE_COUNT) throw new RangeError('body shapes exceed the compiled allocation limit.');
  const plan = await resumePreparation(prepareShapeParts(shapes), context);
  if (!plan) return undefined;
  const assembly = new MeshAssembly(plan.parts);
  validateAllocation(assembly);
  const geometry = await resumePreparation(assembly.assembleSteps(), context);
  return geometry ? { ...geometry, alphaSummary: plan.alphaSummary } : undefined;
}

function* prepareShapeParts(
  shapes: readonly BodyShape[]
): Generator<void, { parts: MeshAssemblyPart[]; alphaSummary: AlphaSummary }> {
  const parts: MeshAssemblyPart[] = [];
  const alphaSummary = { zero: 0, partial: 0, opaque: 0 };
  let bytes = 0;
  for (let index = 0; index < shapes.length; index += 1) {
    const shape = normalizeBodyShape(shapes[index], `shapes[${index}]`);
    const part = prepareShape(shape);
    bytes += part.vertexCount * 40 + (part.indices?.byteLength ?? part.vertexCount * 4);
    if (bytes > MAX_COMPILED_BYTES) throw new RangeError('body shapes exceed the compiled allocation limit.');
    parts.push(part);
    alphaSummary[classifyAlpha(Math.fround(shape.color[3]), 1)] += part.vertexCount;
    if ((index + 1) % 64 === 0) yield;
  }
  return { parts, alphaSummary };
}

function prepareShape(shape: NormalizedBodyShape): MeshAssemblyPart {
  const source = getBodyPrimitiveGeometry(shape.type);
  return {
    positions: { values: source.vertices, offset: 0, stride: 6 },
    normals: { values: source.vertices, offset: 3, stride: 6 },
    colors: { values: shape.color, offset: 0, stride: 0 },
    indices: source.indices,
    vertexCount: source.vertices.length / 6,
    matrix: composePreciseMat4(shape.position, shape.orientation, shape.scale)
  };
}

export function normalizeBodyShape(shape: unknown, path: string): NormalizedBodyShape {
  if (!isBodyShapeObject(shape)) {
    throw new TypeError(`${path} must be an object.`);
  }
  if (!isBodyPrimitive(shape.type)) throw new TypeError(`${path}.type must name a supported primitive.`);
  const transform = normalizeBodyTransform(shape, path);
  const color = checkColor(shape.color ?? DEFAULT_COLOR, `${path}.color`);
  return { ...transform, color, type: shape.type };
}

function isBodyShapeObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBodyPrimitive(value: unknown): value is BodyShape['type'] {
  return value === 'cube' || value === 'sphere' || value === 'cylinder' || value === 'cone' || value === 'pyramid';
}

function checkColor(value: unknown, name: string): Readonly<RGBA> {
  try {
    return resolveSceneColor(value as SceneColor);
  } catch (error) {
    if (error instanceof TypeError) throw new TypeError(`${name} must be a supported Scene color.`, { cause: error });
    throw new RangeError(`${name} values must be finite and in the range 0..1.`, { cause: error });
  }
}

function validateAllocation(allocation: MeshAssembly): void {
  if (
    !Number.isSafeInteger(allocation.vertexCount) ||
    !Number.isSafeInteger(allocation.indexCount) ||
    allocation.vertexCount > MAX_UINT32
  ) {
    throw new RangeError('body shapes exceed the indexed-geometry limit.');
  }
  if (!Number.isSafeInteger(allocation.byteLength) || allocation.byteLength > MAX_COMPILED_BYTES) {
    throw new RangeError('body shapes exceed the compiled allocation limit.');
  }
}
