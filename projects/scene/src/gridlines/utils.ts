// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { RGBA } from '../internal/color/types.js';
import { LineVertexBuffer } from '../internal/layers/lines/buffer.js';
import { LINE_VERTEX } from '../internal/records/layouts/built-ins.js';
import { writeLineVertex } from '../internal/records/layouts/codecs.js';

/** Private allocation ceiling for one finite reference grid. */
const MAX_GRID_VERTEX_BYTES = 4 * 1024 * 1024;

/** Largest count whose vertex records fit in the private grid allocation ceiling. */
export const MAX_GRID_COUNT = Math.floor((MAX_GRID_VERTEX_BYTES / LINE_VERTEX.stride - 4) / 8);

/** Returns the number of disjoint line vertices for a grid count. */
export function gridVertexCount(count: number): number {
  return 8 * count + 4;
}

/** Packs opposite quad corners and both colors without allocating individual squares. */
export function createCheckerboardVertices(options: {
  readonly spacing: number;
  readonly count: number;
  readonly color: RGBA;
  readonly alternateColor: RGBA;
}): LineVertexBuffer {
  const extent = options.count * options.spacing;
  if (!Number.isFinite(Math.fround(extent))) throw new RangeError('Line vertex active records contain invalid values.');
  const buffer = new LineVertexBuffer({ capacity: 2 });
  const vertices = buffer.mutableBytes;
  writeLineVertex(vertices, 0, { color: options.color, position: [-extent, -extent, 0], width: 1 });
  writeLineVertex(vertices, 1, { color: options.alternateColor, position: [extent, extent, 0], width: 1 });
  return buffer.setCount(2);
}

/**
 * Builds X-parallel segments followed by Y-parallel segments on frame-local Z = 0.
 *
 * The caller owns the returned buffer. Inputs must already meet the element's
 * finite, positive, allocation-safe constraints.
 */
export function createGridVertices(options: {
  readonly spacing: number;
  readonly count: number;
  readonly color: RGBA;
  readonly width: number;
}): LineVertexBuffer {
  const { spacing, count, color, width } = options;
  const extent = count * spacing;
  if (
    !Number.isFinite(spacing) ||
    spacing <= 0 ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > MAX_GRID_COUNT ||
    !Number.isFinite(Math.fround(extent))
  ) {
    throw new RangeError('Grid geometry must be finite and fit the private allocation ceiling.');
  }

  const buffer = new LineVertexBuffer({ capacity: gridVertexCount(count) });
  const vertices = buffer.mutableBytes;
  // Write both halves together, keeping the X-parallel segments first.
  for (let index = -count; index <= count; index++) {
    const offset = index * spacing;
    const x = (index + count) * 2;
    const y = x + buffer.capacity / 2;
    writeLineVertex(vertices, x, { color, position: [-extent, offset, 0], width });
    writeLineVertex(vertices, x + 1, { color, position: [extent, offset, 0], width });
    writeLineVertex(vertices, y, { color, position: [offset, -extent, 0], width });
    writeLineVertex(vertices, y + 1, { color, position: [offset, extent, 0], width });
  }
  return buffer.setCount(buffer.capacity);
}
