// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readInBounds } from '../structures/dense-array.js';
import { invertPreciseMat4 } from './mat4.js';
import type { Mat4Components, Matrix4, Vec3 } from './types.js';

type VectorStorage = Float32Array | Float64Array | Vec3;
type PositionRows = readonly [...Vec3, number, ...Vec3, number, ...Vec3, number];
type NormalRows = readonly [...Vec3, ...Vec3, ...Vec3];

/**
 * Captures a finite column-major affine matrix for repeated position transforms.
 * Coefficients retain JavaScript precision independently of the input matrix.
 * Preparation takes constant time and space; each write allocates no storage.
 * Singular matrices are valid for positions. Perspective matrices require transformPointMat4.
 */
export class PreparedAffineTransform {
  readonly #positions: PositionRows;

  constructor(matrix: Matrix4) {
    assertAffineMatrix(matrix);
    this.#positions = [
      matrix[0],
      matrix[4],
      matrix[8],
      matrix[12],
      matrix[1],
      matrix[5],
      matrix[9],
      matrix[13],
      matrix[2],
      matrix[6],
      matrix[10],
      matrix[14]
    ];
  }

  /**
   * Writes one xyz position from valid source and destination spans, returning the destination.
   * Callers validate finite inputs and output representability. Reads all coordinates before
   * writing, supporting overlapping spans. Rounding occurs only in the destination storage.
   */
  // eslint-disable-next-line max-params -- @hotpath Scalar offsets avoid allocating source and destination span wrappers.
  writePosition<T extends VectorStorage>(
    source: ArrayLike<number>,
    sourceOffset: number,
    target: T,
    targetOffset: number
  ): T {
    const x = readInBounds(source, sourceOffset),
      y = readInBounds(source, sourceOffset + 1),
      z = readInBounds(source, sourceOffset + 2);
    const values = this.#positions;
    target[targetOffset] = values[0] * x + values[1] * y + values[2] * z + values[3];
    target[targetOffset + 1] = values[4] * x + values[5] * y + values[6] * z + values[7];
    target[targetOffset + 2] = values[8] * x + values[9] * y + values[10] * z + values[11];
    return target;
  }
}

/** Adds a captured inverse-transpose normal transform and reflection classification for mesh preparation. */
export class PreparedAffineGeometryTransform extends PreparedAffineTransform {
  readonly #normals: NormalRows;
  readonly mirrored: boolean;

  constructor(matrix: Matrix4) {
    super(matrix);
    const inverse = invertPreciseMat4(matrix);
    if (!inverse) throw new RangeError('Normal transforms require a nonsingular matrix with a finite inverse.');
    this.#normals = [
      inverse[0],
      inverse[1],
      inverse[2],
      inverse[4],
      inverse[5],
      inverse[6],
      inverse[8],
      inverse[9],
      inverse[10]
    ];
    this.mirrored = isMirrored(matrix);
  }

  /**
   * Writes a unit inverse-transpose normal from valid xyz spans without allocating storage.
   * Callers validate finite inputs and transformed arithmetic. A zero normal becomes positive Z.
   * Supports overlapping spans and ignores translation.
   */
  // eslint-disable-next-line max-params -- @hotpath Scalar offsets avoid allocating source and destination span wrappers.
  writeNormal<T extends VectorStorage>(
    source: ArrayLike<number>,
    sourceOffset: number,
    target: T,
    targetOffset: number
  ): T {
    const x = readInBounds(source, sourceOffset),
      y = readInBounds(source, sourceOffset + 1),
      z = readInBounds(source, sourceOffset + 2);
    const values = this.#normals;
    const nx = values[0] * x + values[1] * y + values[2] * z;
    const ny = values[3] * x + values[4] * y + values[5] * z;
    const nz = values[6] * x + values[7] * y + values[8] * z;
    const length = Math.hypot(nx, ny, nz);
    target[targetOffset] = length === 0 ? 0 : nx / length;
    target[targetOffset + 1] = length === 0 ? 0 : ny / length;
    target[targetOffset + 2] = length === 0 ? 1 : nz / length;
    return target;
  }
}

/** Checks finite affine coefficients, including transforms with singular linear parts. */
export function assertAffineMatrix(matrix: Matrix4): asserts matrix is Matrix4 & Mat4Components {
  if (matrix.length !== 16 || !matrix.every(Number.isFinite)) {
    throw new RangeError('Affine matrices must contain 16 finite values.');
  }
  if (matrix[3] !== 0 || matrix[7] !== 0 || matrix[11] !== 0 || matrix[15] !== 1) {
    throw new RangeError('Affine matrices must have a final row of [0, 0, 0, 1].');
  }
}

// Positive column scaling preserves determinant sign without overflowing or underflowing uniform scales.
function isMirrored(matrix: Matrix4): boolean {
  const x0 = readInBounds(matrix, 0),
    x1 = readInBounds(matrix, 1),
    x2 = readInBounds(matrix, 2),
    y0 = readInBounds(matrix, 4),
    y1 = readInBounds(matrix, 5),
    y2 = readInBounds(matrix, 6),
    z0 = readInBounds(matrix, 8),
    z1 = readInBounds(matrix, 9),
    z2 = readInBounds(matrix, 10);
  const sx = Math.max(Math.abs(x0), Math.abs(x1), Math.abs(x2));
  const sy = Math.max(Math.abs(y0), Math.abs(y1), Math.abs(y2));
  const sz = Math.max(Math.abs(z0), Math.abs(z1), Math.abs(z2));
  const xx = x0 / sx,
    xy = x1 / sx,
    xz = x2 / sx;
  const yx = y0 / sy,
    yy = y1 / sy,
    yz = y2 / sy;
  const zx = z0 / sz,
    zy = z1 / sz,
    zz = z2 / sz;
  return xx * (yy * zz - zy * yz) - yx * (xy * zz - zy * xz) + zx * (xy * yz - yy * xz) < 0;
}
