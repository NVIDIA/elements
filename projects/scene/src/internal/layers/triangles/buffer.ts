// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { PackedRecordBuffer, type RecordBufferOptions } from '../../records/packed-record-buffer.js';
import type { ExternalTriangleVertexSource } from '../../records/packed-record-source.js';
import {
  type Vertex as TriangleVertex,
  type VertexInit as TriangleVertexInit,
  VertexRecord,
  VERTEX_FORMAT
} from '../../records/vertex-record.js';

export type { TriangleVertex, TriangleVertexInit };

export type TriangleVertexSource = TriangleVertexBuffer | ExternalTriangleVertexSource;

/** Fixed-capacity, mutable storage for packed triangle vertex records. */
export class TriangleVertexBuffer extends PackedRecordBuffer<'triangle-vertex', TriangleVertexInit, TriangleVertex> {
  constructor(options: RecordBufferOptions<TriangleVertexInit>) {
    super(options, { ...VERTEX_FORMAT, kind: 'triangle-vertex', createHandle: handle => new VertexRecord(handle) });
  }
}
