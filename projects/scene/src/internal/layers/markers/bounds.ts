// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { scaledEnclosingRadius } from '../../math/bounds.js';
import { classifyAabbFrustum, type AabbBounds, type FrustumRelation } from '../../math/frustum.js';
import { multiplyMat4ValuesInto } from '../../math/mat4.js';
import type { Matrix4 } from '../../math/types.js';
import { MARKER, markerOffset } from '../../records/layouts/built-ins.js';
import type { RecordPublicationRange } from '../../records/packed-record-source.js';
import { BoundsSegmentTree } from '../../structures/bounds-segment-tree.js';
import { readFloat64 as readBound } from '../../structures/dense-array.js';

const BLOCK_SIZE = 256;
const FACE_ALPHA_OFFSET = markerOffset.color + 3;
const OUTLINE_ALPHA_OFFSET = markerOffset['outline-color'] + 3;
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
    this.#blocks.reset(Math.floor(recordCount / BLOCK_SIZE));
  }

  /** Rebuilds every block touched by the normalized publication ranges once. */
  updateRanges(view: DataView, ranges: readonly RecordPublicationRange[], recordCount: number): void {
    // Prefix queries scan the partial tail directly. Only full blocks need an index.
    const fullBlocks = Math.floor(recordCount / BLOCK_SIZE);
    if (!fullBlocks) return;
    let nextBlock = 0;
    for (const { start, count } of ranges) {
      if (!count) continue;
      const firstBlock = Math.max(Math.floor(start / BLOCK_SIZE), nextBlock);
      const endBlock = Math.min(fullBlocks, Math.ceil((start + count) / BLOCK_SIZE));
      if (firstBlock >= endBlock) continue;
      nextBlock = endBlock;
      this.#blocks.clear(firstBlock, endBlock);
      for (let block = firstBlock; block < endBlock; block++) {
        this.#blocks.include(block, this.#scan(view, block * BLOCK_SIZE, (block + 1) * BLOCK_SIZE));
      }
    }
  }

  getBounds(count: number, view: DataView | null): MarkerBounds | null {
    if (!view) return null;
    const fullBlocks = Math.floor(count / BLOCK_SIZE);
    const bounds = this.#scan(view, fullBlocks * BLOCK_SIZE, count);
    this.#blocks.extendPrefix(fullBlocks, bounds);
    return createBounds(bounds);
  }

  #scan(view: DataView, start: number, end: number): Float64Array {
    const bounds = this.#scratch;
    bounds[0] = bounds[1] = bounds[2] = Infinity;
    bounds[3] = bounds[4] = bounds[5] = -Infinity;
    const limit = Math.min(end * MARKER.stride, view.byteLength) - MARKER.stride;
    for (let offset = start * MARKER.stride; offset <= limit; offset += MARKER.stride) {
      if (!view.getUint8(offset + FACE_ALPHA_OFFSET) && !view.getUint8(offset + OUTLINE_ALPHA_OFFSET)) continue;
      this.#includeRecord(view, offset, bounds);
    }
    return bounds;
  }

  #includeRecord(view: DataView, offset: number, bounds: Float64Array): void {
    const positionX = view.getFloat32(offset, true);
    const positionY = view.getFloat32(offset + 4, true);
    const positionZ = view.getFloat32(offset + 8, true);
    const radius = scaledEnclosingRadius(
      this.#unitRadius,
      view.getFloat32(offset + 28, true),
      view.getFloat32(offset + 32, true),
      view.getFloat32(offset + 36, true)
    );
    if (!Number.isFinite(positionX + positionY + positionZ + radius)) return;

    bounds[0] = Math.min(readBound(bounds, 0), positionX - radius);
    bounds[1] = Math.min(readBound(bounds, 1), positionY - radius);
    bounds[2] = Math.min(readBound(bounds, 2), positionZ - radius);
    bounds[3] = Math.max(readBound(bounds, 3), positionX + radius);
    bounds[4] = Math.max(readBound(bounds, 4), positionY + radius);
    bounds[5] = Math.max(readBound(bounds, 5), positionZ + radius);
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
