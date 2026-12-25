// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readInBounds } from '../structures/dense-array.js';

// eslint-disable-next-line max-statements -- Direct scalar writes avoid per-triangle temporary arrays.
export function writeTriangleNormal(
  geometry: { positions: Float32Array; normals: Float32Array },
  offset: number,
  normalization: 'division' | 'reciprocal' = 'reciprocal'
): void {
  const { positions, normals } = geometry;
  const ax = readInBounds(positions, offset + 3) - readInBounds(positions, offset);
  const ay = readInBounds(positions, offset + 4) - readInBounds(positions, offset + 1);
  const az = readInBounds(positions, offset + 5) - readInBounds(positions, offset + 2);
  const bx = readInBounds(positions, offset + 6) - readInBounds(positions, offset);
  const by = readInBounds(positions, offset + 7) - readInBounds(positions, offset + 1);
  const bz = readInBounds(positions, offset + 8) - readInBounds(positions, offset + 2);
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  const length = Math.hypot(nx, ny, nz);
  const inverseLength = length === 0 ? 0 : 1 / length;
  // Preserve each caller's rounding and signed zeros while sharing winding and storage.
  const normalX = normalization === 'division' ? (length === 0 ? 0 : nx / length) : nx * inverseLength;
  const normalY = normalization === 'division' ? (length === 0 ? 0 : ny / length) : ny * inverseLength;
  const normalZ = length === 0 ? 1 : normalization === 'division' ? nz / length : nz * inverseLength;
  for (let vertex = 0; vertex < 3; vertex += 1) {
    const target = offset + vertex * 3;
    normals[target] = normalX;
    normals[target + 1] = normalY;
    normals[target + 2] = normalZ;
  }
}
