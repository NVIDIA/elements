// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { PackedRecordBuffer, type RecordBufferOptions } from '../../records/packed-record-buffer.js';
import type { ExternalPointSource } from '../../records/packed-record-source.js';
import { type Vertex, type VertexInit, createPointRecord, VERTEX_FORMAT } from '../../records/vertex-record.js';

export interface PointInit extends VertexInit {
  readonly featureId?: number;
}

export interface Point extends Vertex {
  get featureId(): number | undefined;
  set featureId(value: number | undefined);
}

export type PointSource = PointBuffer | ExternalPointSource;

/** Fixed-capacity, mutable storage for packed point records. */
export class PointBuffer extends PackedRecordBuffer<'point', PointInit, Point> {
  constructor(options: RecordBufferOptions<PointInit>) {
    super(options, {
      createHandle: createPointRecord,
      ...VERTEX_FORMAT,
      kind: 'point',
      readFeatureId: init => init.featureId
    });
  }
}
