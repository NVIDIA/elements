// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { transformPointMat4 } from '../../math/mat4.js';
import { isFiniteVec3 } from '../../math/tuples.js';
import type { Mat4Components, Matrix4, Vec3 } from '../../math/types.js';
import { getPointCache } from './point-cache.js';
import { FrameEvaluation } from './state.js';

export function getWorldPoint(element: HTMLElement, point: Readonly<Vec3>): Readonly<Vec3> | null {
  return convertPoint(element, point, transformPointMat4);
}

export function getLocalPoint(element: HTMLElement, point: Readonly<Vec3>): Readonly<Vec3> | null {
  return convertPoint(element, point, transformPointByInverseRigidMatrix);
}

function convertPoint(
  element: HTMLElement,
  point: Readonly<Vec3>,
  convert: (matrix: Matrix4 & Mat4Components, point: Readonly<Vec3>) => Vec3
): Readonly<Vec3> | null {
  if (!element.isConnected || !isFiniteVec3(point)) return null;
  const scene = element.closest<HTMLElement>('nve-scene');
  if (!scene) return null;
  try {
    const cache = getPointCache(scene);
    cache.evaluation ??= new FrameEvaluation(scene);
    const matrix = cache.evaluation.getWorldMatrix(element);
    return matrix && Object.freeze(convert(matrix, point));
  } catch {
    return null;
  }
}

export function transformPointByInverseRigidMatrix(matrix: Mat4Components, point: Readonly<Vec3>): Vec3 {
  // Subtract the precise origin before rotating into the frame's local basis.
  const x = point[0] - matrix[12];
  const y = point[1] - matrix[13];
  const z = point[2] - matrix[14];
  return [
    matrix[0] * x + matrix[1] * y + matrix[2] * z,
    matrix[4] * x + matrix[5] * y + matrix[6] * z,
    matrix[8] * x + matrix[9] * y + matrix[10] * z
  ];
}
