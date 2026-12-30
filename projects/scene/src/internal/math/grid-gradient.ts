// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Validated row-major samples with at least two rows and columns and finite positive spacing. */
export interface UniformScalarGrid {
  readonly values: Float32Array;
  readonly rows: number;
  readonly columns: number;
  readonly spacing: number;
}

export function readHeight(samples: Float32Array, index: number): number {
  return samples[index] ?? NaN;
}

/** Writes the upward unit normal at one sample into xyz storage, using central and one-sided differences. */
// eslint-disable-next-line max-params -- Scalar coordinates avoid an allocation or integer division per sample.
export function writeGridNormal(grid: UniformScalarGrid, normals: Float32Array, row: number, column: number): void {
  const { values, columns, rows, spacing } = grid;
  const index = row * columns + column;
  const left = column > 0;
  const right = column + 1 < columns;
  const up = row > 0;
  const down = row + 1 < rows;
  const xSlope =
    (readHeight(values, right ? index + 1 : index) - readHeight(values, left ? index - 1 : index)) /
    (left && right ? 2 * spacing : spacing);
  const ySlope =
    (readHeight(values, down ? index + columns : index) - readHeight(values, up ? index - columns : index)) /
    (up && down ? 2 * spacing : spacing);
  const inverseLength = 1 / Math.hypot(xSlope, ySlope, 1);
  const offset = index * 3;
  normals[offset] = -xSlope * inverseLength;
  normals[offset + 1] = -ySlope * inverseLength;
  normals[offset + 2] = inverseLength;
}

/** Shader differences for validated row-major storage; dimensions contain columns and rows. */
export const GRID_GRADIENT_WGSL = /* wgsl */ `
fn nve_grid_difference(values: ptr<storage, array<f32>, read>, index: u32, coordinate: u32, size: u32, stride: u32, spacing: f32) -> f32 {
  let before = coordinate > 0u;
  let after = coordinate + 1u < size;
  let lower = index - select(0u, stride, before);
  let upper = index + select(0u, stride, after);
  return ((*values)[upper] - (*values)[lower]) / select(spacing, 2.0 * spacing, before && after);
}

fn nve_grid_gradient(values: ptr<storage, array<f32>, read>, dimensions: vec2u, spacing: f32, index: u32) -> vec2f {
  let row = index / dimensions.x;
  let column = index - row * dimensions.x;
  return vec2f(
    nve_grid_difference(values, index, column, dimensions.x, 1u, spacing),
    nve_grid_difference(values, index, row, dimensions.y, dimensions.x, spacing)
  );
}
`;
