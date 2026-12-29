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
import { indexedFlatGeometry, type IndexedFlatInput, type IndexedFlatState } from './indexed-flat.js';
import type { MeshGeometryUploadRange } from './render-data.js';

export interface ProcessedMeshGeometry {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array | null;
  readonly colors: Float32Array | null;
  /** Complete color data retained so the render callback never synthesizes defaults. */
  readonly uploadColors: Float32Array;
  /** Complete texture coordinates retained so the render callback never synthesizes defaults. */
  readonly uploadUvs: Float32Array;
  readonly indices: Uint32Array | null;
  readonly vertexCount: number;
  readonly indexedFlat?: IndexedFlatState;
  /** Expanded ranges for indexed flat geometry; an empty list means no GPU writes. */
  readonly geometryUploadRanges?: readonly MeshGeometryUploadRange[];
}

type ProcessedMeshCore = Omit<ProcessedMeshGeometry, 'uploadColors' | 'uploadUvs'>;
type PositionedMesh = IndexedFlatInput & { readonly positions: Float32Array };

function hasPositions(input: IndexedFlatInput): input is PositionedMesh {
  return input.positions !== null;
}

/** Build GPU-friendly arrays, expanding indexed geometry for flat normals. */
export function processMeshGeometry(input: IndexedFlatInput): ProcessedMeshGeometry | null {
  if (!hasPositions(input) || input.positions.length === 0) return null;
  if (input.normals === null && input.indices !== null) return processIndexedFlat(input);
  const normals = input.normals ?? runPreparationSync(buildFlatNormals(input.positions, Number.MAX_SAFE_INTEGER));
  return completeUploadValues(createPlanarCore(input, normals));
}

function createPlanarCore(input: PositionedMesh, normals: Float32Array): ProcessedMeshCore {
  const vertexCount = input.positions.length / 3;
  return {
    positions: input.positions,
    normals,
    uvs: input.uvs,
    colors: input.colors,
    indices: input.indices,
    vertexCount
  };
}

/** Builds generated mesh attributes in bounded tasks, or returns undefined after cancellation. */
export async function prepareMeshGeometry(
  input: IndexedFlatInput,
  context: PreparationContext
): Promise<ProcessedMeshGeometry | null | undefined> {
  if (!(await yieldPreparation(context))) return undefined;
  return continueMeshGeometryPreparation(input, context);
}

/**
 * Finishes mesh preparation after an enclosing task has already yielded.
 * This keeps compound preparations, such as CPU heightfields, in one task.
 */
export async function continueMeshGeometryPreparation(
  input: IndexedFlatInput,
  context: PreparationContext
): Promise<ProcessedMeshGeometry | null | undefined> {
  if (!hasPositions(input) || input.positions.length === 0) return null;
  if (input.normals === null && input.indices !== null) return prepareIndexedFlat({ source: input }, context);
  const normals = input.normals ?? (await resumePreparation(buildFlatNormals(input.positions), context));
  if (!normals) return undefined;
  return prepareUploadValues(createPlanarCore(input, normals), context);
}

/** Recompute flat normals against an already-known topology without validating it. */
export function updateFlatGeometry(
  source: IndexedFlatInput,
  previous: ProcessedMeshGeometry
): ProcessedMeshGeometry | null {
  if (!hasPositions(source)) return null;
  if (source.normals === null && source.indices !== null) return processIndexedFlat(source, previous);
  const normals = source.normals ?? runPreparationSync(buildFlatNormals(source.positions, Number.MAX_SAFE_INTEGER));
  return completeUploadValues(updatePlanarCore(previous, source, normals), previous);
}

/** Rebuilds generated attributes for a known topology without blocking a render callback. */
export async function prepareFlatGeometryUpdate(
  source: IndexedFlatInput,
  previous: ProcessedMeshGeometry,
  context: PreparationContext
): Promise<ProcessedMeshGeometry | null | undefined> {
  if (!(await yieldPreparation(context))) return undefined;
  if (!hasPositions(source)) return null;
  if (source.normals === null && source.indices !== null) {
    return prepareIndexedFlat({ source, previous }, context);
  }
  const normals = source.normals ?? (await resumePreparation(buildFlatNormals(source.positions), context));
  if (!normals) return undefined;
  return prepareUploadValues(updatePlanarCore(previous, source, normals), context, previous);
}

function updatePlanarCore(
  previous: ProcessedMeshGeometry,
  source: PositionedMesh,
  normals: Float32Array
): ProcessedMeshCore {
  return { ...previous, positions: source.positions, normals, colors: source.colors, uvs: source.uvs };
}

function processIndexedFlat(input: IndexedFlatInput, previous?: ProcessedMeshGeometry): ProcessedMeshGeometry {
  // @hotpath A local drain preserves the indexed traversal's fast synchronous updates.
  const builder = indexedFlatGeometry({ source: input, previous });
  let step = builder.next();
  while (!step.done) step = builder.next();
  return completeUploadValues(step.value, previous);
}

async function prepareIndexedFlat(
  options: Parameters<typeof indexedFlatGeometry>[0],
  context: PreparationContext
): Promise<ProcessedMeshGeometry | undefined> {
  const core = await resumePreparation(indexedFlatGeometry(options), context);
  return core ? prepareUploadValues(core, context, options.previous) : undefined;
}

function completeUploadValues(core: ProcessedMeshCore, previous?: ProcessedMeshGeometry): ProcessedMeshGeometry {
  const reusedColors = reusableUploadValues(core, previous, 'colors');
  const reusedUvs = reusableUploadValues(core, previous, 'uvs');
  return {
    ...core,
    uploadColors:
      core.colors ??
      reusedColors ??
      runPreparationSync(buildFilledValues(core.vertexCount * 4, 1, Number.MAX_SAFE_INTEGER)),
    uploadUvs: core.uvs ?? reusedUvs ?? new Float32Array(core.vertexCount * 2)
  };
}

async function prepareUploadValues(
  core: ProcessedMeshCore,
  context: PreparationContext,
  previous?: ProcessedMeshGeometry
): Promise<ProcessedMeshGeometry | undefined> {
  const reusedColors = reusableUploadValues(core, previous, 'colors');
  const uploadColors =
    core.colors ?? reusedColors ?? (await resumePreparation(buildFilledValues(core.vertexCount * 4, 1), context));
  if (!uploadColors) return undefined;
  const reusedUvs = reusableUploadValues(core, previous, 'uvs');
  const uploadUvs = core.uvs ?? reusedUvs ?? new Float32Array(core.vertexCount * 2);
  return context.isCurrent() ? { ...core, uploadColors, uploadUvs } : undefined;
}

function reusableUploadValues(
  core: ProcessedMeshCore,
  previous: ProcessedMeshGeometry | undefined,
  attribute: 'colors' | 'uvs'
): Float32Array | undefined {
  if (!previous || previous.vertexCount !== core.vertexCount || previous[attribute] !== null) return undefined;
  return attribute === 'colors' ? previous.uploadColors : previous.uploadUvs;
}

function* buildFilledValues(
  length: number,
  value: number,
  chunkSize = PREPARATION_CHUNK_SIZE
): Generator<void, Float32Array, void> {
  const values = new Float32Array(length);
  yield* visitChunks(length, chunkSize, (start, end) => values.fill(value, start, end));
  return values;
}

function* buildFlatNormals(
  positions: Float32Array,
  chunkLength = Math.ceil(PREPARATION_CHUNK_SIZE / 3) * 9
): Generator<void, Float32Array, void> {
  const normals = new Float32Array(positions.length);
  const geometry = { positions, normals };
  yield* visitChunks(positions.length, chunkLength, (start, end) => {
    for (let offset = start; offset < end; offset += 9) writeTriangleNormal(geometry, offset);
  });
  return normals;
}
