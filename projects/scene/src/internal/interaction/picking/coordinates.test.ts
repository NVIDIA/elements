// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { identityMat4 } from '../../math/mat4.js';
import { createScenePickRequest, reconstructWorldPosition } from './coordinates.js';

function createCanvas() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 200, height: 100 });
  const rect = vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 5, 100, 50));
  return { canvas, rect };
}

describe('pick math', () => {
  it('maps CSS client coordinates to device pixels and reports outside points', () => {
    const { canvas } = createCanvas();
    expect(createScenePickRequest(canvas, 50, 25)).toEqual({
      canvas,
      clientX: 50,
      clientY: 25,
      pixelX: 80,
      pixelY: 40
    });
    expect(createScenePickRequest(canvas, 10, 25)).toMatchObject({ pixelX: 0, pixelY: 40 });
    expect(createScenePickRequest(canvas, 109.9, 54.9)).toMatchObject({ pixelX: 199, pixelY: 99 });
    expect(createScenePickRequest(canvas, 110, 25)).toBeUndefined();
    expect(createScenePickRequest(canvas, 50, 55)).toBeUndefined();
    expect(createScenePickRequest(canvas, 50, 4.99)).toBeUndefined();
    expect(createScenePickRequest(canvas, 9.99, 25)).toBeUndefined();
  });

  it('preserves routing behavior for empty canvases and nonfinite coordinates', () => {
    const { canvas, rect } = createCanvas();
    rect.mockReturnValueOnce(new DOMRect(10, 5, 0, 50)).mockReturnValueOnce(new DOMRect(10, 5, 100, -1));
    expect(createScenePickRequest(canvas, 50, 25)).toBeUndefined();
    expect(createScenePickRequest(canvas, 50, 25)).toBeUndefined();
    expect(createScenePickRequest(canvas, Number.NaN, 25)).toMatchObject({ pixelX: Number.NaN, pixelY: 40 });
    expect(createScenePickRequest(canvas, 50, Number.POSITIVE_INFINITY)).toBeUndefined();
    Object.assign(canvas, { width: 0, height: 0 });
    expect(createScenePickRequest(canvas, 50, 25)).toMatchObject({ pixelX: 0, pixelY: 0 });
  });
});

describe(reconstructWorldPosition.name, () => {
  it('should divide by nonzero homogeneous w and retain double precision', () => {
    const matrix = new Float64Array(identityMat4());
    matrix[12] = 1 + 2 ** -40;
    matrix[15] = 2;
    expect(
      reconstructWorldPosition({
        depth: 1.5,
        inverseViewProjection: matrix,
        pixel: { x: 0, y: 0 },
        size: { height: 1, width: 1 }
      })
    ).toEqual([(1 + 2 ** -40) / 2, 0, 0.75]);
    matrix[15] = Number.EPSILON / 2;
    expect(
      reconstructWorldPosition({
        depth: -0.5,
        inverseViewProjection: matrix,
        pixel: { x: 0, y: 0 },
        size: { height: 1, width: 1 }
      })[2]
    ).toBe(-1 / Number.EPSILON);
    matrix[15] = 0;
    expect(
      reconstructWorldPosition({
        depth: 0.75,
        inverseViewProjection: matrix,
        pixel: { x: 0, y: 0 },
        size: { height: 1, width: 1 }
      })
    ).toEqual([1 + 2 ** -40, 0, 0.75]);
  });

  it('should convert a top-left texture pixel and WebGPU depth through inverse view projection', () => {
    expect(
      reconstructWorldPosition({
        depth: 0.75,
        inverseViewProjection: identityMat4(),
        pixel: { x: 0, y: 0 },
        size: { height: 2, width: 2 }
      })
    ).toEqual([-0.5, 0.5, 0.75]);
  });

  it('should preserve homogeneous coordinates whose w component is zero', () => {
    expect(
      reconstructWorldPosition({
        depth: 0.75,
        inverseViewProjection: new Float32Array(16),
        pixel: { x: 0, y: 0 },
        size: { height: 2, width: 2 }
      })
    ).toEqual([0, 0, 0]);
  });
});
