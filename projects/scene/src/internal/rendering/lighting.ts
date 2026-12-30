// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Matrix4 } from '../math/types.js';
import { readInBounds } from '../structures/dense-array.js';

/** Surface color treatment for geometry with normals. */
export type SceneShading = 'lit' | 'unlit';

export function normalizeShading(value: unknown, fallback: SceneShading = 'lit'): SceneShading {
  return value === 'lit' || value === 'unlit' ? value : fallback;
}

/** Writes rigid frame rotation independently of the precise position transform. */
export function writeFrameNormalTransform(uniforms: Float32Array, frame: Matrix4): void {
  uniforms.fill(0, 16, 32);
  uniforms[31] = 1;
  for (let column = 0; column < 3; column += 1) {
    for (let row = 0; row < 3; row += 1) {
      const index = column * 4 + row;
      uniforms[16 + index] = readInBounds(frame, index);
    }
  }
}

/** Shared ambient and directional lighting from the default camera side. */
export const DEFAULT_LIGHTING_WGSL = /* wgsl */ `
fn nve_default_lighting(normal: vec3f) -> f32 {
  let directionToLight = normalize(vec3f(0.0, -1.0, 1.0));
  return 0.25 + 0.75 * max(dot(normalize(normal), directionToLight), 0.0);
}
`;

/** WGSL expressions shared by vertex shaders that draw packed marker instances. */
export const INSTANCE_POSITION_WGSL =
  'rotateByQuaternion(marker.orientation, input.position * marker.scale) + marker.position';

export const INSTANCE_NORMAL_WGSL =
  'rotateByQuaternion(marker.orientation, input.normal / vec3f(safeScale(marker.scale.x), safeScale(marker.scale.y), safeScale(marker.scale.z)))';

export const SAFE_INSTANCE_SCALE_WGSL =
  'fn safeScale(value: f32) -> f32 { if (abs(value) < 0.000001) { return 0.000001; } return value; }';
