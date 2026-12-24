// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { invertPreciseMat4 } from '../../math/mat4.js';
import {
  isInsideClipVolume,
  ndcToViewport,
  projectPoint,
  unprojectPoint,
  viewportToNdc,
  type SceneViewport
} from '../../math/projection.js';
import { isFiniteVec3 } from '../../math/tuples.js';
import type { Vec3 } from '../../math/types.js';
import { createCameraViewProjection, type SceneCameraState } from './math.js';

/** A point relative to the viewport's top-left corner, with positive y down. */
export interface SceneViewportPoint {
  readonly x: number;
  readonly y: number;
  /** WebGPU depth, where zero is the near plane and one is the far plane. */
  readonly depth: number;
}

export interface SceneProjectedPoint extends SceneViewportPoint {
  /** Clip-volume membership, independent of occlusion. Clipped coordinates remain unclamped. */
  readonly visibility: 'visible' | 'clipped';
}

export interface SceneViewportProjection {
  /**
   * Projects a world point. Returns null for invalid input, nonfinite results, or perspective
   * points on or behind the camera's eye plane.
   */
  projectWorldPoint(point: Readonly<Vec3>): SceneProjectedPoint | null;
  /**
   * Converts viewport coordinates and depth to world space, including points outside the clip volume.
   * Returns null for invalid input or when the inverse cannot reliably produce a finite position.
   */
  unprojectViewportPoint(point: SceneViewportPoint): Vec3 | null;
}

/**
 * Captures a camera state and viewport dimensions for repeated world and viewport conversions.
 * Accepts perspective and orthographic state. Throws for invalid state or dimensions.
 */
export function createViewportProjection(camera: SceneCameraState, viewport: SceneViewport): SceneViewportProjection {
  if (!isObject(viewport)) throw new TypeError('Scene viewport must be an object.');
  const { width, height } = viewport;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError('Scene viewport dimensions must be positive and finite.');
  }
  const size = { width, height };
  const viewProjection = createCameraViewProjection(camera, width / height);
  const inverseViewProjection = invertPreciseMat4(viewProjection);
  return {
    projectWorldPoint(point) {
      if (!isFiniteVec3(point)) return null;
      const ndc = projectPoint(viewProjection, point);
      if (!ndc) return null;
      const coordinates = ndcToViewport(ndc, size);
      if (!coordinates.every(Number.isFinite)) return null;
      const [viewportX, viewportY, depth] = coordinates;
      // eslint-disable-next-line id-length -- Viewport coordinates use the public x and y property names.
      return { x: viewportX, y: viewportY, depth, visibility: isInsideClipVolume(ndc) ? 'visible' : 'clipped' };
    },
    unprojectViewportPoint(point) {
      if (!inverseViewProjection || !isObject(point)) return null;
      const coordinates: Vec3 = [point.x, point.y, point.depth];
      if (!coordinates.every(Number.isFinite)) return null;
      return unprojectPoint(inverseViewProjection, viewportToNdc(coordinates, size));
    }
  };
}

function isObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}
