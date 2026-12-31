// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { assertChunkSize, runPreparationSync, visitChunks } from '../algorithms/chunk-traversal.js';
import { isSafeCount, readInBounds } from './dense-array.js';

/** Immutable reverse adjacency in compressed sparse row form; targets are occurrence indices. */
export class CompressedAdjacencyIndex {
  readonly #offsets: Uint32Array;
  readonly #targets: Uint32Array;

  private constructor(offsets: Uint32Array, targets: Uint32Array) {
    this.#offsets = offsets;
    this.#targets = targets;
  }

  static create(vertexCount: number, vertices: Uint32Array): CompressedAdjacencyIndex {
    return runPreparationSync(this.build(vertexCount, vertices, Number.MAX_SAFE_INTEGER));
  }

  /** Yields after bounded work so callers can schedule and cancel construction. */
  static *build(
    vertexCount: number,
    vertices: Uint32Array,
    chunkSize: number
  ): Generator<void, CompressedAdjacencyIndex> {
    if (!isSafeCount(vertexCount) || vertexCount >= 0xffff_ffff) {
      throw new RangeError('Adjacency vertex count must be a nonnegative 32-bit integer.');
    }
    assertChunkSize(chunkSize);
    const offsets = new Uint32Array(vertexCount + 1);
    yield* visitChunks(vertices.length, chunkSize, (start, end) => {
      for (let index = start; index < end; index++) {
        const vertex = readInBounds(vertices, index);
        if (vertex >= vertexCount) throw new RangeError('Adjacency vertices must be within capacity.');
        offsets[vertex] = readInBounds(offsets, vertex) + 1;
      }
    });
    yield* visitChunks(vertexCount, chunkSize, (start, end) => {
      for (let index = Math.max(1, start); index < end; index++)
        offsets[index] = readInBounds(offsets, index) + readInBounds(offsets, index - 1);
    });
    offsets[vertexCount] = vertices.length;
    // Scatter backwards so each exclusive end becomes its start, without a separate cursor table.
    const targets = new Uint32Array(vertices.length);
    yield* visitChunks(vertices.length, chunkSize, (start, end) => {
      for (let index = vertices.length - start - 1; index >= vertices.length - end; index--) {
        const vertex = readInBounds(vertices, index);
        const cursor = readInBounds(offsets, vertex) - 1;
        offsets[vertex] = cursor;
        targets[cursor] = index;
      }
    });
    return new CompressedAdjacencyIndex(offsets, targets);
  }

  /** Caller supplies a valid vertex index; offsets delimit its target occurrences. */
  start(vertex: number): number {
    return readInBounds(this.#offsets, vertex);
  }

  end(vertex: number): number {
    return readInBounds(this.#offsets, vertex + 1);
  }

  /** Caller supplies an offset between start and end. */
  target(offset: number): number {
    return readInBounds(this.#targets, offset);
  }
}
