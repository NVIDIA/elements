// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolveSceneColor, writePackedColor } from '../color/color.js';
import { readRGBA8 } from '../color/rgba8.js';
import type { RGBA, SceneColor } from '../color/types.js';
import type { Vec3 } from '../math/types.js';
import { POINT } from './layouts/built-ins.js';
import { getFieldOffset } from './layouts/define-layout.js';
import { MutableVector3View, type RecordHandleOptions, type MutableVector3 } from './packed-record-buffer.js';

const POSITION_OFFSET = getFieldOffset(POINT, 'position');
const COLOR_OFFSET = getFieldOffset(POINT, 'color');

export interface VertexInit {
  readonly position?: Readonly<Vec3>;
  readonly color?: SceneColor;
}

export interface Vertex {
  readonly index: number;
  readonly position: MutableVector3;
  get color(): RGBA;
  set color(value: SceneColor);
}

/** Point, triangle and line records share the same position and color prefix. */
export class VertexRecord implements Vertex {
  readonly index: number;
  readonly position: MutableVector3;
  readonly #colorOffset: number;
  readonly #record: RecordHandleOptions;

  constructor(record: RecordHandleOptions, stride = POINT.stride) {
    this.index = record.index;
    this.#record = record;
    this.#colorOffset = record.index * stride + COLOR_OFFSET;
    this.position = new MutableVector3View(record.view, record.index * stride + POSITION_OFFSET, record);
  }

  get color(): RGBA {
    return readRGBA8(this.#record.view, this.#colorOffset);
  }

  set color(value: SceneColor) {
    writePackedColor(this.#record.view, this.#colorOffset, value);
    this.#record.notifyMutation();
  }
}

export function vertexFields(init: VertexInit): { position: Vec3; color: RGBA } {
  const position = init.position ?? [0, 0, 0];
  return { position: [position[0], position[1], position[2]], color: resolveSceneColor(init.color ?? [1, 1, 1, 1]) };
}

export function initializeVertices(_view: DataView, bytes: Uint8Array, capacity: number): void {
  for (let offset = COLOR_OFFSET; offset < capacity * POINT.stride; offset += POINT.stride)
    bytes.fill(255, offset, offset + 4);
}
