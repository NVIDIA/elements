// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { visitChunks } from '../../algorithms/chunk-traversal.js';
import { writeTriangleNormal } from '../../math/triangle-normal.js';
import {
  yieldPreparation,
  resumePreparation,
  runPreparationSync,
  PREPARATION_CHUNK_SIZE,
  type PreparationContext
} from '../../rendering/preparation.js';
import type { MeshGeometryInput } from './geometry.js';
import { indexedFlatGeometry, type IndexedFlatInput, type IndexedFlatState } from './indexed-flat.js';
import type { MeshGeometryUploadRange } from './render-data.js';

export interface ProcessedMeshGeometry extends MeshGeometryInput {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Complete color data retained so the render callback never synthesizes defaults. */
  readonly uploadColors: Float32Array;
  /** Complete texture coordinates retained so the render callback never synthesizes defaults. */
  readonly uploadUvs: Float32Array;
  readonly vertexCount: number;
  readonly indexedFlat?: IndexedFlatState;
  /** Expanded ranges for indexed flat geometry; an empty list means no GPU writes. */
  readonly geometryUploadRanges?: readonly MeshGeometryUploadRange[];
}

export type ProcessedMeshCore = Omit<ProcessedMeshGeometry, 'uploadColors' | 'uploadUvs'>;
/** Reuse a processed generation only when the caller has established identical topology. */
export function processMeshGeometry(
  input: IndexedFlatInput,
  previous?: ProcessedMeshGeometry
): ProcessedMeshGeometry | null {
  const core = runPreparationSync(processMeshCore(input, previous, Number.MAX_SAFE_INTEGER));
  if (!core) return null;
  const uploadColors =
    preferredUploadValues(core, previous, 'colors') ?? new Float32Array(core.vertexCount * 4).fill(1);
  return completeGeometry(core, uploadColors, previous);
}

/** Builds generated mesh attributes in bounded tasks, or returns undefined after cancellation. */
export async function prepareMeshGeometry(
  input: IndexedFlatInput,
  context: PreparationContext,
  previous?: ProcessedMeshGeometry
): Promise<ProcessedMeshGeometry | null | undefined> {
  if (!(await yieldPreparation(context))) return undefined;
  return continueMeshGeometryPreparation(input, context, previous);
}

/**
 * Finishes mesh preparation after an enclosing task has already yielded.
 * This keeps compound preparations, such as CPU heightfields, in one task.
 */
export async function continueMeshGeometryPreparation(
  input: IndexedFlatInput,
  context: PreparationContext,
  previous?: ProcessedMeshGeometry
): Promise<ProcessedMeshGeometry | null | undefined> {
  const core = await resumePreparation(processMeshCore(input, previous), context);
  if (!core) return core;
  const uploadColors =
    preferredUploadValues(core, previous, 'colors') ??
    (await resumePreparation(buildDefaultColors(core.vertexCount), context));
  if (!uploadColors) return undefined;
  const complete = completeGeometry(core, uploadColors, previous);
  return context.isCurrent() ? complete : undefined;
}

/** Body assembly consumes the same traversal without synthesizing renderer-only upload defaults. */
export function* processMeshCore(
  input: IndexedFlatInput,
  previous?: ProcessedMeshGeometry,
  chunkLength = Math.ceil(PREPARATION_CHUNK_SIZE / 3) * 9
): Generator<void, ProcessedMeshCore | null> {
  const { positions, colors, uvs, indices } = input;
  if (!positions || (!previous && positions.length === 0)) return null;
  let normals = input.normals;
  if (!normals) {
    if (indices) return yield* indexedFlatGeometry({ source: input, previous });
    normals = new Float32Array(positions.length);
    const geometry = { positions, normals };
    yield* visitChunks(positions.length, chunkLength, (start, end) => {
      for (let offset = start; offset < end; offset += 9) writeTriangleNormal(geometry, offset);
    });
  }
  return previous
    ? { ...previous, positions, normals, colors, uvs }
    : { positions, normals, colors, uvs, indices, vertexCount: positions.length / 3 };
}

function completeGeometry(
  core: ProcessedMeshCore,
  uploadColors: Float32Array,
  previous?: ProcessedMeshGeometry
): ProcessedMeshGeometry {
  const uploadUvs = preferredUploadValues(core, previous, 'uvs') ?? new Float32Array(core.vertexCount * 2);
  return { ...core, uploadColors, uploadUvs };
}

function preferredUploadValues(
  core: ProcessedMeshCore,
  previous: ProcessedMeshGeometry | undefined,
  attribute: 'colors' | 'uvs'
): Float32Array | undefined {
  if (core[attribute] !== null) return core[attribute];
  if (!previous || previous.vertexCount !== core.vertexCount || previous[attribute] !== null) return undefined;
  return attribute === 'colors' ? previous.uploadColors : previous.uploadUvs;
}

function* buildDefaultColors(vertexCount: number): Generator<void, Float32Array, void> {
  const values = new Float32Array(vertexCount * 4);
  yield* visitChunks(values.length, PREPARATION_CHUNK_SIZE, (start, end) => values.fill(1, start, end));
  return values;
}
