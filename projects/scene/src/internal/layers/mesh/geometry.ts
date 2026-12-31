// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { visitChunks, PREPARATION_CHUNK_SIZE, runPreparationSync } from '../../algorithms/chunk-traversal.js';
import type { SceneMeshGeometry } from './types.js';

export type MeshGeometryInput = { readonly [Field in keyof SceneMeshGeometry]-?: SceneMeshGeometry[Field] | null };

export const EMPTY_MESH_GEOMETRY: MeshGeometryInput = {
  positions: null,
  normals: null,
  uvs: null,
  colors: null,
  indices: null
};

/** Keep renderer state and publication history out of geometry snapshots. */
export function meshAttributes({ positions, normals, uvs, colors, indices }: MeshGeometryInput): MeshGeometryInput {
  return { positions, normals, uvs, colors, indices };
}

export const MESH_FLOAT_ATTRIBUTES = ['positions', 'normals', 'uvs', 'colors'] as const;
export const MESH_GEOMETRY_ATTRIBUTES = [...MESH_FLOAT_ATTRIBUTES, 'indices'] as const;
export const MESH_GEOMETRY_WIDTHS = { positions: 3, normals: 3, uvs: 2, colors: 4, indices: 1 } as const;

type MeshGeometryField = keyof MeshGeometryInput;

export function meshGeometryArrayType(field: MeshGeometryField): Float32ArrayConstructor | Uint32ArrayConstructor {
  return field === 'indices' ? Uint32Array : Float32Array;
}

export class MeshGeometryValidationError extends RangeError {
  readonly code = 'mesh-geometry';
  readonly field: MeshGeometryField | 'geometry';

  constructor(field: MeshGeometryField | 'geometry', message: string) {
    super(message);
    this.name = 'MeshGeometryValidationError';
    this.field = field;
  }
}

/**
 * Check a complete mesh input. The function intentionally does not copy the
 * arrays: separate validation from processing so the dynamic upload path
 * can avoid validating every frame.
 */
export function validateMeshGeometry(input: MeshGeometryInput): void {
  runPreparationSync(validateMeshGeometrySteps(input, Number.MAX_SAFE_INTEGER));
}

/** Validates complete geometry in bounded scalar ranges before preparation. */
export function* validateMeshGeometrySteps(
  input: MeshGeometryInput,
  chunkSize = PREPARATION_CHUNK_SIZE
): Generator<void> {
  const vertexCount = validateMeshGeometryShape(input);
  for (const field of MESH_GEOMETRY_ATTRIBUTES) {
    const values = input[field];
    if (!values) continue;
    yield* visitChunks(values.length, chunkSize, (start, end) => {
      validateMeshGeometryRange(field, values.subarray(start, end), vertexCount);
    });
  }
}

/** Checks metadata and array lengths without visiting or copying their contents. */
export function validateMeshGeometryShape(input: MeshGeometryInput): number {
  validateMeshGeometryArrayTypes(input);
  const { positions, indices, normals, uvs, colors } = input;
  if (positions === null) {
    assertMeshField(
      [normals, uvs, colors, indices].every(value => value === null),
      'geometry',
      'Optional mesh arrays require positions.'
    );
    return 0;
  }
  const vertexCount = positions.length / 3;
  assertMeshField(positions.length > 0, 'positions', 'Positions must not be empty.');
  assertMeshField(Number.isInteger(vertexCount), 'positions', 'Positions must contain xyz triples.');
  assertMeshField(
    indices !== null || vertexCount % 3 === 0,
    'positions',
    'Nonindexed positions must contain triangle triples.'
  );
  assertAttributeLength('normals', 'Normals must have three values per position.');
  assertAttributeLength('uvs', 'UVs must have two values per position.');
  assertAttributeLength('colors', 'Colors must have four values per position.');
  assertMeshField(indices === null || indices.length % 3 === 0, 'indices', 'Indices must contain triangle triples.');
  return vertexCount;

  function assertAttributeLength(field: 'normals' | 'uvs' | 'colors', message: string) {
    const values = input[field];
    if (values) assertMeshField(values.length === vertexCount * MESH_GEOMETRY_WIDTHS[field], field, message);
  }
}

/** Validates changed scalars when a valid snapshot already fixes array types, lengths, and topology. */
export function validateMeshGeometryRange(
  field: MeshGeometryField,
  values: Float32Array | Uint32Array,
  vertexCount: number
): void {
  if (field === 'indices') return validateIndexValues(values, vertexCount);
  for (let index = 0; index < values.length; index++) {
    if (!Number.isFinite(values[index])) {
      throw new MeshGeometryValidationError(field, `${field} must contain only finite values.`);
    }
  }
  if (field !== 'colors') return;
  for (let index = 0; index < values.length; index++) {
    const value = values[index] ?? NaN;
    if (value < 0 || value > 1) throw new MeshGeometryValidationError(field, 'Colors must be in the range 0..1.');
  }
}

/** Checks array types without visiting their contents. */
export function validateMeshGeometryArrayTypes(
  input: Readonly<Record<MeshGeometryField, unknown>>
): asserts input is MeshGeometryInput {
  for (const field of MESH_GEOMETRY_ATTRIBUTES) {
    const value = input[field];
    const type = meshGeometryArrayType(field);
    if (value !== null && !(value instanceof type)) {
      throw new TypeError(`${field} must be a ${type.name} or null.`);
    }
  }
}

function assertMeshField(valid: boolean, field: MeshGeometryValidationError['field'], message: string) {
  if (!valid) throw new MeshGeometryValidationError(field, message);
}

export function hasSameMeshTopology(previous: MeshGeometryInput, next: MeshGeometryInput): boolean {
  return (
    (previous.positions?.length ?? 0) === (next.positions?.length ?? 0) &&
    previous.uvs?.length === next.uvs?.length &&
    usesIndexedFlatNormals(previous) === usesIndexedFlatNormals(next) &&
    sameIndices(previous.indices, next.indices)
  );
}

function usesIndexedFlatNormals({ indices, normals }: MeshGeometryInput): boolean {
  return indices !== null && normals === null;
}

function sameIndices(previous: Uint32Array | null, next: Uint32Array | null): boolean {
  if (previous === next) return true;
  if (previous === null || next === null || previous.length !== next.length) return false;
  return previous.every((value, index) => value === next[index]);
}

function validateIndexValues(indices: ArrayLike<number>, vertexCount: number): void {
  for (let offset = 0; offset < indices.length; offset += 1) {
    if ((indices[offset] ?? vertexCount) >= vertexCount) {
      throw new MeshGeometryValidationError('indices', 'Every index must identify a position vertex.');
    }
  }
}
