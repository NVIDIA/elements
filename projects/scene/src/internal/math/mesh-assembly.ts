// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { visitChunks } from '../algorithms/chunk-traversal.js';
import type { PreparedRGBAModulation } from '../color/modulation.js';
import { PREPARATION_CHUNK_SIZE, runPreparationSync } from '../rendering/preparation.js';
import { readInBounds } from '../structures/dense-array.js';
import { PreparedAffineGeometryTransform } from './affine-transform.js';
import type { Matrix4 } from './types.js';

/** Attribute offsets and strides count numeric elements; a zero stride broadcasts one value. */
export interface MeshAttributeSpan {
  readonly values: ArrayLike<number>;
  readonly offset: number;
  readonly stride: number;
}

/** Checked vertex attributes and triangle indices borrowed for one assembly. */
export interface MeshAssemblyPart {
  readonly vertexCount: number;
  readonly positions: MeshAttributeSpan;
  readonly normals: MeshAttributeSpan;
  readonly colors: MeshAttributeSpan;
  readonly uvs?: MeshAttributeSpan;
  readonly indices: Uint32Array | null;
  readonly matrix: Matrix4;
  readonly modulation?: PreparedRGBAModulation;
}

interface AssembledMesh {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  readonly uvs?: Float32Array;
}

interface MeshAssemblyWrite {
  readonly part: MeshAssemblyPart;
  readonly target: AssembledMesh;
  readonly transform: PreparedAffineGeometryTransform;
  readonly vertexOffset: number;
  readonly indexOffset: number;
  readonly onPositionOverflow?: () => never;
}

/**
 * Plans an indexed mesh without allocating output arrays, then assembles independent planar storage.
 * Callers check byteLength against their resource budget before calling assemble. They validate
 * source values and index bounds, and keep borrowed parts, spans, and matrices unchanged between calls.
 * Assembly transforms positions and inverse-transpose normals, rebases indices, and reverses mirrored
 * triangles. Work and output storage are linear in vertex and index counts, with no per-vertex allocations.
 */
export class MeshAssembly {
  readonly vertexCount: number;
  readonly indexCount: number;
  readonly byteLength: number;
  readonly #parts: readonly MeshAssemblyPart[];
  readonly #includeUvs: boolean;

  constructor(parts: readonly MeshAssemblyPart[], options: { readonly includeUvs?: boolean } = {}) {
    this.#parts = parts;
    this.#includeUvs = options.includeUvs ?? false;
    let vertexCount = 0;
    let indexCount = 0;
    for (const part of parts) {
      validatePart(part);
      vertexCount += part.vertexCount;
      indexCount += part.indices?.length ?? part.vertexCount;
    }
    this.vertexCount = vertexCount;
    this.indexCount = indexCount;
    this.byteLength = (vertexCount * (this.#includeUvs ? 12 : 10) + indexCount) * Float32Array.BYTES_PER_ELEMENT;
  }

  /**
   * Creates fresh output arrays. Missing UV spans leave zero coordinates when includeUvs is true.
   * The optional overflow callback supplies the caller's error policy for nonfinite stored positions.
   * Without it, positions follow Float32 conversion. Matrices must support finite inverse-transpose normals.
   */
  assemble(options: { readonly onPositionOverflow?: () => never } = {}): AssembledMesh {
    return runPreparationSync(this.assembleSteps(options, Number.MAX_SAFE_INTEGER));
  }

  /** Assembles vertex and index ranges with bounded work between yields. */
  *assembleSteps(
    options: { readonly onPositionOverflow?: () => never } = {},
    requestedChunkSize = PREPARATION_CHUNK_SIZE
  ): Generator<void, AssembledMesh> {
    const target = this.#allocate(),
      chunkSize = Math.min(requestedChunkSize, Number.MAX_SAFE_INTEGER),
      indexChunkSize = Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(chunkSize / 3) * 3),
      schedule = { chunkSize, indexChunkSize, work: 0 };
    let vertexOffset = 0,
      indexOffset = 0;
    for (const part of this.#parts) {
      const write = {
        part,
        target,
        transform: new PreparedAffineGeometryTransform(part.matrix),
        vertexOffset,
        indexOffset,
        onPositionOverflow: options.onPositionOverflow
      };
      const indexCount = part.indices?.length ?? part.vertexCount;
      if (chunkSize === Number.MAX_SAFE_INTEGER) {
        if (part.vertexCount > 0) writePartVertices(write, 0, part.vertexCount);
        if (indexCount > 0) writeIndices(write, 0, indexCount);
      } else yield* writePartChunks(write, indexCount, schedule);
      vertexOffset += part.vertexCount;
      indexOffset += indexCount;
    }
    return target;
  }

  #allocate(): AssembledMesh {
    if (
      ![this.vertexCount, this.indexCount, this.byteLength].every(Number.isSafeInteger) ||
      this.vertexCount > 0xffff_ffff
    ) {
      throw new RangeError('Mesh assembly counts exceed the indexed allocation limit.');
    }
    return {
      positions: new Float32Array(this.vertexCount * 3),
      normals: new Float32Array(this.vertexCount * 3),
      colors: new Float32Array(this.vertexCount * 4),
      indices: new Uint32Array(this.indexCount),
      ...(this.#includeUvs ? { uvs: new Float32Array(this.vertexCount * 2) } : {})
    };
  }
}

function* writePartChunks(
  write: MeshAssemblyWrite,
  indexCount: number,
  schedule: { chunkSize: number; indexChunkSize: number; work: number }
): Generator<void> {
  const { chunkSize, indexChunkSize } = schedule;
  const { vertexCount } = write.part;
  yield* visitChunks(vertexCount, chunkSize, (start, end) => writePartVertices(write, start, end));
  yield* visitChunks(indexCount, indexChunkSize, (start, end) => writeIndices(write, start, end));
  schedule.work += (vertexCount % chunkSize) + (indexCount % indexChunkSize);
  if (schedule.work >= chunkSize) {
    schedule.work = 0;
    yield;
  }
}

function writePartVertices(write: MeshAssemblyWrite, start: number, end: number): void {
  const { part, target, vertexOffset } = write;
  writeVectors(write, start, end);
  writeColors(write, start, end);
  if (target.uvs && part.uvs) {
    copyAttribute(target.uvs, part.uvs, { start, end, width: 2, offset: vertexOffset * 2 });
  }
}

function validatePart(part: MeshAssemblyPart): void {
  if (!Number.isSafeInteger(part.vertexCount) || part.vertexCount < 0) {
    throw new RangeError('Mesh assembly vertex counts must be nonnegative safe integers.');
  }
  if ((part.indices?.length ?? part.vertexCount) % 3 !== 0) {
    throw new RangeError('Mesh assembly requires complete triangle triples.');
  }
  validateSpan(part.positions, 3, part.vertexCount);
  validateSpan(part.normals, 3, part.vertexCount);
  validateSpan(part.colors, 4, part.vertexCount);
  if (part.uvs) validateSpan(part.uvs, 2, part.vertexCount);
}

function validateSpan(span: MeshAttributeSpan, width: number, count: number): void {
  if (
    !Number.isSafeInteger(span.offset) ||
    span.offset < 0 ||
    !Number.isSafeInteger(span.stride) ||
    (span.stride !== 0 && span.stride < width)
  ) {
    throw new RangeError('Mesh attribute spans require a nonnegative offset and a zero or complete-record stride.');
  }
  const end = count === 0 ? span.offset : span.offset + (count - 1) * span.stride + width;
  if (!Number.isSafeInteger(end) || end > span.values.length) {
    throw new RangeError('Mesh attribute span exceeds its source storage.');
  }
}

function writeVectors(write: MeshAssemblyWrite, start: number, end: number): void {
  const { part, target, transform, vertexOffset, onPositionOverflow } = write;
  const { positions, normals } = part;
  for (let vertex = start; vertex < end; vertex += 1) {
    const offset = (vertexOffset + vertex) * 3;
    transform.writePosition(positions.values, positions.offset + vertex * positions.stride, target.positions, offset);
    if (
      onPositionOverflow &&
      (!Number.isFinite(target.positions[offset]) ||
        !Number.isFinite(target.positions[offset + 1]) ||
        !Number.isFinite(target.positions[offset + 2]))
    ) {
      onPositionOverflow();
    }
    transform.writeNormal(normals.values, normals.offset + vertex * normals.stride, target.normals, offset);
  }
}

function writeColors({ part, target, vertexOffset }: MeshAssemblyWrite, start: number, end: number): void {
  const { colors, modulation } = part;
  if (!modulation) {
    copyAttribute(target.colors, colors, { start, end, width: 4, offset: vertexOffset * 4 });
    return;
  }
  for (let vertex = start; vertex < end; vertex += 1) {
    modulation.writeColor(
      colors.values,
      colors.offset + vertex * colors.stride,
      target.colors,
      (vertexOffset + vertex) * 4
    );
  }
}

function copyAttribute(
  target: Float32Array,
  source: MeshAttributeSpan,
  options: { readonly start: number; readonly end: number; readonly width: number; readonly offset: number }
): void {
  const { start, end, width, offset } = options;
  for (let vertex = start; vertex < end; vertex += 1) {
    for (let component = 0; component < width; component += 1) {
      target[offset + vertex * width + component] = readInBounds(
        source.values,
        source.offset + vertex * source.stride + component
      );
    }
  }
}

function writeIndices(
  { part, target, transform, vertexOffset, indexOffset }: MeshAssemblyWrite,
  start: number,
  end: number
): void {
  const indices = part.indices;
  const second = transform.mirrored ? 2 : 1;
  const third = transform.mirrored ? 1 : 2;
  if (indices) {
    for (let index = start; index < end; index += 3) {
      target.indices[indexOffset + index] = vertexOffset + (indices[index] ?? 0);
      target.indices[indexOffset + index + 1] = vertexOffset + (indices[index + second] ?? 0);
      target.indices[indexOffset + index + 2] = vertexOffset + (indices[index + third] ?? 0);
    }
  } else {
    for (let index = start; index < end; index += 3) {
      target.indices[indexOffset + index] = vertexOffset + index;
      target.indices[indexOffset + index + 1] = vertexOffset + index + second;
      target.indices[indexOffset + index + 2] = vertexOffset + index + third;
    }
  }
}
