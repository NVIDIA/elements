// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { assertChunkSize, visitChunks } from '../../algorithms/chunk-traversal.js';
import { PREPARATION_CHUNK_SIZE, type PreparationContext, runPreparation } from '../../rendering/preparation.js';
import type { HeightfieldGrid } from './types.js';

type HeightfieldTopology = Pick<HeightfieldGrid, 'columns' | 'rows' | 'spacing'>;

export function hasSameHeightfieldTopology(
  left: HeightfieldTopology | null | undefined,
  right: HeightfieldTopology
): boolean {
  return left?.columns === right.columns && left.rows === right.rows && left.spacing === right.spacing;
}

/** Creates the shared row-major, counter-clockwise index topology for a heightfield grid. */
export function createHeightfieldIndices(rows: number, columns: number): Uint32Array {
  const cellCount = (rows - 1) * (columns - 1);
  const indices = new Uint32Array(cellCount * 6);
  writeHeightfieldCells(indices, columns, 0, cellCount);
  return indices;
}

/** Creates heightfield topology in bounded tasks, or returns undefined after cancellation. */
export function prepareHeightfieldIndices(
  rows: number,
  columns: number,
  context: PreparationContext
): Promise<Uint32Array | undefined> {
  return runPreparation(buildHeightfieldIndices(rows, columns), context);
}

/** Builds row-major topology, yielding after each complete cell budget, including the final budget. */
export function* buildHeightfieldIndices(
  rows: number,
  columns: number,
  chunkSize = PREPARATION_CHUNK_SIZE
): Generator<void, Uint32Array, void> {
  assertChunkSize(chunkSize);
  const cellCount = (rows - 1) * (columns - 1);
  if (cellCount < chunkSize) return createHeightfieldIndices(rows, columns);
  const indices = new Uint32Array(cellCount * 6);
  yield* visitChunks(cellCount, chunkSize, (start, end) => writeHeightfieldCells(indices, columns, start, end));
  return indices;
}

// eslint-disable-next-line max-params -- @hotpath One range call keeps chunk scheduling outside the per-cell loop.
function writeHeightfieldCells(indices: Uint32Array, columns: number, start: number, end: number): void {
  const columnCount = columns - 1;
  visitGridRows(columnCount, { start, end }, (row, first, last) => {
    let offset = (row * columnCount + first) * 6;
    for (let column = first; column < last; column++) {
      writeHeightfieldCell(indices, offset, columns, row * columns + column);
      offset += 6;
    }
  });
}

// eslint-disable-next-line max-params -- @hotpath Positional arguments avoid allocating one options object per grid cell.
function writeHeightfieldCell(indices: Uint32Array, offset: number, columns: number, topLeft: number): void {
  const topRight = topLeft + 1;
  const bottomLeft = topLeft + columns;
  const bottomRight = bottomLeft + 1;
  indices[offset] = topLeft;
  indices[offset + 1] = topRight;
  indices[offset + 2] = bottomLeft;
  indices[offset + 3] = topRight;
  indices[offset + 4] = bottomRight;
  indices[offset + 5] = bottomLeft;
}

export type GridRowWriter = (row: number, firstColumn: number, endColumn: number) => void;

/** Splits a linear sample range into contiguous spans within rows. */
export function visitGridRows(
  columns: number,
  { start, end }: { readonly start: number; readonly end: number },
  visit: GridRowWriter
): void {
  let first = start % columns;
  for (let row = Math.floor(start / columns); row < Math.ceil(end / columns); row += 1) {
    visit(row, first, Math.min(columns, end - row * columns));
    first = 0;
  }
}
