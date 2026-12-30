// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { unitScaleEnclosingRadius, type SceneBounds } from './bounds.js';
import type { PrimitiveKind } from './primitive-geometry.js';

const CENTERED_UNIT_BOUNDS: SceneBounds = { minimum: [-0.5, -0.5, -0.5], maximum: [0.5, 0.5, 0.5] };
const ARROW_BOUNDS: SceneBounds = { minimum: [-1, -1, 0], maximum: [1, 1, 1] };

/**
 * Local bounds of each unit primitive before record scale, orientation, and position. Every `createPrimitiveGeometry`
 * vertex stays inside them. Centered primitives span one unit; an arrow starts at its origin, ends at z = 1, and has
 * a head radius of 1. This module stays separate from the tessellation code so bounds queries do not load it. The
 * tuples stay unfrozen because hot loops read them, and frozen array elements load more slowly.
 */
export const PRIMITIVE_BOUNDS = primitiveBoundsValues(CENTERED_UNIT_BOUNDS, ARROW_BOUNDS);

/** The `unitScaleEnclosingRadius` of each primitive's local bounds, for `scaledEnclosingRadius` queries. */
export const PRIMITIVE_ENCLOSING_RADII = Object.freeze(
  primitiveBoundsValues(unitScaleEnclosingRadius(CENTERED_UNIT_BOUNDS), unitScaleEnclosingRadius(ARROW_BOUNDS))
);

function primitiveBoundsValues<T>(centered: T, arrow: T): Readonly<Record<PrimitiveKind, T>> {
  return { arrow, cone: centered, cube: centered, cylinder: centered, pyramid: centered, sphere: centered };
}
