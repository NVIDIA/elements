// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { composePreciseMat4 } from '../../math/mat4.js';
import { normalizeQuaternionInto } from '../../math/quaternion.js';
import type { Quaternion, Vec3 } from '../../math/types.js';
import type { SceneBodyTransform } from './types.js';

type BodyTransformInput = { readonly [Field in keyof SceneBodyTransform]?: unknown };

const DEFAULT_POSITION = [0, 0, 0] as const;
const DEFAULT_ORIENTATION = [0, 0, 0, 1] as const;
const DEFAULT_SCALE = [1, 1, 1] as const;

export function bodyTransformMatrix({ position, orientation, scale }: Required<SceneBodyTransform>) {
  return composePreciseMat4(position, orientation, scale);
}

/** Captures a body-local transform with owned tuples, including the identity defaults. */
export function normalizeBodyTransform(input: BodyTransformInput, path: string): Required<SceneBodyTransform> {
  const position = readVector(input.position ?? DEFAULT_POSITION, 3, `${path}.position`);
  const orientation = readVector(input.orientation ?? DEFAULT_ORIENTATION, 4, `${path}.orientation`);
  normalizeQuaternionInto(orientation, orientation);
  const scale = readVector(input.scale ?? DEFAULT_SCALE, 3, `${path}.scale`);
  if (scale.some(component => component === 0)) throw new RangeError(`${path}.scale must not contain zero.`);
  return { position, orientation, scale };
}

function readVector(value: unknown, length: 3, name: string): Vec3;
function readVector(value: unknown, length: 4, name: string): Quaternion;
function readVector(value: unknown, length: 3 | 4, name: string): number[] {
  const error = `${name} must contain exactly ${length} numbers.`;
  if (!Array.isArray(value) || value.length !== length) throw new TypeError(error);
  const components: number[] = [];
  for (let index = 0; index < length; index++) {
    const component: unknown = value[index];
    if (typeof component !== 'number') throw new TypeError(error);
    components.push(component);
  }
  if (!components.every(Number.isFinite)) throw new RangeError(`${name} must contain finite numbers.`);
  return components;
}
