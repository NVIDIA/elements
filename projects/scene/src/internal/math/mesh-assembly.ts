// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { PREPARATION_CHUNK_SIZE, runPreparationSync, visitChunks } from '../algorithms/chunk-traversal.js';
import type { PreparedRGBAModulation } from '../color/modulation.js';
import { isSafeCount, readInBounds } from '../structures/dense-array.js';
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
    const target = this.#allocate();
    const { chunkSize, indexChunkSize } = assemblyChunks(requestedChunkSize);
    let vertexOffset = 0,
      indexOffset = 0,
      pending = 0;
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
      if (part.vertexCount < chunkSize) writePartVertices(write, 0, part.vertexCount);
      else yield* visitChunks(part.vertexCount, chunkSize, (start, end) => writePartVertices(write, start, end));
      if (indexCount < indexChunkSize) writeIndices(write, 0, indexCount);
      else yield* visitChunks(indexCount, indexChunkSize, (start, end) => writeIndices(write, start, end));
      // Accumulate partial chunks across small parts so they also yield bounded work.
      pending += (part.vertexCount % chunkSize) + (indexCount % indexChunkSize);
      if (pending >= chunkSize) {
        pending = 0;
        yield;
      }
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

function assemblyChunks(requested: number) {
  const chunkSize = Math.min(requested, Number.MAX_SAFE_INTEGER);
  return { chunkSize, indexChunkSize: Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(chunkSize / 3) * 3) };
}

function validatePart(part: MeshAssemblyPart): void {
  if (!isSafeCount(part.vertexCount)) {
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
  if (!isSafeCount(span.offset) || !Number.isSafeInteger(span.stride) || (span.stride !== 0 && span.stride < width)) {
    throw new RangeError('Mesh attribute spans require a nonnegative offset and a zero or complete-record stride.');
  }
  const end = count === 0 ? span.offset : span.offset + (count - 1) * span.stride + width;
  if (!Number.isSafeInteger(end) || end > span.values.length) {
    throw new RangeError('Mesh attribute span exceeds its source storage.');
  }
}

function writePartVertices(write: MeshAssemblyWrite, start: number, end: number): void {
  const { part, target, transform, vertexOffset, onPositionOverflow } = write;
  const { positions, normals, colors, uvs, modulation } = part;
  for (let vertex = start; vertex < end; vertex += 1) {
    const destination = vertexOffset + vertex;
    const offset = destination * 3;
    transform.writePosition(positions.values, positions.offset + vertex * positions.stride, target.positions, offset);
    if (onPositionOverflow && !finitePosition(target.positions, offset)) onPositionOverflow();
    transform.writeNormal(normals.values, normals.offset + vertex * normals.stride, target.normals, offset);
    const from = colors.offset + vertex * colors.stride;
    if (modulation) modulation.writeColor(colors.values, from, target.colors, destination * 4);
    else
      for (let channel = 0; channel < 4; channel++)
        target.colors[destination * 4 + channel] = readInBounds(colors.values, from + channel);
    if (target.uvs && uvs) {
      const uv = uvs.offset + vertex * uvs.stride;
      target.uvs[destination * 2] = readInBounds(uvs.values, uv);
      target.uvs[destination * 2 + 1] = readInBounds(uvs.values, uv + 1);
    }
  }
}

function finitePosition(values: Float32Array, offset: number): boolean {
  return Number.isFinite(values[offset]) && Number.isFinite(values[offset + 1]) && Number.isFinite(values[offset + 2]);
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
