// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export type PointShape = 'square' | 'circle';

const sizes = new WeakMap<HTMLElement, Float32Array>();

export function getPointSizes(layer: HTMLElement): Float32Array | undefined {
  return sizes.get(layer);
}

export function setPointSizes(layer: HTMLElement, values: Float32Array | null): void {
  if (values === null) {
    sizes.delete(layer);
    return;
  }
  if (!(values instanceof Float32Array)) throw new TypeError('Point sizes must be a Float32Array or null.');
  const snapshot = new Float32Array(values);
  for (const value of snapshot) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError('Point sizes must be finite and positive.');
  }
  sizes.set(layer, snapshot);
}

export function normalizePointShape(value: unknown): PointShape {
  return value === 'circle' ? 'circle' : 'square';
}

export type PointSizeUnit = 'pixel' | 'world';

export function normalizePointSizeUnit(value: unknown): PointSizeUnit {
  return value === 'world' ? 'world' : 'pixel';
}
