// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { replaceAlphaSummary, summarizeRGBAAlpha, type AlphaSummary } from '../../color/alpha.js';
import type { HeightfieldMeshData } from '../mesh/render-data.js';
import { readHeightfieldGrid, type CapturedHeightfieldGrid } from './capture.js';
import { validateHeightfieldHeights } from './compile.js';
import { hasSameHeightfieldTopology } from './topology.js';
import type { HeightfieldGrid, HeightfieldRegion } from './types.js';

export interface HeightfieldChange {
  readonly baseVersion: number;
  readonly region: HeightfieldRegion;
}

export function fullRegion(grid: Pick<HeightfieldGrid, 'columns' | 'rows'>): HeightfieldRegion {
  return { column: 0, row: 0, width: grid.columns, height: grid.rows };
}

/** Keep one bounded rectangle for edits between render snapshots. Gaps contain only accepted samples. */
export function mergeRegions(first: HeightfieldRegion | undefined, next: HeightfieldRegion): HeightfieldRegion {
  if (!first) return next;
  const column = Math.min(first.column, next.column);
  const row = Math.min(first.row, next.row);
  return {
    column,
    row,
    width: Math.max(first.column + first.width, next.column + next.width) - column,
    height: Math.max(first.row + first.height, next.row + next.height) - row
  };
}

function checkedRegion(grid: HeightfieldGrid, region: HeightfieldRegion): HeightfieldRegion {
  const { column, row, width, height } = region;
  if (
    ![column, row, width, height].every(Number.isSafeInteger) ||
    column < 0 ||
    row < 0 ||
    width < 1 ||
    height < 1 ||
    column + width > grid.columns ||
    row + height > grid.rows
  ) {
    throw new RangeError('The sample rectangle must contain positive whole dimensions and fit inside the grid.');
  }
  return { column, row, width, height };
}

function checkLayout(grid: HeightfieldGrid, source: HeightfieldGrid): void {
  const [originX, originY] = grid.origin ?? [0, 0];
  const [sourceX, sourceY] = source.origin ?? [0, 0];
  if (
    !hasSameHeightfieldTopology(grid, source) ||
    originX !== sourceX ||
    originY !== sourceY ||
    (grid.colors === undefined) !== (source.colors === undefined)
  ) {
    throw new RangeError('Assign grid again to change dimensions, spacing, origin, or color layout.');
  }
}

/** Check every selected row before committing any samples to the layer-owned storage. */
export function publishSamples(
  target: CapturedHeightfieldGrid,
  producer: HeightfieldGrid,
  selection?: HeightfieldRegion
): { alphaSummary: AlphaSummary; region: HeightfieldRegion } {
  const { grid } = target;
  const source = readHeightfieldGrid(producer);
  checkLayout(grid, source);
  const region = selection === undefined ? fullRegion(grid) : checkedRegion(grid, selection);
  const alphaSummary = copySamples(target, source, region);
  return { alphaSummary, region };
}

function copySamples(
  target: CapturedHeightfieldGrid,
  source: HeightfieldGrid,
  region: HeightfieldRegion
): AlphaSummary {
  const { grid } = target;
  const rows = region.width === grid.columns ? region.height : 1;
  const spans = { columns: grid.columns, region, rows };
  visitSpans(spans, (start, end) => validateHeightfieldHeights(source.heights.subarray(start, end)));
  let alphaSummary = target.alphaSummary;
  visitSpans(spans, (start, end) => {
    grid.heights.set(source.heights.subarray(start, end), start);
    if (!grid.colors || !source.colors) return;
    const colors = grid.colors.subarray(start * 4, end * 4);
    const before = colors.length === grid.colors.length ? alphaSummary : summarizeRGBAAlpha(colors);
    colors.set(source.colors.subarray(start * 4, end * 4));
    alphaSummary = replaceAlphaSummary(alphaSummary, before, summarizeRGBAAlpha(colors));
  });
  return alphaSummary;
}

/** Recover from a skipped generation with a full update from the owned samples. */
export function changedRegion(
  previous: HeightfieldMeshData | undefined,
  source: HeightfieldMeshData
): HeightfieldRegion {
  if (source.change && previous?.heights === source.heights && previous.sampleVersion === source.change.baseVersion) {
    return source.change.region;
  }
  return fullRegion(source);
}

/** Central differences depend on the sample just beyond each side of the edit. */
export function normalRegion(
  grid: Pick<HeightfieldGrid, 'columns' | 'rows'>,
  region: HeightfieldRegion
): HeightfieldRegion {
  const column = Math.max(0, region.column - 1);
  const row = Math.max(0, region.row - 1);
  return {
    column,
    row,
    width: Math.min(grid.columns, region.column + region.width + 1) - column,
    height: Math.min(grid.rows, region.row + region.height + 1) - row
  };
}

/** Group tall rectangles into at most 64 writes per plane, spanning only layer-owned gaps. */
export function visitUploadSpans(
  columns: number,
  region: HeightfieldRegion,
  visit: (start: number, end: number) => void
): void {
  const rows = region.width === columns ? region.height : Math.ceil(region.height / 64);
  visitSpans({ columns, region, rows }, visit);
}

function visitSpans(
  { columns, region, rows }: { columns: number; region: HeightfieldRegion; rows: number },
  visit: (start: number, end: number) => void
): void {
  for (let row = 0; row < region.height; row += rows) {
    const start = (region.row + row) * columns + region.column;
    const count = Math.min(rows, region.height - row);
    visit(start, start + (count - 1) * columns + region.width);
  }
}
