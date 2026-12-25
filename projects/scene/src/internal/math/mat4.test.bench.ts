// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { BenchRunOptions } from 'vitest';
import { describe, test } from 'vitest';

import { readInBounds } from '../structures/dense-array.js';
import {
  composeMat4Into,
  composePreciseMat4,
  multiplyMat4Into,
  transformPointMat4,
  writeMat4ToFloat32
} from './mat4.js';
import type { Quaternion, Vec3 } from './types.js';

const BATCH_SIZE = 10_000;
const runOptions = {
  iterations: 10,
  throws: true,
  time: 1_000,
  warmupTime: 250
} satisfies BenchRunOptions;
const positions = Array.from({ length: BATCH_SIZE }, (_, index): Vec3 => [
  index % 101,
  (index % 67) - 33,
  (index % 43) * 0.25
]);
const orientations = Array.from({ length: BATCH_SIZE }, (_, index): Quaternion => [
  index % 11,
  (index % 13) - 6,
  (index % 17) + 1,
  (index % 19) + 2
]);
const scales = Array.from({ length: BATCH_SIZE }, (_, index): Vec3 => [
  1 + (index % 5) * 0.1,
  1 + (index % 7) * 0.1,
  1 + (index % 3) * 0.1
]);
const leftMatrices = positions.map((position, index) =>
  composePreciseMat4(position, orientations[index] ?? [0, 0, 0, 1], scales[index])
);
const rightMatrices = positions.map((position, index) =>
  composePreciseMat4(
    [position[2], position[0], position[1]],
    orientations[BATCH_SIZE - index - 1] ?? [0, 0, 0, 1],
    scales[BATCH_SIZE - index - 1]
  )
);
const points = positions.map(([x, y, z]): Vec3 => [z, x, y]);

describe('mat4 math', () => {
  test('composes 10,000 affine matrices', async ({ bench }) => {
    const destination = new Float64Array(16);
    await bench('composes 10,000 affine matrices', () => {
      let checksum = 0;
      for (let index = 0; index < BATCH_SIZE; index += 1) {
        const matrix = composeMat4Into(
          positions[index] ?? [0, 0, 0],
          orientations[index] ?? [0, 0, 0, 1],
          scales[index] ?? [1, 1, 1],
          destination
        );
        checksum += matrix[0];
      }
      return checksum;
    }).run(runOptions);
  });

  test('multiplies 10,000 matrices', async ({ bench }) => {
    const destination = new Float64Array(16);
    await bench('multiplies 10,000 matrices', () => {
      let checksum = 0;
      for (const [index, leftMatrix] of leftMatrices.entries()) {
        const matrix = multiplyMat4Into(leftMatrix, rightMatrices[index] ?? leftMatrix, destination);
        checksum += matrix[0];
      }
      return checksum;
    }).run(runOptions);
  });

  test('transforms 10,000 points', async ({ bench }) => {
    await bench('transforms 10,000 points', () => {
      let checksum = 0;
      for (const [index, matrix] of leftMatrices.entries()) {
        const point = transformPointMat4(matrix, points[index] ?? [0, 0, 0]);
        checksum += point[0];
      }
      return checksum;
    }).run(runOptions);
  });

  for (const count of [1_024, 16_384]) {
    const batch = count === 1_024 ? 16 : 2;
    const uniforms = new Float32Array(40);
    const product = new Float64Array(16);
    test(`prepares ${count} GPU matrix uniforms, batch ${batch}`, async ({ bench }) => {
      await bench('matrix uniform preparation', () => {
        let checksum = 0;
        for (let index = 0; index < count * batch; index += 1) {
          const matrix = index % BATCH_SIZE;
          writeMat4ToFloat32(
            uniforms,
            multiplyMat4Into(readInBounds(leftMatrices, matrix), readInBounds(rightMatrices, matrix), product)
          );
          checksum += readInBounds(uniforms, 12);
        }
        return checksum;
      }).run(runOptions);
    });
  }
});
