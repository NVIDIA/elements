// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { assertMat4, identityPreciseMat4, invertPreciseMat4 } from './mat4.js';
import type { Mat4Components, Matrix4, Vec3 } from './types.js';

const IDENTITY = identityPreciseMat4();

type VectorStorage = Float32Array | Float64Array | Vec3;

/**
 * Captures a finite column-major affine matrix for repeated position transforms.
 * Coefficients retain JavaScript precision independently of the input matrix.
 * Preparation takes constant time and space; each write allocates no storage.
 * Singular matrices are valid for positions. Perspective matrices require transformPointMat4.
 */
export class PreparedAffineTransform {
  readonly #positions: Float64Array & Mat4Components;

  constructor(matrix: Matrix4) {
    const positions = new Float64Array(matrix);
    assertAffineMatrix(positions);
    this.#positions = positions;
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
    const x = readComponent(source, sourceOffset),
      y = readComponent(source, sourceOffset + 1),
      z = readComponent(source, sourceOffset + 2);
    const values = this.#positions;
    target[targetOffset] = values[0] * x + values[4] * y + values[8] * z + values[12];
    target[targetOffset + 1] = values[1] * x + values[5] * y + values[9] * z + values[13];
    target[targetOffset + 2] = values[2] * x + values[6] * y + values[10] * z + values[14];
    return target;
  }
}

/** Adds a captured inverse-transpose normal transform and reflection classification for mesh preparation. */
export class PreparedAffineGeometryTransform extends PreparedAffineTransform {
  readonly #normals: Float64Array & Mat4Components;
  readonly mirrored: boolean;

  constructor(matrix: Matrix4) {
    super(matrix);
    // Translation leaves every normal and the winding order unchanged.
    if (hasIdentityBasis(matrix)) {
      this.#normals = IDENTITY;
      this.mirrored = false;
      return;
    }
    const inverse = invertPreciseMat4(matrix);
    if (!inverse) throw new RangeError('Normal transforms require a nonsingular matrix with a finite inverse.');
    this.#normals = inverse;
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
    const x = readComponent(source, sourceOffset),
      y = readComponent(source, sourceOffset + 1),
      z = readComponent(source, sourceOffset + 2);
    const values = this.#normals;
    const nx = values[0] * x + values[1] * y + values[2] * z;
    const ny = values[4] * x + values[5] * y + values[6] * z;
    const nz = values[8] * x + values[9] * y + values[10] * z;
    const length = Math.hypot(nx, ny, nz);
    target[targetOffset] = length === 0 ? 0 : nx / length;
    target[targetOffset + 1] = length === 0 ? 0 : ny / length;
    target[targetOffset + 2] = length === 0 ? 1 : nz / length;
    return target;
  }
}

/** Checks finite affine coefficients, including transforms with singular linear parts. */
export function assertAffineMatrix(matrix: Matrix4): asserts matrix is Matrix4 & Mat4Components {
  assertMat4(matrix, 'Affine matrices must contain 16 finite values.');
  if (matrix[3] !== 0 || matrix[7] !== 0 || matrix[11] !== 0 || matrix[15] !== 1) {
    throw new RangeError('Affine matrices must have a final row of [0, 0, 0, 1].');
  }
}

function hasIdentityBasis(matrix: Matrix4): boolean {
  for (let index = 0; index < 12; index++) if (matrix[index] !== IDENTITY[index]) return false;
  return true;
}

// Positive column scaling preserves determinant sign without overflowing or underflowing uniform scales.
function isMirrored(matrix: Matrix4): boolean {
  const [xx, xy, xz] = scaledColumn(matrix, 0);
  const [yx, yy, yz] = scaledColumn(matrix, 4);
  const [zx, zy, zz] = scaledColumn(matrix, 8);
  return xx * (yy * zz - zy * yz) - yx * (xy * zz - zy * xz) + zx * (xy * yz - yy * xz) < 0;
}

function scaledColumn(matrix: Matrix4, offset: number): Vec3 {
  const x = readComponent(matrix, offset);
  const y = readComponent(matrix, offset + 1);
  const z = readComponent(matrix, offset + 2);
  const scale = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
  return [x / scale, y / scale, z / scale];
}

function readComponent(source: ArrayLike<number>, index: number): number {
  return source[index] ?? NaN;
}
