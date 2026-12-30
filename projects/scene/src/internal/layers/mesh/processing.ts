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
type MeshCorePreparation = ProcessedMeshCore | Generator<void, ProcessedMeshCore>;

function hasPositions(input: IndexedFlatInput): input is PositionedMesh {
  return input.positions !== null;
}

/** Reuse a processed generation only when the caller has established identical topology. */
export function processMeshGeometry(
  input: IndexedFlatInput,
  previous?: ProcessedMeshGeometry
): ProcessedMeshGeometry | null {
  const core = processMeshCore(input, previous);
  if (!core) return null;
  const uploadColors =
    core.colors ??
    reusableUploadValues(core, previous, 'colors') ??
    runPreparationSync(buildDefaultColors(core.vertexCount, Number.MAX_SAFE_INTEGER));
  return completeGeometry(core, uploadColors, previous);
}

/** Builds geometry attributes without generating renderer-only upload defaults. */
export function processMeshCore(input: IndexedFlatInput, previous?: ProcessedMeshGeometry): ProcessedMeshCore | null {
  const work = meshCore(input, previous, Number.MAX_SAFE_INTEGER);
  return work && 'next' in work ? finishMeshCore(work) : work;
}

/** Builds only the geometry needed by consumers such as body assembly, with bounded yields. */
export function* processMeshCoreSteps(input: IndexedFlatInput): Generator<void, ProcessedMeshCore | null> {
  const work = meshCore(input, undefined);
  return work && 'next' in work ? yield* work : work;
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
  const work = meshCore(input, previous);
  if (!work) return null;
  const core = 'next' in work ? await resumePreparation(work, context) : work;
  if (!core) return undefined;
  const uploadColors =
    core.colors ??
    reusableUploadValues(core, previous, 'colors') ??
    (await resumePreparation(buildDefaultColors(core.vertexCount), context));
  if (!uploadColors) return undefined;
  const complete = completeGeometry(core, uploadColors, previous);
  return context.isCurrent() ? complete : undefined;
}

function meshCore(
  input: IndexedFlatInput,
  previous: ProcessedMeshGeometry | undefined,
  normalChunkLength?: number
): MeshCorePreparation | null {
  if (!hasPositions(input) || (!previous && input.positions.length === 0)) return null;
  if (input.normals !== null) return updatePlanarCore(input, input.normals, previous);
  if (input.indices !== null) return indexedFlatGeometry({ source: input, previous });
  return buildPlanarCore(input, previous, normalChunkLength);
}

function* buildPlanarCore(
  input: PositionedMesh,
  previous: ProcessedMeshGeometry | undefined,
  chunkLength?: number
): Generator<void, ProcessedMeshCore> {
  const normals = yield* buildFlatNormals(input.positions, chunkLength);
  return updatePlanarCore(input, normals, previous);
}

function updatePlanarCore(
  source: PositionedMesh,
  normals: Float32Array,
  previous?: ProcessedMeshGeometry
): ProcessedMeshCore {
  const { positions, colors, uvs } = source;
  return previous
    ? { ...previous, positions, normals, colors, uvs }
    : { positions, normals, colors, uvs, indices: source.indices, vertexCount: positions.length / 3 };
}

function finishMeshCore(builder: Generator<void, ProcessedMeshCore>): ProcessedMeshCore {
  // @hotpath A local drain preserves the indexed traversal's fast synchronous updates.
  let step = builder.next();
  while (!step.done) step = builder.next();
  return step.value;
}

function completeGeometry(
  core: ProcessedMeshCore,
  uploadColors: Float32Array,
  previous?: ProcessedMeshGeometry
): ProcessedMeshGeometry {
  const uploadUvs = core.uvs ?? reusableUploadValues(core, previous, 'uvs') ?? new Float32Array(core.vertexCount * 2);
  return { ...core, uploadColors, uploadUvs };
}

function reusableUploadValues(
  core: ProcessedMeshCore,
  previous: ProcessedMeshGeometry | undefined,
  attribute: 'colors' | 'uvs'
): Float32Array | undefined {
  if (!previous || previous.vertexCount !== core.vertexCount || previous[attribute] !== null) return undefined;
  return attribute === 'colors' ? previous.uploadColors : previous.uploadUvs;
}

function* buildDefaultColors(
  vertexCount: number,
  chunkSize = PREPARATION_CHUNK_SIZE
): Generator<void, Float32Array, void> {
  const length = vertexCount * 4;
  const values = new Float32Array(length);
  yield* visitChunks(length, chunkSize, (start, end) => values.fill(1, start, end));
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
