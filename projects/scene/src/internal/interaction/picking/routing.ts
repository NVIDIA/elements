// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Vec3 } from '../../math/types.js';
import { mapClientToDevicePixel } from './coordinates.js';
import type { ScenePickHit, ScenePickTarget } from './types.js';

export type { SceneClick, ScenePickHit, ScenePickTarget, ScenePointerEnter, ScenePointerLeave } from './types.js';

/** Renderer-owned result before the scene creates an immutable public copy. */
export interface ScenePickResult extends Omit<ScenePickHit, 'element'> {
  readonly layer: HTMLElement;
  readonly instanceIndex: number;
}

export interface ScenePickRequest {
  readonly canvas: HTMLCanvasElement;
  readonly clientX: number;
  readonly clientY: number;
  readonly pixelX: number;
  readonly pixelY: number;
}

export type PickScope = 'all' | 'interactive';

export type ScenePickDriver = (request: ScenePickRequest, scope: PickScope) => Promise<ScenePickResult | null>;

/** Converts client coordinates to the current device-pixel canvas location and requests an ID readback. */
export function requestScenePick(options: {
  /** Per-scene operation supplied by the Scene composition root. */
  driver: ScenePickDriver;
  canvas: HTMLCanvasElement;
  clientX: number;
  clientY: number;
  scope?: PickScope;
}): Promise<ScenePickResult | null> {
  const { canvas, clientX, clientY } = options;
  const pixel = mapClientToDevicePixel({ clientX, clientY, rect: canvas.getBoundingClientRect(), size: canvas });
  return pixel
    ? options.driver({ canvas, clientX, clientY, pixelX: pixel.x, pixelY: pixel.y }, options.scope ?? 'all')
    : Promise.resolve(null);
}

export function copyPickHit(result: ScenePickResult): ScenePickHit {
  if (!Number.isInteger(result.instanceIndex) || result.instanceIndex < 0) {
    throw new RangeError('Pick instance index must be a nonnegative integer.');
  }
  if (!(result.layer instanceof Element)) {
    throw new TypeError('Pick layer must be an Element.');
  }
  const position = result.worldPosition;
  assertPickPosition(position);
  return Object.freeze({
    clientX: result.clientX,
    clientY: result.clientY,
    element: result.layer,
    ...(result.featureId === undefined ? {} : { featureId: result.featureId }),
    layer: result.layer,
    target: copyPickTarget(result.target),
    worldPosition: Object.freeze<Vec3>([position[0], position[1], position[2]])
  });
}

function assertPickPosition(position: readonly number[]): void {
  if (position.length !== 3 || position.some(value => !Number.isFinite(value))) {
    throw new RangeError('Pick world position must contain three finite values.');
  }
}

function copyPickTarget(target: ScenePickTarget): ScenePickTarget {
  const copy = { ...target };
  if (copy.kind === 'segment') copy.vertexIndices = Object.freeze<[number, number]>([...copy.vertexIndices]);
  if (copy.kind === 'triangle') copy.vertexIndices = Object.freeze<[number, number, number]>([...copy.vertexIndices]);
  return Object.freeze(copy);
}
