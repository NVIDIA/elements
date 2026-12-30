// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolveSceneColor, writePackedColor } from '../color/color.js';
import { readRGBA8 } from '../color/rgba8.js';
import type { RGBA, SceneColor } from '../color/types.js';
import type { Vec3 } from '../math/types.js';
import { POINT, vertexOffset } from './layouts/built-ins.js';
import { encodeVertexPrefix } from './layouts/codecs.js';
import type * as records from './packed-record-buffer.js';
import { ColorRecord, FeatureRecord, copyVec3, MutableVector3View } from './packed-record-buffer.js';

const VERTEX_COLOR = { offset: vertexOffset.color, read: readRGBA8, write: writePackedColor };

export function createPointRecord(record: records.RecordHandleOptions) {
  return Object.assign(new FeatureRecord(record, VERTEX_COLOR), {
    position: new MutableVector3View(record, vertexOffset.position)
  });
}

export interface VertexInit {
  readonly position?: Readonly<Vec3>;
  readonly color?: SceneColor;
}

export interface Vertex {
  readonly index: number;
  readonly position: records.MutableVector3;
  get color(): RGBA;
  set color(value: SceneColor);
}

/** Point, triangle and line records share the same position and color prefix. */
export class VertexRecord extends ColorRecord<RGBA> implements Vertex {
  readonly position: records.MutableVector3;
  constructor(record: records.RecordHandleOptions) {
    super(record, VERTEX_COLOR);
    this.position = new MutableVector3View(record, vertexOffset.position);
  }
}

export function vertexFields(init: VertexInit): { position: Vec3; color: RGBA } {
  const position = init.position ?? [0, 0, 0];
  return { position: copyVec3(position), color: resolveSceneColor(init.color ?? [1, 1, 1, 1]) };
}

export const VERTEX_FORMAT = {
  defaultInit: () => ({}),
  stride: POINT.stride,
  writeRecord(view: DataView, offset: number, init: VertexInit) {
    encodeVertexPrefix(view, offset, vertexFields(init));
  }
};
