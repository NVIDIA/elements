// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { scaledEnclosingRadius } from '../../math/bounds.js';
import { classifyAabbFrustum, type AabbBounds, type FrustumRelation } from '../../math/frustum.js';
import { multiplyMat4ValuesInto } from '../../math/mat4.js';
import type { Matrix4 } from '../../math/types.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import { getFieldOffset } from '../../records/layouts/define-layout.js';
import type { RecordPublicationRange } from '../../records/packed-record-source.js';
import { BoundsSegmentTree, readBound } from '../../structures/bounds-segment-tree.js';

const BLOCK_SIZE = 256;
const FACE_ALPHA_OFFSET = getFieldOffset(MARKER, 'color') + 3;
const OUTLINE_ALPHA_OFFSET = getFieldOffset(MARKER, 'outline-color') + 3;
const FLOATS_PER_RECORD = MARKER.stride / Float32Array.BYTES_PER_ELEMENT;

export interface MarkerBoundsSource {
  readonly bytes: Uint8Array;
  readonly floats: Float32Array | null;
  readonly view: DataView | null;
}

export type MarkerBounds = AabbBounds;

/**
 * Block-indexed local bounds for prefix queries and bounded partial updates. Each visible record contributes the
 * cube around its `scaledEnclosingRadius`, which stays conservative under any orientation.
 */
export class MarkerBoundsIndex {
  readonly #blocks: BoundsSegmentTree;
  readonly #scratch = new Float64Array(6);
  readonly #unitRadius: number;

  /** Takes the `unitScaleEnclosingRadius` of the primitive that every record scales, rotates, and positions. */
  constructor(unitRadius: number, blocks = new BoundsSegmentTree()) {
    this.#blocks = blocks;
    this.#unitRadius = unitRadius;
  }

  clone(): MarkerBoundsIndex {
    return new MarkerBoundsIndex(this.#unitRadius, this.#blocks.clone());
  }

  reset(recordCount: number): void {
    this.#blocks.reset(Math.ceil(recordCount / BLOCK_SIZE));
  }

  /** Includes a finite record position and its largest absolute scale, the inlined `scaledEnclosingRadius` input. */
  // eslint-disable-next-line max-params -- @hotpath This bulk scan avoids allocating one tuple per marker record.
  includeRecordValues(
    index: number,
    positionX: number,
    positionY: number,
    positionZ: number,
    largestScale: number
  ): void {
    const radius = this.#unitRadius * largestScale;
    this.#scratch[0] = positionX - radius;
    this.#scratch[1] = positionY - radius;
    this.#scratch[2] = positionZ - radius;
    this.#scratch[3] = positionX + radius;
    this.#scratch[4] = positionY + radius;
    this.#scratch[5] = positionZ + radius;
    this.#includeBounds(index);
  }

  #includeBounds(index: number): void {
    this.#blocks.include(Math.floor(index / BLOCK_SIZE), this.#scratch);
  }

  updateBlocks(
    options: MarkerBoundsSource & { readonly count: number; readonly recordCount: number; readonly start: number }
  ): void {
    if (options.count === 0) return;
    const firstBlock = Math.floor(options.start / BLOCK_SIZE);
    const endBlock = Math.ceil((options.start + options.count) / BLOCK_SIZE);
    this.#rebuildBlocks(options, firstBlock, endBlock);
  }

  /** Rebuilds every block touched by the normalized publication ranges once. */
  updateRanges(
    options: MarkerBoundsSource & { readonly ranges: readonly RecordPublicationRange[]; readonly recordCount: number }
  ): void {
    let nextBlock = 0;
    for (const { start, count } of options.ranges) {
      const firstBlock = Math.max(Math.floor(start / BLOCK_SIZE), nextBlock);
      const endBlock = Math.ceil((start + count) / BLOCK_SIZE);
      if (firstBlock >= endBlock) continue;
      this.#rebuildBlocks(options, firstBlock, endBlock);
      nextBlock = endBlock;
    }
  }

  #rebuildBlocks(
    options: MarkerBoundsSource & { readonly recordCount: number },
    firstBlock: number,
    endBlock: number
  ): void {
    this.#blocks.clear(firstBlock, endBlock);
    for (let block = firstBlock; block < endBlock; block++) {
      const bounds = this.#resetBounds();
      const end = Math.min(options.recordCount, (block + 1) * BLOCK_SIZE);
      for (let index = block * BLOCK_SIZE; index < end; index++) this.includeRecord(index, options, bounds);
      this.#blocks.include(block, bounds);
    }
  }

  getBounds(count: number, source: MarkerBoundsSource): MarkerBounds | null {
    const fullBlocks = Math.floor(count / BLOCK_SIZE);
    const bounds = this.#resetBounds();
    this.#blocks.extendPrefix(fullBlocks, bounds);
    for (let index = fullBlocks * BLOCK_SIZE; index < count; index++) this.includeRecord(index, source, bounds);
    return createBounds(bounds);
  }

  #resetBounds(): Float64Array {
    const bounds = this.#scratch;
    bounds[0] = bounds[1] = bounds[2] = Infinity;
    bounds[3] = bounds[4] = bounds[5] = -Infinity;
    return bounds;
  }

  /** Extend a block or prefix, or update the leaf for a single record. */
  includeRecord(index: number, source: MarkerBoundsSource, target?: Float64Array): void {
    const byteOffset = index * MARKER.stride;
    if (!recordIsVisible(source.bytes, byteOffset)) return;
    const floatOffset = index * FLOATS_PER_RECORD;
    const positionX = readFloat(source, floatOffset, byteOffset),
      positionY = readFloat(source, floatOffset + 1, byteOffset + 4),
      positionZ = readFloat(source, floatOffset + 2, byteOffset + 8);
    const radius = scaledEnclosingRadius(
      this.#unitRadius,
      readFloat(source, floatOffset + 7, byteOffset + 28),
      readFloat(source, floatOffset + 8, byteOffset + 32),
      readFloat(source, floatOffset + 9, byteOffset + 36)
    );
    if (!Number.isFinite(positionX + positionY + positionZ + radius)) return;
    const bounds = target ?? this.#resetBounds();
    bounds[0] = Math.min(readBound(bounds, 0), positionX - radius);
    bounds[1] = Math.min(readBound(bounds, 1), positionY - radius);
    bounds[2] = Math.min(readBound(bounds, 2), positionZ - radius);
    bounds[3] = Math.max(readBound(bounds, 3), positionX + radius);
    bounds[4] = Math.max(readBound(bounds, 4), positionY + radius);
    bounds[5] = Math.max(readBound(bounds, 5), positionZ + radius);
    if (!target) this.#includeBounds(index);
  }
}

/** Allocation-free local-AABB classification against a WebGPU clip-space frustum. */
export class MarkerBoundsClassifier {
  readonly #transform = new Float64Array(16);

  classify(bounds: MarkerBounds | null | undefined, viewProjection: Matrix4, frame: Matrix4): FrustumRelation {
    if (bounds === undefined) return 'intersecting';
    if (bounds === null) return 'outside';
    multiplyMat4ValuesInto(viewProjection, frame, this.#transform);
    return classifyAabbFrustum(bounds, this.#transform);
  }
}

function recordIsVisible(bytes: Uint8Array, byteOffset: number): boolean {
  return (bytes[byteOffset + FACE_ALPHA_OFFSET] ?? 0) > 0 || (bytes[byteOffset + OUTLINE_ALPHA_OFFSET] ?? 0) > 0;
}

function readFloat(source: MarkerBoundsSource, floatOffset: number, byteOffset: number): number {
  if (source.floats) return source.floats[floatOffset] ?? Number.NaN;
  return source.view?.getFloat32(byteOffset, true) ?? Number.NaN;
}

function createBounds(values: Float64Array): MarkerBounds | null {
  return Number.isFinite(readBound(values, 0))
    ? {
        maximumX: readBound(values, 3),
        maximumY: readBound(values, 4),
        maximumZ: readBound(values, 5),
        minimumX: readBound(values, 0),
        minimumY: readBound(values, 1),
        minimumZ: readBound(values, 2)
      }
    : null;
}
