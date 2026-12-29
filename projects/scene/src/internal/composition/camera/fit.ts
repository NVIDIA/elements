// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { boundsCorners, type SceneBounds } from '../../math/bounds.js';
import { composePreciseMat4 } from '../../math/mat4.js';
import { isFiniteVec3 } from '../../math/tuples.js';
import type { Mat4Components, Vec3 } from '../../math/types.js';
import { assertCameraState, type SceneCameraState } from './math.js';

export interface SceneCameraFitOptions {
  /** Fraction of each viewport dimension to leave as a margin at each edge. */
  readonly padding?: number;
  /** Positive viewport width divided by height. Defaults to the scene's current aspect. */
  readonly aspect?: number;
}

interface CameraFitInputs {
  readonly state: SceneCameraState;
  readonly bounds: SceneBounds;
  readonly aspect: number;
  readonly padding?: number;
  readonly target?: Readonly<Vec3>;
  readonly minimumDistance?: number;
}

/** Fits a world box using target-relative arithmetic and the existing optical basis. */
export function fitCameraToBounds(inputs: CameraFitInputs): {
  readonly state: SceneCameraState;
  readonly target: Vec3;
  readonly distance: number;
} {
  assertCameraState(inputs.state);
  assertBounds(inputs.bounds);
  const fraction = fitViewportFraction(inputs.padding ?? 0.1, inputs.aspect);
  const { target, forward, slack, minimumDepth, maximumDepth, extent, span } = fittingGeometry(inputs, fraction);
  const projection = inputs.state.projection;
  const distance =
    Math.max(
      inputs.minimumDistance ?? 0,
      -minimumDepth + 2 * slack,
      projection.mode === 'perspective' ? extent : span / 2
    ) + slack;
  const near = distance + minimumDepth - slack;
  const far = distance + maximumDepth + slack;
  const position: Vec3 = [
    target[0] - forward[0] * distance,
    target[1] - forward[1] * distance,
    target[2] - forward[2] * distance
  ];
  const state: SceneCameraState = {
    pose: { position, orientation: [...inputs.state.pose.orientation] },
    projection:
      projection.mode === 'perspective'
        ? { ...projection, near, far }
        : { ...projection, near, far, frustumHeight: (2 * extent) / fraction + 2 * slack }
  };
  assertCameraState(state);
  if (!target.every(Number.isFinite) || !Number.isFinite(distance) || distance <= 0) {
    throw new RangeError('Camera fit arithmetic must remain finite.');
  }
  return { state, target, distance };
}

function fittingGeometry(inputs: CameraFitInputs, fraction: number) {
  const target: Vec3 = inputs.target ? [...inputs.target] : boundsCenter(inputs.bounds);
  const diagonal = Math.hypot(...subtract(inputs.bounds.maximum, inputs.bounds.minimum));
  const span = diagonal === 0 ? Math.sqrt(3) : diagonal;
  const basis = composePreciseMat4([0, 0, 0], inputs.state.pose.orientation);
  const forward: Vec3 = [basis[8], basis[9], basis[10]];
  const projection = inputs.state.projection;
  const perspectiveScale =
    projection.mode === 'perspective' ? fraction * Math.tan(projection.verticalFieldOfView / 2) : undefined;
  const slack = Math.max(span * 0.01, 32 * Number.EPSILON * Math.max(1, ...target.map(Math.abs)));
  const bounds = relativeBounds(inputs.bounds, target, diagonal === 0);
  return {
    target,
    forward,
    span,
    slack,
    ...projectedExtents(bounds, basis, { aspect: inputs.aspect, perspectiveScale })
  };
}

function projectedExtents(
  bounds: SceneBounds,
  basis: Mat4Components,
  { aspect, perspectiveScale }: { aspect: number; perspectiveScale?: number }
) {
  let minimumDepth = Infinity;
  let maximumDepth = -Infinity;
  let extent = -Infinity;
  for (const [x, y, z] of boundsCorners(bounds)) {
    const right = Math.abs(basis[0] * x + basis[1] * y + basis[2] * z);
    const down = Math.abs(basis[4] * x + basis[5] * y + basis[6] * z);
    const depth = basis[8] * x + basis[9] * y + basis[10] * z;
    minimumDepth = Math.min(minimumDepth, depth);
    maximumDepth = Math.max(maximumDepth, depth);
    extent =
      perspectiveScale === undefined
        ? Math.max(extent, right / aspect, down)
        : Math.max(extent, right / (perspectiveScale * aspect) - depth, down / perspectiveScale - depth);
  }
  return { minimumDepth, maximumDepth, extent };
}

function relativeBounds(bounds: SceneBounds, target: Readonly<Vec3>, pointLike: boolean): SceneBounds {
  const minimum = subtract(bounds.minimum, target);
  if (!pointLike) return { minimum, maximum: subtract(bounds.maximum, target) };
  // A point has no natural viewing scale. Fit a one-metre box about its anchor.
  const [x, y, z] = minimum;
  return { minimum: [x - 0.5, y - 0.5, z - 0.5], maximum: [x + 0.5, y + 0.5, z + 0.5] };
}

function boundsCenter(bounds: SceneBounds): Vec3 {
  const { minimum, maximum } = bounds;
  return [
    minimum[0] + (maximum[0] - minimum[0]) / 2,
    minimum[1] + (maximum[1] - minimum[1]) / 2,
    minimum[2] + (maximum[2] - minimum[2]) / 2
  ];
}

function fitViewportFraction(padding: number, aspect: number): number {
  if (!Number.isFinite(padding) || padding < 0 || padding >= 0.5) {
    throw new RangeError('Fit padding must be finite and in [0, 0.5).');
  }
  if (!Number.isFinite(aspect) || aspect <= 0) {
    throw new RangeError('Fit aspect must be positive and finite; wait for layout or supply aspect.');
  }
  return 1 - 2 * padding;
}

function assertBounds(bounds: SceneBounds | null | undefined): void {
  if (!bounds || !hasOrderedExtents(bounds)) {
    throw new RangeError('Bounds must contain ordered, finite three-component minimum and maximum vectors.');
  }
}

function hasOrderedExtents(bounds: SceneBounds): boolean {
  const { minimum } = bounds;
  if (!isFiniteVec3(minimum)) return false;
  const { maximum } = bounds;
  return isFiniteVec3(maximum) && minimum[0] <= maximum[0] && minimum[1] <= maximum[1] && minimum[2] <= maximum[2];
}

function subtract(left: Readonly<Vec3>, right: Readonly<Vec3>): Vec3 {
  return [left[0] - right[0], left[1] - right[1], left[2] - right[2]];
}
