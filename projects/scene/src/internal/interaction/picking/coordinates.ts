// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { unprojectPoint, viewportToNdc } from '../../math/projection.js';
import type { Matrix4, Vec3 } from '../../math/types.js';
import type { ScenePickRequest } from './routing.js';

/** Maps a client point to the device pixel, returning a miss outside the canvas. */
export function createScenePickRequest(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number
): ScenePickRequest | undefined {
  const rect = canvas.getBoundingClientRect();
  if (
    rect.width <= 0 ||
    rect.height <= 0 ||
    clientX < rect.left ||
    clientX >= rect.right ||
    clientY < rect.top ||
    clientY >= rect.bottom
  ) {
    return undefined;
  }
  return {
    canvas,
    clientX,
    clientY,
    pixelX: Math.floor(((clientX - rect.left) / rect.width) * canvas.width),
    pixelY: Math.floor(((clientY - rect.top) / rect.height) * canvas.height)
  };
}

/** Reconstructs a world point at the center of the copied ID-pass pixel. */
export function reconstructWorldPosition(options: {
  readonly depth: number;
  readonly inverseViewProjection: Matrix4;
  readonly pixel: { readonly x: number; readonly y: number };
  readonly size: { readonly height: number; readonly width: number };
}): Vec3 {
  const { depth, inverseViewProjection, pixel, size } = options;
  const point = viewportToNdc([pixel.x + 0.5, pixel.y + 0.5, depth], size);
  return unprojectPoint(inverseViewProjection, point, 'preserve-zero-w');
}
