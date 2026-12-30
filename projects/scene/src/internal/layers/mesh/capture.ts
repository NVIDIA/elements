// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { EMPTY_ALPHA_SUMMARY, mergeAlphaSummaries, summarizeRGBAAlpha, type AlphaSummary } from '../../color/alpha.js';
import { assertSynchronousCapture, copySnapshot, tryCaptureSnapshot } from '../../rendering/capture.js';
import { runPreparation, type PreparationContext } from '../../rendering/preparation.js';
import { MAX_GEOMETRY_BYTES } from '../body/limits.js';
import {
  EMPTY_MESH_GEOMETRY,
  MESH_GEOMETRY_ATTRIBUTES,
  meshGeometryArrayType,
  validateMeshGeometry,
  validateMeshGeometryArrayTypes,
  validateMeshGeometryRange,
  validateMeshGeometryShape,
  type MeshGeometryInput
} from './geometry.js';

export interface CapturedMeshGeometry {
  readonly geometry: MeshGeometryInput;
  readonly alphaSummary: AlphaSummary;
}

/** Captures a synchronous replacement, retaining typed arrays that later publications can repair. */
export function captureMeshGeometryReplacement(input: unknown): {
  readonly geometry: MeshGeometryInput;
  readonly invalid: boolean;
} {
  const { snapshot, invalid } = tryCaptureSnapshot(input, copyMeshGeometry, { validate: validateMeshGeometry });
  return { geometry: snapshot ?? EMPTY_MESH_GEOMETRY, invalid };
}

function copyMeshGeometry(input: unknown): MeshGeometryInput {
  const geometry = readMeshGeometry(input);
  assertSynchronousCapture(meshGeometryScalarCount(geometry), 'geometry');
  const captured = { ...geometry };
  for (const field of MESH_GEOMETRY_ATTRIBUTES) {
    const values = geometry[field];
    if (values !== null) {
      const ArrayType = meshGeometryArrayType(field);
      Reflect.set(captured, field, new ArrayType(values));
    }
  }
  return captured;
}

function readMeshGeometry(input: unknown): MeshGeometryInput {
  if (typeof input !== 'object' || input === null) throw new TypeError('Mesh geometry must be an object.');
  const geometry: Record<keyof MeshGeometryInput, unknown> = {
    colors: Reflect.get(input, 'colors') ?? null,
    indices: Reflect.get(input, 'indices') ?? null,
    normals: Reflect.get(input, 'normals') ?? null,
    positions: Reflect.get(input, 'positions'),
    uvs: Reflect.get(input, 'uvs') ?? null
  };
  validateMeshGeometryArrayTypes(geometry);
  return geometry;
}

function validateAllocation(geometry: MeshGeometryInput): void {
  const vertexCount = geometry.positions === null ? 0 : geometry.positions.length / 3;
  const vertices = geometry.indices && !geometry.normals ? geometry.indices.length : vertexCount;
  const preparedBytes =
    vertices * (6 + (geometry.colors ? 4 : 0) + (geometry.uvs ? 2 : 0)) * 4 + (geometry.indices?.byteLength ?? 0);
  if (meshGeometryScalarCount(geometry) * 4 > MAX_GEOMETRY_BYTES || preparedBytes > MAX_GEOMETRY_BYTES) {
    throw new RangeError('Mesh geometry exceeds the 256 MiB allocation limit.');
  }
}

export function meshGeometryScalarCount(geometry: MeshGeometryInput): number {
  let count = 0;
  for (const field of MESH_GEOMETRY_ATTRIBUTES) count += geometry[field]?.length ?? 0;
  return count;
}

export function prepareMeshGeometryCapture(
  input: unknown,
  context: PreparationContext
): Promise<CapturedMeshGeometry | undefined> {
  const geometry = readMeshGeometry(input);
  validateAllocation(geometry);
  validateMeshGeometryShape(geometry);
  return runPreparation(captureGeometry(geometry), context);
}

function* captureGeometry(input: MeshGeometryInput): Generator<void, CapturedMeshGeometry> {
  const vertexCount = (input.positions?.length ?? 0) / 3;
  let alphaSummary = EMPTY_ALPHA_SUMMARY;
  const captured = { ...input };
  for (const field of MESH_GEOMETRY_ATTRIBUTES) {
    const source = input[field];
    if (!source) continue;
    const ArrayType = meshGeometryArrayType(field);
    const snapshot = yield* copySnapshot(source, new ArrayType(source.length), values => {
      validateMeshGeometryRange(field, values, vertexCount);
      if (field === 'colors' && values instanceof Float32Array)
        alphaSummary = mergeAlphaSummaries(alphaSummary, summarizeRGBAAlpha(values));
    });
    Reflect.set(captured, field, snapshot);
    if (field !== 'indices') yield;
  }
  return { geometry: captured, alphaSummary };
}
