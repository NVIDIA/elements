// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { visitChunks } from '../../algorithms/chunk-traversal.js';
import { EMPTY_ALPHA_SUMMARY, mergeAlphaSummaries, summarizeRGBAAlpha, type AlphaSummary } from '../../color/alpha.js';
import { decodeUnorm8 } from '../../color/rgba8.js';
import { readHeight, writeGridNormal, type UniformScalarGrid } from '../../math/grid-gradient.js';
import { assertSynchronousCapture, copySnapshot } from '../../rendering/capture.js';
import {
  runPreparation,
  runPreparationSync,
  PREPARATION_CHUNK_SIZE,
  type PreparationContext
} from '../../rendering/preparation.js';
import { readInBounds } from '../../structures/dense-array.js';
import { MAX_GEOMETRY_BYTES } from '../body/limits.js';
import { createHeightfieldIndices, prepareHeightfieldIndices, visitGridRows, type GridRowWriter } from './topology.js';
import type { HeightfieldGrid, HeightfieldGridSnapshot } from './types.js';

type HeightfieldCompileInput = HeightfieldGrid | HeightfieldGridSnapshot;

interface CompiledHeightfield {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly colors: Float32Array | null;
  readonly indices: Uint32Array;
}

export interface CapturedHeightfieldGrid {
  readonly grid: HeightfieldGridSnapshot;
  readonly alphaSummary: AlphaSummary;
}

/** Validates metadata and allocation bounds before copying any producer data. */
export function readHeightfieldGrid(value: unknown): HeightfieldGridSnapshot {
  if (value === null || typeof value !== 'object') throw new RangeError('Grid must be an object.');
  const { columns, rows, spacing, heights, colors, origin } = value as HeightfieldGrid;
  const grid = { columns, rows, spacing, heights, colors, origin };
  validateHeightfieldGridShape(grid);
  return { ...grid, colors: colors ?? null, origin: origin ? [origin[0], origin[1]] : [0, 0] };
}

/** Captures and validates a grid within the synchronous assignment budget. */
export function captureHeightfieldGrid(value: unknown): CapturedHeightfieldGrid {
  const grid = readHeightfieldGrid(value);
  assertSynchronousCapture(grid.heights.length + (grid.colors?.length ?? 0), 'grid');
  const heights = new Float32Array(grid.heights);
  const colors = grid.colors ? new Uint8Array(grid.colors) : null;
  validateHeightfieldHeights(heights);
  return {
    grid: { ...grid, heights, colors },
    alphaSummary: summarizeRGBAAlpha(colors)
  };
}

export function prepareHeightfieldCapture(
  value: unknown,
  context: PreparationContext
): Promise<CapturedHeightfieldGrid | undefined> {
  return runPreparation(captureGrid(readHeightfieldGrid(value)), context);
}

function* captureGrid(input: HeightfieldGridSnapshot): Generator<void, CapturedHeightfieldGrid> {
  const heights = yield* copySnapshot(
    input.heights,
    new Float32Array(input.heights.length),
    validateHeightfieldHeights
  );
  let alphaSummary = EMPTY_ALPHA_SUMMARY;
  let colors: Uint8Array | null = null;
  if (input.colors) {
    yield;
    colors = yield* copySnapshot(input.colors, new Uint8Array(input.colors.length), values => {
      alphaSummary = mergeAlphaSummaries(alphaSummary, summarizeRGBAAlpha(values));
    });
  }
  return { grid: { ...input, heights, colors }, alphaSummary };
}

/** Check a grid before compiling or assigning it to a heightfield element. */
export function validateHeightfieldGrid(grid: HeightfieldGrid): void {
  validateHeightfieldHeights(readHeightfieldGrid(grid).heights);
}

/** Checks sample values after metadata validation or a bounded capture. */
export function validateHeightfieldHeights(heights: Float32Array): void {
  if (heights.some(height => !Number.isFinite(height))) {
    throw new RangeError('heights must contain only finite values.');
  }
}

/** Checks dimensions, array lengths, and allocation bounds before reading sample data. */
function validateHeightfieldGridShape(grid: HeightfieldGrid): void {
  if (!Number.isFinite(grid.spacing) || grid.spacing <= 0) {
    throw new RangeError('spacing must be a finite number greater than zero.');
  }
  validateDimension(grid.rows, 'rows');
  validateDimension(grid.columns, 'columns');
  validateAllocationCounts(grid);
  validateHeights(grid);
  validateOrigin(grid.origin);
  validateColors(grid);
}

function validateHeights({ heights, rows, columns }: HeightfieldGrid): void {
  if (!(heights instanceof Float32Array)) throw new RangeError('heights must be a Float32Array.');
  if (heights.length !== rows * columns) throw new RangeError('heights length must equal rows multiplied by columns.');
}

function validateColors({ colors, rows, columns }: HeightfieldGrid): void {
  if (colors === undefined) return;
  if (!(colors instanceof Uint8Array)) throw new RangeError('colors must be a Uint8Array when supplied.');
  if (colors.length !== rows * columns * 4)
    throw new RangeError('colors length must contain four values for every height sample.');
}

/** Compile a validated grid into indexed, smooth-shaded mesh arrays. */
export function compileHeightfield(grid: HeightfieldGrid): CompiledHeightfield {
  validateHeightfieldGrid(grid);
  return compileValidatedHeightfield(grid);
}

/** Compiles a grid whose capture already validated its topology and samples. */
export function compileValidatedHeightfield(grid: HeightfieldCompileInput): CompiledHeightfield {
  return {
    positions: runPreparationSync(buildVectors(grid, 'positions', Number.MAX_SAFE_INTEGER)),
    normals: runPreparationSync(buildVectors(grid, 'normals', Number.MAX_SAFE_INTEGER)),
    colors: grid.colors ? runPreparationSync(buildColors(grid.colors, Number.MAX_SAFE_INTEGER)) : null,
    indices: createHeightfieldIndices(grid.rows, grid.columns)
  };
}

/** Compiles an already validated grid in bounded tasks and honors generation cancellation. */
export async function prepareHeightfield(
  grid: HeightfieldCompileInput,
  context: PreparationContext
): Promise<CompiledHeightfield | undefined> {
  const positions = await runPreparation(buildVectors(grid, 'positions'), context);
  if (!positions) return undefined;
  const normals = await runPreparation(buildVectors(grid, 'normals'), context, 'continue');
  if (!normals) return undefined;
  const colors = await (grid.colors
    ? runPreparation(buildColors(grid.colors), context, 'continue')
    : Promise.resolve(null));
  if (colors === undefined) return undefined;
  const indices = await prepareHeightfieldIndices(grid.rows, grid.columns, context);
  if (!indices) return undefined;
  return { colors, indices, normals, positions };
}

function validateDimension(value: number, name: 'rows' | 'columns'): void {
  if (!Number.isSafeInteger(value) || value < 2) {
    throw new RangeError(`${name} must be a safe integer greater than or equal to two.`);
  }
}

function validateOrigin(origin: unknown): void {
  if (origin === undefined) return;
  if (!Array.isArray(origin) || origin.length !== 2 || !Number.isFinite(origin[0]) || !Number.isFinite(origin[1])) {
    throw new RangeError('origin must contain exactly two finite numbers.');
  }
}

function validateAllocationCounts(grid: HeightfieldGrid): void {
  const vertexCount = grid.rows * grid.columns;
  const cellCount = (grid.rows - 1) * (grid.columns - 1);
  const indexCount = cellCount * 6;
  const byteLength =
    vertexCount * 6 * Float32Array.BYTES_PER_ELEMENT +
    indexCount * Uint32Array.BYTES_PER_ELEMENT +
    (grid.colors === undefined ? 0 : vertexCount * 4 * Float32Array.BYTES_PER_ELEMENT);
  // Positive dimensions and the byte limit also bound every typed array length.
  if (byteLength > MAX_GEOMETRY_BYTES) {
    throw new RangeError('Grid dimensions exceed the heightfield allocation limit.');
  }
}

function* buildVectors(
  grid: HeightfieldCompileInput,
  plane: 'positions' | 'normals',
  chunkSize = PREPARATION_CHUNK_SIZE
): Generator<void, Float32Array, void> {
  const count = grid.rows * grid.columns;
  const values = new Float32Array(count * 3);
  const write = plane === 'positions' ? positionWriter(grid, values) : normalWriter(grid, values);
  yield* visitChunks(count, chunkSize, (start, end) => visitGridRows(grid.columns, { start, end }, write));
  return values;
}

function positionWriter(
  { columns, heights, origin, spacing }: HeightfieldCompileInput,
  positions: Float32Array
): GridRowWriter {
  const [originX, originY] = origin ?? [0, 0];
  return (row, first, end) => {
    const y = originY + row * spacing;
    let sample = row * columns + first;
    for (let column = first; column < end; column += 1) {
      const offset = sample * 3;
      positions[offset] = originX + column * spacing;
      positions[offset + 1] = y;
      positions[offset + 2] = readHeight(heights, sample);
      sample += 1;
    }
  };
}

/** Adapts row-major elevation samples for the shared grid kernels. */
export function heightfieldSamples(grid: Omit<HeightfieldGrid, 'colors'>): UniformScalarGrid {
  const { heights: values, columns, rows, spacing } = grid;
  return { values, columns, rows, spacing };
}

function normalWriter(grid: HeightfieldCompileInput, normals: Float32Array): GridRowWriter {
  const samples = heightfieldSamples(grid);
  return (row, first, end) => {
    for (let column = first; column < end; column += 1) writeGridNormal(samples, normals, row, column);
  };
}

function* buildColors(colors: Uint8Array, chunkSize = PREPARATION_CHUNK_SIZE): Generator<void, Float32Array, void> {
  const normalized = new Float32Array(colors.length);
  yield* visitChunks(colors.length, chunkSize, (start, end) =>
    writeHeightfieldColors(colors, normalized, { start, end })
  );
  return normalized;
}

export function writeHeightfieldColors(
  source: Uint8Array,
  target: Float32Array,
  { start, end }: { readonly start: number; readonly end: number }
): void {
  for (let index = start; index < end; index += 1) target[index] = decodeUnorm8(readInBounds(source, index));
}
