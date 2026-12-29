// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { RGBA, SceneColor } from '../../color/types.js';
import type { Vec3 } from '../../math/types.js';
import { TRIANGLE_VERTEX } from '../../records/layouts/built-ins.js';
import { writeTriangleVertex } from '../../records/layouts/codecs.js';
import {
  PackedRecordBuffer,
  type MutableVector3,
  type RecordBufferOptions
} from '../../records/packed-record-buffer.js';
import type { ExternalTriangleVertexSource } from '../../records/packed-record-source.js';
import { VertexRecord, vertexFields, initializeVertices } from '../../records/vertex-record.js';

export interface TriangleVertexInit {
  readonly position?: Readonly<Vec3>;
  readonly color?: SceneColor;
}

export interface TriangleVertex {
  readonly index: number;
  readonly position: MutableVector3;
  get color(): RGBA;
  set color(value: SceneColor);
}

export type TriangleVertexSource = TriangleVertexBuffer | ExternalTriangleVertexSource;

/** Fixed-capacity, mutable storage for packed triangle vertex records. */
export class TriangleVertexBuffer extends PackedRecordBuffer<'triangle-vertex', TriangleVertexInit, TriangleVertex> {
  constructor(options: RecordBufferOptions<TriangleVertexInit>) {
    super({
      buffer: options,
      createHandle: handle => new VertexRecord(handle),
      defaultInit: () => ({}),
      initialize: initializeVertices,
      kind: 'triangle-vertex',
      stride: TRIANGLE_VERTEX.stride,
      writeRecord
    });
  }
}

function writeRecord(bytes: Uint8Array, index: number, init: TriangleVertexInit): void {
  writeTriangleVertex(bytes, index, vertexFields(init));
}
